import { newTid, type Did, type PairRecord, PairRecordSchema, type SpaceRef } from '@kinship/pair';
import { z } from 'zod';

/**
 * Where the game reads and writes pair records. The game only sees this
 * interface, so the Spaces transport can replace the dev store once the beta
 * SDK is out (2026-12-01) without touching game code.
 *
 * A Spaces implementation: `list` reads both partners' records (from one shared
 * space, or both bilateral spaces, per decision 0004); `put` writes a record
 * into the signed-in partner's own repo in the pair space.
 */
export interface PairStore {
  readonly self: Did;
  readonly partner: Did;
  readonly pairId: string;
  list(): Promise<PairRecord[]>;
  put(collection: string, value: unknown): Promise<{ rkey: string }>;
  /** Calls back when records may have changed. Returns an unsubscribe. */
  watch(onChange: () => void): () => void;
}

/** Answers and salts stay on this device until both partners have sealed. */
export interface SecretStore {
  get(key: string): { value: z.core.util.JSONType; salt: string } | undefined;
  set(key: string, secret: { value: z.core.util.JSONType; salt: string }): void;
}

export const DEV_PEOPLE = {
  alice: { did: 'did:plc:devalice', name: 'Alice' },
  bob: { did: 'did:plc:devbob', name: 'Bob' },
} as const;
export type DevPerson = keyof typeof DEV_PEOPLE;
export const DEV_PAIR_ID = 'devpairdevpairde';

const DEV_KEY = 'pair-dev:records';
const DevRecordsSchema = z.array(PairRecordSchema);

/**
 * A stand-in for two PDSes: every record in one localStorage list that all
 * tabs on this origin share. Open `?as=alice` and `?as=bob` side by side to
 * play both partners. Dev only: nothing here is access-controlled.
 */
export class DevStore implements PairStore {
  readonly self: Did;
  readonly partner: Did;
  readonly pairId = DEV_PAIR_ID;
  private readonly space: SpaceRef;

  constructor(as: DevPerson, private readonly storage: Storage = localStorage) {
    const other: DevPerson = as === 'alice' ? 'bob' : 'alice';
    this.self = DEV_PEOPLE[as].did;
    this.partner = DEV_PEOPLE[other].did;
    this.space = { authority: DEV_PEOPLE.alice.did, type: 'app.pair.space', skey: '3kdevspace222' };
  }

  private read(): PairRecord[] {
    try {
      const parsed = DevRecordsSchema.safeParse(JSON.parse(this.storage.getItem(DEV_KEY) ?? '[]'));
      return parsed.success ? parsed.data : [];
    } catch {
      return [];
    }
  }

  async list(): Promise<PairRecord[]> {
    return this.read();
  }

  async put(collection: string, value: unknown): Promise<{ rkey: string }> {
    const rkey = newTid();
    const records = [...this.read(), { author: this.self, space: this.space, collection, rkey, value }];
    this.storage.setItem(DEV_KEY, JSON.stringify(records));
    return { rkey };
  }

  watch(onChange: () => void): () => void {
    const onStorage = (e: StorageEvent) => { if (e.key === DEV_KEY) onChange(); };
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', onChange);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', onChange);
    };
  }

  /** Wipe the shared dev records. */
  reset(): void {
    this.storage.removeItem(DEV_KEY);
  }
}

const SecretSchema = z.object({ value: z.json(), salt: z.string() });

export class LocalSecrets implements SecretStore {
  constructor(private readonly prefix: string, private readonly storage: Storage = localStorage) {}
  get(key: string) {
    try {
      const parsed = SecretSchema.safeParse(JSON.parse(this.storage.getItem(this.prefix + key) ?? 'null'));
      return parsed.success ? parsed.data : undefined;
    } catch {
      return undefined;
    }
  }
  set(key: string, secret: { value: z.core.util.JSONType; salt: string }) {
    this.storage.setItem(this.prefix + key, JSON.stringify(secret));
  }
}
