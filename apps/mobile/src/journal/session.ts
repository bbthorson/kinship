import { createRecoveryCode, createTidClock, type VaultContact, type VaultGround } from '@kinship/core';
import type { ContactSummary } from '../contacts/model';
import type { ReachedOut } from '../follow-up/follow-up';
import { buildJournal, type EventDraft, type Journal } from './journal';
import { staleDetails } from './match';
import { type Db, type JournalData, JournalStore, type Merge, type Prefs } from './store';

export interface Saved extends JournalData {
  unreadable: number;
  lastBackupAt: number | undefined;
  recoveryCode: string;
  dismissedAccounts: string[];
  /** Merges made here that can be taken back, newest last. */
  merges: Merge[];
  /** Pairs of contacts that are different people. */
  notSame: string[];
  /** Accounts whose contacts aren't listed, by `accountKey`. */
  hiddenAccounts: string[];
  prefs: Prefs;
  reachedOut: ReachedOut | undefined;
  seenAccounts: string[];
  /** False only on a first run. */
  welcomed: boolean;
  /** Random install UUID used for per-device Bouncer watches and push tokens. */
  deviceId: string;
}

/** The phone's randomness, passed in so tests can run without it. */
export interface Random {
  bytes: (length: number) => Uint8Array;
  uuid: () => string;
}

export interface Change {
  people?: VaultContact[];
  grounds?: VaultGround[];
  events?: EventDraft[];
}

interface Open {
  store: JournalStore;
  saved: Saved;
  nextTid: (now: number) => string;
}

const newestTid = (data: JournalData) => [...data.events, ...data.otherEvents].reduce((max, e) => (e.tid > max ? e.tid : max), '');

/**
 * Kinship's own records while the app is running: what's saved, and the one queue every
 * change goes through. It knows nothing about React; `provider.tsx` connects the two.
 */
export class JournalSession {
  /** The phone's contacts, which people are matched against. */
  contacts: readonly ContactSummary[] = [];
  private live: Open | undefined;
  private queue: Promise<unknown> = Promise.resolve();
  private readonly listeners = new Set<() => void>();

  constructor(readonly random: Random) {}

  /** Undefined until it's open. A new object after every change. */
  snapshot = (): Saved | undefined => this.live?.saved;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  async open(db: Db): Promise<void> {
    const store = await JournalStore.open(db);
    const saved = await this.readAll(store);
    this.live = { store, saved, nextTid: this.clockAfter(saved) };
    this.tell();
  }

  /** Reads everything again, after the store changed underneath. */
  async reload(live: Open): Promise<void> {
    const saved = await this.readAll(live.store);
    live.nextTid = this.clockAfter(saved);
    this.publish(saved);
  }

  publish(next: Saved): void {
    if (this.live) this.live.saved = next;
    this.tell();
  }

  /** One change at a time, so each is planned against the result of the one before. */
  inTurn<T>(work: (live: Open) => Promise<T>): Promise<T> {
    const run = this.queue.then(() => {
      if (!this.live) throw new Error('journal is not open');
      return work(this.live);
    });
    this.queue = run.catch(() => undefined);
    return run;
  }

  /** Plans a change, saves it and publishes it. False if the plan was to do nothing. */
  change(plan: (j: Journal, now: number, saved: Saved) => Change | null): Promise<boolean> {
    return this.inTurn(async ({ store, saved: before, nextTid }) => {
      const now = Date.now();
      const planned = plan(buildJournal(before.people, before.events, this.contacts, now, before.grounds), now, before);
      if (!planned) return false;
      const people = planned.people ?? [];
      const events = (planned.events ?? []).map((e) => ({ ...e, tid: nextTid(now) }));
      const grounds = planned.grounds ?? [];
      await store.save(people, events, grounds);
      const changed = new Map(people.map((p) => [p.id, p]));
      const kept = before.people.filter((p) => !changed.has(p.id));
      const regrown = new Map(grounds.map((g) => [g.id, g]));
      const allGrounds = [...before.grounds.map((g) => regrown.get(g.id) ?? g), ...grounds.filter((g) => !before.grounds.some((b) => b.id === g.id))];
      this.publish({ ...before, people: [...kept, ...people], grounds: allGrounds, events: [...before.events, ...events] });
      return true;
    });
  }

  /** Keeps the details that find each person up to date with the phone. */
  async refreshDetails(): Promise<void> {
    const saved = this.snapshot();
    if (!saved || staleDetails(saved.people, buildJournal(saved.people, [], this.contacts, Date.now()).matches).length === 0) return;
    await this.change((j, _, before) => ({ people: staleDetails(before.people, j.matches) }));
  }

  private tell() {
    for (const listener of this.listeners) listener();
  }

  private clockAfter(data: JournalData) {
    return createTidClock(this.random.bytes(2).reduce((n, b) => n * 256 + b, 0), newestTid(data) || undefined);
  }

  private async readAll(store: JournalStore): Promise<Saved> {
    let recoveryCode = await store.recoveryCode();
    if (!recoveryCode) {
      recoveryCode = createRecoveryCode(this.random.bytes);
      await store.setRecoveryCode(recoveryCode);
    }
    let deviceId = await store.deviceId();
    if (!deviceId) {
      deviceId = this.random.uuid();
      await store.setDeviceId(deviceId);
    }
    const data = await store.load();
    // Whoever already has something saved, from before this or from a backup, doesn't need a welcome.
    const welcomed = data.people.length > 0 || data.unreadable > 0 || (await store.welcomed());
    return {
      ...data,
      welcomed,
      deviceId,
      recoveryCode,
      lastBackupAt: await store.lastBackupAt(),
      dismissedAccounts: await store.dismissedAccounts(),
      merges: await store.merges(),
      notSame: await store.notSame(),
      hiddenAccounts: await store.hiddenAccounts(),
      prefs: await store.prefs(),
      reachedOut: await store.reachedOut(),
      seenAccounts: await store.seenAccounts(),
    };
  }
}
