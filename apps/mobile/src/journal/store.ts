import { type VaultContact, VaultContactSchema } from '@kinship/core';
import { type DunbarEvent, DunbarEventSchema } from '@kinship/dunbar';
import { z } from 'zod';

/** The little of SQLite this needs, so tests can run it on Node's. */
export interface Db {
  exec(sql: string): Promise<void>;
  run(sql: string, params: (string | number | null)[]): Promise<void>;
  all(sql: string): Promise<unknown[]>;
}

export const BackupContentSchema = z.object({ people: z.array(VaultContactSchema), events: z.array(DunbarEventSchema) });
export type JournalData = z.infer<typeof BackupContentSchema>;

const Json = z.string().transform((s, ctx): unknown => {
  try {
    return JSON.parse(s);
  } catch {
    ctx.addIssue('not JSON');
    return z.NEVER;
  }
});
const PersonRow = z.object({ json: Json.pipe(VaultContactSchema) });
const EventRow = z.object({ json: Json.pipe(DunbarEventSchema) });

const MIGRATIONS = [
  `CREATE TABLE person (id TEXT PRIMARY KEY, updated_at INTEGER NOT NULL, json TEXT NOT NULL);
   CREATE TABLE event (tid TEXT PRIMARY KEY, json TEXT);
   CREATE TABLE setting (key TEXT PRIMARY KEY, value TEXT NOT NULL);`,
];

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
    const events = (await this.db.all('SELECT json FROM event WHERE json IS NOT NULL ORDER BY tid')).map((r) => EventRow.safeParse(r));
    return {
      people: people.flatMap((r) => (r.success ? [r.data.json] : [])),
      events: events.flatMap((r) => (r.success ? [r.data.json] : [])),
      unreadable: [...people, ...events].filter((r) => !r.success).length,
    };
  }

  save(people: readonly VaultContact[], events: readonly DunbarEvent[] = []): Promise<void> {
    return this.write(async () => {
      for (const p of people) {
        await this.db.run('INSERT INTO person (id, updated_at, json) VALUES (?, ?, ?) ON CONFLICT (id) DO UPDATE SET updated_at = excluded.updated_at, json = excluded.json', [p.id, p.updatedAt, JSON.stringify(p)]);
      }
      for (const e of events) await this.db.run('INSERT INTO event (tid, json) VALUES (?, ?)', [e.tid, JSON.stringify(e)]);
    });
  }

  /** Keeps the id with nothing in it, so restoring an older backup doesn't bring the entry back. */
  removeEvent(tid: string): Promise<void> {
    return this.write(() => this.db.run('UPDATE event SET json = NULL WHERE tid = ?', [tid]));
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
      for (const e of data.events) await this.db.run('INSERT INTO event (tid, json) VALUES (?, ?) ON CONFLICT (tid) DO NOTHING', [e.tid, JSON.stringify(e)]);
    });
  }

  private async setting(key: 'last_backup_at' | 'recovery_code'): Promise<string | undefined> {
    const rows = await this.db.all(`SELECT value FROM setting WHERE key = '${key}'`);
    return z.object({ value: z.string() }).optional().parse(rows[0])?.value;
  }

  private setSetting(key: 'last_backup_at' | 'recovery_code', value: string): Promise<void> {
    return this.write(() => this.db.run('INSERT INTO setting (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', [key, value]));
  }

  async lastBackupAt(): Promise<number | undefined> {
    return z.coerce.number().int().optional().parse(await this.setting('last_backup_at'));
  }

  setLastBackupAt = (at: number): Promise<void> => this.setSetting('last_backup_at', String(at));

  /** The code that opens this phone's backup files. The same one is used every time. */
  recoveryCode = (): Promise<string | undefined> => this.setting('recovery_code');

  setRecoveryCode = (code: string): Promise<void> => this.setSetting('recovery_code', code);
}
