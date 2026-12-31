import { type VaultContact, VaultContactSchema, type VaultGround, VaultGroundSchema } from '@kinship/core';
import { type DunbarEvent, DunbarEventSchema, type StoredEvent, StoredEventSchema } from '@kinship/dunbar';
import { DeviceIdSchema } from '@phonicfactory/bouncer-shared';
import { z } from 'zod';
import { type ReachedOut, ReachedOutSchema } from '../follow-up/follow-up';

/** The little of SQLite this needs, so tests can run it on Node's. */
export interface Db {
  exec(sql: string): Promise<void>;
  run(sql: string, params: (string | number | null)[]): Promise<void>;
  all(sql: string, params?: (string | number | null)[]): Promise<unknown[]>;
}

export interface JournalData {
  people: VaultContact[];
  /** What friendships run on (decision 0010). */
  grounds: VaultGround[];
  events: DunbarEvent[];
  /** Events of a type this version doesn't know. Unused, but kept and backed up. */
  otherEvents: StoredEvent[];
}

export function sortEvents(stored: readonly StoredEvent[]): Pick<JournalData, 'events' | 'otherEvents'> {
  const out: Pick<JournalData, 'events' | 'otherEvents'> = { events: [], otherEvents: [] };
  for (const e of stored) {
    const known = DunbarEventSchema.safeParse(e);
    if (known.success) out.events.push(known.data);
    else out.otherEvents.push(e);
  }
  return out;
}

/** People are loose too, so a field from a newer version survives a round trip. */
const PersonSchema = z.looseObject(VaultContactSchema.shape);
const GroundSchema = z.looseObject(VaultGroundSchema.shape);
/** What's inside a backup file, before it's sealed. */
export const BackupContentSchema = z
  .object({ people: z.array(PersonSchema), grounds: z.array(GroundSchema).default([]), events: z.array(StoredEventSchema) })
  .transform(({ people, grounds, events }): JournalData => ({ people, grounds, ...sortEvents(events) }));
export const toBackupContent = (data: JournalData): z.input<typeof BackupContentSchema> => ({ people: data.people, grounds: data.grounds, events: [...data.events, ...data.otherEvents] });

/** A column holding JSON. */
export const Json = z.string().transform((s, ctx): unknown => {
  try {
    return JSON.parse(s);
  } catch {
    ctx.addIssue('not JSON');
    return z.NEVER;
  }
});
const PersonRow = z.object({ json: Json.pipe(PersonSchema) });
const GroundRow = z.object({ json: Json.pipe(GroundSchema) });
const EventRow = z.object({ json: Json.pipe(StoredEventSchema) });

const MIGRATIONS = [
  `CREATE TABLE person (id TEXT PRIMARY KEY, updated_at INTEGER NOT NULL, json TEXT NOT NULL);
   CREATE TABLE event (tid TEXT PRIMARY KEY, json TEXT);
   CREATE TABLE setting (key TEXT PRIMARY KEY, value TEXT NOT NULL);`,
  `CREATE TABLE ground (id TEXT PRIMARY KEY, updated_at INTEGER NOT NULL, json TEXT);`,
];

type Setting = 'last_backup_at' | 'recovery_code' | 'dismissed_accounts' | 'welcomed' | 'merges' | 'not_same' | 'hidden_accounts' | 'reached_out' | 'prefs' | 'seen_accounts' | 'device_id';

/**
 * A merge made here, kept so it can be taken back. The ids are Android's, so
 * this stays on the phone and out of backups.
 */
const MergeSchema = z.object({
  id: z.string(),
  parts: z.array(z.object({ raws: z.array(z.string()), nameRow: z.string().nullable(), /** Kinship ids. */ people: z.array(z.string()) })),
});
export type Merge = z.infer<typeof MergeSchema>;

/** Parts of the app that can be turned off. */
const PrefsSchema = z.object({ askIfTalked: z.boolean().default(true), showPosts: z.boolean().default(true) });
export type Prefs = z.infer<typeof PrefsSchema>;

/** Kinship's own records on this phone. The database file itself is encrypted (`db.ts`). */
export class JournalStore {
  private queue: Promise<unknown> = Promise.resolve();

  private constructor(private readonly db: Db) {}

  static async open(db: Db): Promise<JournalStore> {
    const store = new JournalStore(db);
    await store.migrate();
    return store;
  }

  private async migrate() {
    const rows = await this.db.all('PRAGMA user_version');
    const { user_version: from } = z.object({ user_version: z.number().int() }).parse(rows[0]);
    if (from > MIGRATIONS.length) throw new Error('journal is from a newer version of Kinship');
    for (let v = from; v < MIGRATIONS.length; v++) {
      await this.write(async () => {
        await this.db.exec(MIGRATIONS[v] ?? '');
        await this.db.exec(`PRAGMA user_version = ${v + 1}`);
      });
    }
  }

  /** One transaction at a time: the connection is shared, so two would mix. */
  private write(work: () => Promise<void>): Promise<void> {
    const run = this.queue.then(async () => {
      await this.db.exec('BEGIN IMMEDIATE');
      try {
        await work();
        await this.db.exec('COMMIT');
      } catch (err) {
        await this.db.exec('ROLLBACK');
        throw err;
      }
    });
    this.queue = run.catch(() => undefined);
    return run;
  }

  async load(): Promise<JournalData & { unreadable: number }> {
    const people = (await this.db.all('SELECT json FROM person')).map((r) => PersonRow.safeParse(r));
    const grounds = (await this.db.all('SELECT json FROM ground WHERE json IS NOT NULL')).map((r) => GroundRow.safeParse(r));
    const events = (await this.db.all('SELECT json FROM event WHERE json IS NOT NULL ORDER BY tid')).map((r) => EventRow.safeParse(r));
    return {
      people: people.flatMap((r) => (r.success ? [r.data.json] : [])),
      grounds: grounds.flatMap((r) => (r.success ? [r.data.json] : [])).sort((a, b) => a.createdAt - b.createdAt),
      ...sortEvents(events.flatMap((r) => (r.success ? [r.data.json] : []))),
      unreadable: [...people, ...grounds, ...events].filter((r) => !r.success).length,
    };
  }

  save(people: readonly VaultContact[], events: readonly DunbarEvent[] = [], grounds: readonly VaultGround[] = []): Promise<void> {
    return this.write(async () => {
      for (const p of people) {
        await this.db.run('INSERT INTO person (id, updated_at, json) VALUES (?, ?, ?) ON CONFLICT (id) DO UPDATE SET updated_at = excluded.updated_at, json = excluded.json', [p.id, p.updatedAt, JSON.stringify(p)]);
      }
      for (const g of grounds) {
        await this.db.run('INSERT INTO ground (id, updated_at, json) VALUES (?, ?, ?) ON CONFLICT (id) DO UPDATE SET updated_at = excluded.updated_at, json = excluded.json', [g.id, g.updatedAt, JSON.stringify(g)]);
      }
      for (const e of events) await this.db.run('INSERT INTO event (tid, json) VALUES (?, ?)', [e.tid, JSON.stringify(e)]);
    });
  }

  /** Keeps the id with nothing in it, so restoring an older backup doesn't bring the entry back. */
  removeEvent(tid: string): Promise<void> {
    return this.write(() => this.db.run('UPDATE event SET json = NULL WHERE tid = ?', [tid]));
  }

  /** Like an event, it keeps the id, so an older backup doesn't bring it back. */
  removeGround(id: string, now: number): Promise<void> {
    return this.write(() => this.db.run('UPDATE ground SET json = NULL, updated_at = ? WHERE id = ?', [now, id]));
  }

  /** Adds a backup to what's here. The newer version of a person wins, and nothing is deleted. */
  merge(data: JournalData): Promise<void> {
    return this.write(async () => {
      for (const p of data.people) {
        await this.db.run(
          'INSERT INTO person (id, updated_at, json) VALUES (?, ?, ?) ON CONFLICT (id) DO UPDATE SET updated_at = excluded.updated_at, json = excluded.json WHERE excluded.updated_at > person.updated_at',
          [p.id, p.updatedAt, JSON.stringify(p)],
        );
      }
      for (const g of data.grounds) {
        await this.db.run(
          'INSERT INTO ground (id, updated_at, json) VALUES (?, ?, ?) ON CONFLICT (id) DO UPDATE SET updated_at = excluded.updated_at, json = excluded.json WHERE excluded.updated_at > ground.updated_at',
          [g.id, g.updatedAt, JSON.stringify(g)],
        );
      }
      for (const e of [...data.events, ...data.otherEvents]) await this.db.run('INSERT INTO event (tid, json) VALUES (?, ?) ON CONFLICT (tid) DO NOTHING', [e.tid, JSON.stringify(e)]);
    });
  }

  private async setting(key: Setting): Promise<string | undefined> {
    const rows = await this.db.all(`SELECT value FROM setting WHERE key = '${key}'`);
    return z.object({ value: z.string() }).optional().parse(rows[0])?.value;
  }

  private setSetting(key: Setting, value: string): Promise<void> {
    return this.write(() => this.db.run('INSERT INTO setting (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', [key, value]));
  }

  async lastBackupAt(): Promise<number | undefined> {
    return z.coerce.number().int().optional().parse(await this.setting('last_backup_at'));
  }

  setLastBackupAt = (at: number): Promise<void> => this.setSetting('last_backup_at', String(at));

  /** Accounts the user said aren't the contact Kinship suggested. */
  async dismissedAccounts(): Promise<string[]> {
    return Json.pipe(z.array(z.string())).optional().parse(await this.setting('dismissed_accounts')) ?? [];
  }

  setDismissedAccounts = (dids: readonly string[]): Promise<void> => this.setSetting('dismissed_accounts', JSON.stringify(dids));

  /** Newest last. */
  async merges(): Promise<Merge[]> {
    return Json.pipe(z.array(MergeSchema)).optional().parse(await this.setting('merges')) ?? [];
  }

  setMerges = (merges: readonly Merge[]): Promise<void> => this.setSetting('merges', JSON.stringify(merges));

  /** Pairs of contacts the user said are different people. */
  async notSame(): Promise<string[]> {
    return Json.pipe(z.array(z.string())).optional().parse(await this.setting('not_same')) ?? [];
  }

  setNotSame = (pairs: readonly string[]): Promise<void> => this.setSetting('not_same', JSON.stringify(pairs));

  /** Accounts on this phone whose contacts aren't listed. */
  async hiddenAccounts(): Promise<string[]> {
    return Json.pipe(z.array(z.string())).optional().parse(await this.setting('hidden_accounts')) ?? [];
  }

  setHiddenAccounts = (keys: readonly string[]): Promise<void> => this.setSetting('hidden_accounts', JSON.stringify(keys));

  async prefs(): Promise<Prefs> {
    return Json.pipe(PrefsSchema).catch(PrefsSchema.parse({})).parse(await this.setting('prefs'));
  }

  setPrefs = (prefs: Prefs): Promise<void> => this.setSetting('prefs', JSON.stringify(prefs));

  /** The last call or message started here, until it has been asked about. */
  async reachedOut(): Promise<ReachedOut | undefined> {
    return Json.pipe(ReachedOutSchema).optional().catch(undefined).parse(await this.setting('reached_out'));
  }

  setReachedOut = (reached: ReachedOut | undefined): Promise<void> => this.setSetting('reached_out', JSON.stringify(reached ?? null));

  /** Accounts already looked at on the Bluesky screen, so home mentions only new ones. */
  async seenAccounts(): Promise<string[]> {
    return Json.pipe(z.array(z.string())).optional().parse(await this.setting('seen_accounts')) ?? [];
  }

  setSeenAccounts = (dids: readonly string[]): Promise<void> => this.setSetting('seen_accounts', JSON.stringify(dids));

  /** Whether the first-run screens are done with. */
  welcomed = async (): Promise<boolean> => (await this.setting('welcomed')) !== undefined;

  setWelcomed = (): Promise<void> => this.setSetting('welcomed', '1');

  /** The code that opens this phone's backup files. The same one is used every time. */
  recoveryCode = (): Promise<string | undefined> => this.setting('recovery_code');

  setRecoveryCode = (code: string): Promise<void> => this.setSetting('recovery_code', code);

  /** Random install id used with the broker for per-device watches and push tokens. */
  async deviceId(): Promise<string | undefined> {
    const raw = await this.setting('device_id');
    return DeviceIdSchema.optional().catch(undefined).parse(raw);
  }

  setDeviceId = async (id: string): Promise<void> => this.setSetting('device_id', DeviceIdSchema.parse(id));
}
