import { createRecoveryCode, createTidClock, type LinkedAccount, normalizeRecoveryCode, type VaultContact } from '@kinship/core';
import type { InteractionKind, Ring } from '@kinship/dunbar';
import * as Crypto from 'expo-crypto';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ContactSummary } from '../contacts/model';
import { useContacts } from '../contacts/provider';
import { readBackup, type ReadBackupResult, saveBackup, shareBackup } from './backup-file';
import { discardJournalDb, KeyLostError, openJournalDb } from './db';
import { buildJournal, type EventDraft, type Journal, planRing, planSnooze, planTalk } from './journal';
import { detailsOf, type Reachable, staleDetails } from './match';
import { type JournalData, JournalStore } from './store';

interface Saved extends JournalData {
  unreadable: number;
  lastBackupAt: number | undefined;
  recoveryCode: string;
  dismissedAccounts: string[];
  /** False only on a first run. */
  welcomed: boolean;
}

type State = { status: 'loading' } | { status: 'error'; keyLost: boolean } | ({ status: 'ready'; journal: Journal } & Saved);

export type RestoreResult = { ok: true } | Extract<ReadBackupResult, { ok: false }>;

interface JournalValue {
  state: State;
  logTalk: (contact: Reachable, kind: InteractionKind) => Promise<void>;
  removeTalk: (tid: string) => Promise<void>;
  /** False when the ring is full and nobody was named to move out. */
  setRing: (contact: Reachable, ring: Ring, moveOut?: string) => Promise<boolean>;
  setNext: (contact: Reachable, next: string) => Promise<void>;
  /** Links a contact to an account, or unlinks it. */
  setAccount: (contact: Reachable, account: LinkedAccount | undefined) => Promise<void>;
  dismissAccount: (did: string) => Promise<void>;
  setMessageWith: (contact: Reachable, channelId: string) => Promise<void>;
  notNow: (personId: string) => Promise<void>;
  finishWelcome: () => Promise<void>;
  backUp: (to: 'app' | 'folder') => Promise<boolean>;
  restore: (code: string) => Promise<RestoreResult>;
  /** Throws away a journal whose key is lost. */
  startOver: () => Promise<void>;
}

const JournalContext = createContext<JournalValue | null>(null);

export function useJournal(): JournalValue {
  const value = useContext(JournalContext);
  if (!value) throw new Error('useJournal needs a JournalProvider');
  return value;
}

interface Change {
  people?: VaultContact[];
  events?: EventDraft[];
}

const NOBODY: ContactSummary[] = [];

async function readAll(store: JournalStore): Promise<Saved> {
  let recoveryCode = await store.recoveryCode();
  if (!recoveryCode) {
    recoveryCode = createRecoveryCode(Crypto.getRandomBytes);
    await store.setRecoveryCode(recoveryCode);
  }
  const data = await store.load();
  // Whoever already has something saved, from before this or from a backup, doesn't need a welcome.
  const welcomed = data.people.length > 0 || data.unreadable > 0 || (await store.welcomed());
  return { ...data, welcomed, lastBackupAt: await store.lastBackupAt(), recoveryCode, dismissedAccounts: await store.dismissedAccounts() };
}

const newestTid = (data: JournalData) => [...data.events, ...data.otherEvents].reduce((max, e) => (e.tid > max ? e.tid : max), '');
const clockAfter = (data: JournalData) => createTidClock(Crypto.getRandomBytes(2).reduce((n, b) => n * 256 + b, 0), newestTid(data) || undefined);

/** Kinship's own records: rings, talks and what to ask next. Contacts themselves are only read. */
export function JournalProvider({ children }: { children: ReactNode }) {
  const { state: contactsState } = useContacts();
  const index = contactsState.status === 'ready' ? contactsState.index : undefined;
  const contacts = useMemo(() => index?.map((i) => i.contact), [index]);

  const [saved, setSaved] = useState<Saved>();
  const [failure, setFailure] = useState<{ keyLost: boolean }>();
  const [attempt, setAttempt] = useState(0);
  const live = useRef<{ store: JournalStore; saved: Saved; nextTid: (now: number) => string } | undefined>(undefined);
  const contactsNow = useRef(contacts);
  contactsNow.current = contacts;

  const publish = useCallback((next: Saved) => {
    if (live.current) live.current.saved = next;
    setSaved(next);
  }, []);

  useEffect(() => {
    let current = true;
    void (async () => {
      try {
        const store = await JournalStore.open(await openJournalDb());
        const all = await readAll(store);
        if (!current) return;
        live.current = { store, saved: all, nextTid: clockAfter(all) };
        setFailure(undefined);
        setSaved(all);
      } catch (err) {
        console.warn('could not open the journal', err instanceof Error ? err.name : 'unknown');
        if (current) setFailure({ keyLost: err instanceof KeyLostError });
      }
    })();
    return () => {
      current = false;
    };
  }, [attempt]);

  // One change at a time, so each is planned against the result of the one before.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const inTurn = useCallback(<T,>(work: (l: NonNullable<typeof live.current>) => Promise<T>): Promise<T> => {
    const run = queue.current.then(() => {
      if (!live.current) throw new Error('journal is not open');
      return work(live.current);
    });
    queue.current = run.catch(() => undefined);
    return run;
  }, []);

  const change = useCallback(
    (plan: (j: Journal, now: number, saved: Saved) => Change | null): Promise<boolean> =>
      inTurn(async ({ store, saved: before, nextTid }) => {
        const now = Date.now();
        const planned = plan(buildJournal(before.people, before.events, contactsNow.current ?? NOBODY, now), now, before);
        if (!planned) return false;
        const people = planned.people ?? [];
        const events = (planned.events ?? []).map((e) => ({ ...e, tid: nextTid(now) }));
        await store.save(people, events);
        const changed = new Map(people.map((p) => [p.id, p]));
        const kept = before.people.filter((p) => !changed.has(p.id));
        publish({ ...before, people: [...kept, ...people], events: [...before.events, ...events] });
        return true;
      }),
    [inTurn, publish],
  );

  // Keep the details that find each person up to date with the phone.
  useEffect(() => {
    if (!saved || !contacts) return;
    const now = Date.now();
    if (staleDetails(saved.people, buildJournal(saved.people, [], contacts, now).matches).length === 0) return;
    change((j, _, before) => ({ people: staleDetails(before.people, j.matches) })).catch(() => console.warn('could not refresh saved details'));
  }, [saved, contacts, change]);

  const actions = useMemo(() => {
    const personFor = (j: Journal, contact: Reachable, now: number): { id: string; added: VaultContact[] } => {
      const id = j.matches.personOf.get(contact.id);
      if (id) return { id, added: [] };
      const person: VaultContact = { id: Crypto.randomUUID(), ...detailsOf(contact), createdAt: now, updatedAt: now };
      return { id: person.id, added: [person] };
    };
    const setDetail = async (contact: Reachable, value: Partial<VaultContact>, cleared: Partial<VaultContact>) => {
      await change((j, now, before) => {
        const { id, added } = personFor(j, contact, now);
        // Contacts merged on the phone can each have had one. This replaces them all.
        const same = [...before.people, ...added].filter((p) => (j.matches.canonical.get(p.id) ?? p.id) === id);
        return { people: same.map((p) => ({ ...p, ...(p.id === id ? value : cleared), updatedAt: now })) };
      });
    };
    return {
      logTalk: async (contact: Reachable, kind: InteractionKind) => {
        await change((j, now) => {
          const { id, added } = personFor(j, contact, now);
          return { people: added, events: planTalk(j.relationships, id, kind, now, now) };
        });
      },
      removeTalk: (tid: string) =>
        inTurn(async ({ store, saved: before }) => {
          await store.removeEvent(tid);
          publish({ ...before, events: before.events.filter((e) => e.tid !== tid) });
        }),
      setRing: (contact: Reachable, ring: Ring, moveOut?: string) =>
        change((j, now) => {
          const { id, added } = personFor(j, contact, now);
          const plan = planRing(j.relationships, id, ring, now, moveOut);
          return plan.ok ? { people: added, events: plan.events } : null;
        }),
      setNext: (contact: Reachable, next: string) => setDetail(contact, { next: next.trim() || undefined }, { next: undefined }),
      setAccount: (contact: Reachable, account: LinkedAccount | undefined) => setDetail(contact, { account }, { account: undefined }),
      setMessageWith: (contact: Reachable, messageWith: string) => setDetail(contact, { messageWith }, { messageWith: undefined }),
      dismissAccount: (did: string) =>
        inTurn(async ({ store, saved: before }) => {
          const dismissedAccounts = [...new Set([...before.dismissedAccounts, did])];
          await store.setDismissedAccounts(dismissedAccounts);
          publish({ ...before, dismissedAccounts });
        }),
      notNow: async (personId: string) => {
        await change((_, now) => ({ events: planSnooze(personId, now) }));
      },
      finishWelcome: () =>
        inTurn(async ({ store, saved: before }) => {
          await store.setWelcomed();
          publish({ ...before, welcomed: true });
        }),
      backUp: (to: 'app' | 'folder') =>
        inTurn(async ({ store, saved: before }) => {
          if (to === 'app') await shareBackup(before, before.recoveryCode);
          else if (!(await saveBackup(before, before.recoveryCode))) return false;
          const now = Date.now();
          await store.setLastBackupAt(now);
          publish({ ...before, lastBackupAt: now });
          return true;
        }),
      restore: (typed: string) =>
        inTurn(async (l): Promise<RestoreResult> => {
          const backup = await readBackup(typed);
          if (!backup.ok) return backup;
          await l.store.merge(backup.data);
          // A new phone keeps using the code already written down.
          const code = normalizeRecoveryCode(typed)?.match(/.{4}/g)?.join('-');
          if (code && l.saved.lastBackupAt === undefined) await l.store.setRecoveryCode(code);
          const all = await readAll(l.store);
          l.nextTid = clockAfter(all);
          publish(all);
          return { ok: true };
        }),
      startOver: async () => {
        await discardJournalDb();
        setFailure(undefined);
        setAttempt((n) => n + 1);
      },
    };
  }, [change, inTurn, publish]);

  const state = useMemo((): State => {
    if (saved) return { status: 'ready', ...saved, journal: buildJournal(saved.people, saved.events, contacts ?? NOBODY, Date.now()) };
    return failure ? { status: 'error', ...failure } : { status: 'loading' };
  }, [saved, failure, contacts]);

  const value = useMemo(() => ({ state, ...actions }), [state, actions]);
  return <JournalContext.Provider value={value}>{children}</JournalContext.Provider>;
}
