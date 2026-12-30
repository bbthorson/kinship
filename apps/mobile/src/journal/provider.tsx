import { createRecoveryCode, createTidClock, type LinkedAccount, normalizeRecoveryCode, type VaultContact, type VaultGround } from '@kinship/core';
import { type InteractionKind, isOnBreak, type Ring } from '@kinship/dunbar';
import { nextFlower } from '@kinship/garden';
import * as Crypto from 'expo-crypto';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { type MergePart, pairsOf } from '../contacts/merge';
import type { ContactSummary } from '../contacts/model';
import { useContacts } from '../contacts/provider';
import type { ReachedOut } from '../follow-up/follow-up';
import { readBackup, type ReadBackupResult, saveBackup, shareBackup } from './backup-file';
import { discardJournalDb, KeyLostError, openJournalDb } from './db';
import { buildJournal, type EventDraft, type Journal, planEvergreen, planRhythm, planRing, planSnooze, planTalk } from './journal';
import { fold } from '../contacts/search';
import { mirrorDeviceId } from '../spaces/push-native';
import { afterMerge, detailsOf, type Reachable, staleDetails } from './match';
import { type JournalData, JournalStore, type Merge, type Prefs } from './store';

interface Saved extends JournalData {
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
  /** Random install UUID used for per-device broker watches and push tokens. */
  deviceId: string;
}

type State = { status: 'loading' } | { status: 'error'; keyLost: boolean } | ({ status: 'ready'; journal: Journal } & Saved);

export type RestoreResult = { ok: true } | Extract<ReadBackupResult, { ok: false }>;

interface JournalValue {
  state: State;
  /** `at` is now unless it's given. */
  logTalk: (contact: Reachable, kind: InteractionKind, at?: number) => Promise<void>;
  removeTalk: (tid: string) => Promise<void>;
  /** False when the ring is full and nobody was named to move out. */
  setRing: (contact: Reachable, ring: Ring, moveOut?: string) => Promise<boolean>;
  /** Sets this person's own usual gap in days, or clears it (`null`) back to their label or ring. Also clears evergreen. */
  setRhythm: (contact: Reachable, days: number | null) => Promise<void>;
  /** Marks someone as never fading and never suggested, or turns that off. */
  setEvergreen: (contact: Reachable, evergreen: boolean) => Promise<void>;
  setNext: (contact: Reachable, next: string) => Promise<void>;
  /** Links a contact to an account, or unlinks it. */
  setAccount: (contact: Reachable, account: LinkedAccount | undefined) => Promise<void>;
  /** Keeps up with someone whose contact was just edited here. */
  contactEdited: (personId: string, contact: Reachable) => Promise<void>;
  /** Frees their place in a ring. What was saved about them stays, in case they come back. */
  contactDeleted: (personId: string) => Promise<void>;
  /** Notes a merge before it's made, so it can always be taken back. Returns its id. */
  planMerge: (parts: readonly (MergePart & { contactId: string })[]) => Promise<string>;
  /** Moves everyone in the merge to the one contact. */
  mergeDone: (id: string, contact: Reachable) => Promise<void>;
  /** Forgets a merge that failed or was taken back. `contacts` has what each part is now. */
  mergeOver: (id: string, contacts?: readonly (Reachable | null)[]) => Promise<void>;
  setNotSame: (contactIds: readonly string[]) => Promise<void>;
  setAccountHidden: (key: string, hidden: boolean) => Promise<void>;
  setPrefs: (patch: Partial<Prefs>) => Promise<void>;
  setReachedOut: (reached: ReachedOut | undefined) => Promise<void>;
  markAccountsSeen: (dids: readonly string[]) => Promise<void>;
  dismissAccount: (did: string) => Promise<void>;
  setMessageWith: (contact: Reachable, channelId: string) => Promise<void>;
  /** What this friendship runs on, the main one first. */
  setGrounds: (contact: Reachable, ids: readonly string[]) => Promise<void>;
  /** Adds a label to a contact, reusing one with the same name. */
  addGround: (contact: Reachable, name: string) => Promise<void>;
  updateGround: (id: string, patch: Partial<Pick<VaultGround, 'name' | 'flower' | 'rhythmDays'>>) => Promise<void>;
  /** Pauses a label's people until then, or ends the pause. */
  setBreak: (id: string, until: number | undefined) => Promise<void>;
  removeGround: (id: string) => Promise<void>;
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
  grounds?: VaultGround[];
  events?: EventDraft[];
}

const NOBODY: ContactSummary[] = [];

async function readAll(store: JournalStore): Promise<Saved> {
  let recoveryCode = await store.recoveryCode();
  if (!recoveryCode) {
    recoveryCode = createRecoveryCode(Crypto.getRandomBytes);
    await store.setRecoveryCode(recoveryCode);
  }
  let deviceId = await store.deviceId();
  if (!deviceId) {
    deviceId = Crypto.randomUUID();
    await store.setDeviceId(deviceId);
  }
  void mirrorDeviceId(deviceId).catch(() => undefined);
  const data = await store.load();
  // Whoever already has something saved, from before this or from a backup, doesn't need a welcome.
  const welcomed = data.people.length > 0 || data.unreadable > 0 || (await store.welcomed());
  return { ...data, welcomed, deviceId, lastBackupAt: await store.lastBackupAt(), recoveryCode, dismissedAccounts: await store.dismissedAccounts(), merges: await store.merges(), notSame: await store.notSame(), hiddenAccounts: await store.hiddenAccounts(), prefs: await store.prefs(), reachedOut: await store.reachedOut(), seenAccounts: await store.seenAccounts() };
}

const newestTid = (data: JournalData) => [...data.events, ...data.otherEvents].reduce((max, e) => (e.tid > max ? e.tid : max), '');
const clockAfter = (data: JournalData) => createTidClock(Crypto.getRandomBytes(2).reduce((n, b) => n * 256 + b, 0), newestTid(data) || undefined);

/** Kinship's own records: rings, talks and what to ask next. Contacts themselves stay in Android's database. */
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
        const planned = plan(buildJournal(before.people, before.events, contactsNow.current ?? NOBODY, now, before.grounds), now, before);
        if (!planned) return false;
        const people = planned.people ?? [];
        const events = (planned.events ?? []).map((e) => ({ ...e, tid: nextTid(now) }));
        const grounds = planned.grounds ?? [];
        await store.save(people, events, grounds);
        const changed = new Map(people.map((p) => [p.id, p]));
        const kept = before.people.filter((p) => !changed.has(p.id));
        const regrown = new Map(grounds.map((g) => [g.id, g]));
        const allGrounds = [...before.grounds.map((g) => regrown.get(g.id) ?? g), ...grounds.filter((g) => !before.grounds.some((b) => b.id === g.id))];
        publish({ ...before, people: [...kept, ...people], grounds: allGrounds, events: [...before.events, ...events] });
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
    const withDetail = (j: Journal, before: Saved, contact: Reachable, now: number, value: Partial<VaultContact>, cleared: Partial<VaultContact>): VaultContact[] => {
      const { id, added } = personFor(j, contact, now);
      // Contacts merged on the phone can each have had one. This replaces them all.
      const same = [...before.people, ...added].filter((p) => (j.matches.canonical.get(p.id) ?? p.id) === id);
      return same.map((p) => ({ ...p, ...(p.id === id ? value : cleared), updatedAt: now }));
    };
    const setDetail = async (contact: Reachable, value: Partial<VaultContact>, cleared: Partial<VaultContact>) => {
      await change((j, now, before) => ({ people: withDetail(j, before, contact, now, value, cleared) }));
    };
    const editGround = async (id: string, edit: (g: VaultGround, now: number) => VaultGround) => {
      await change((_, now, before) => ({ grounds: before.grounds.filter((g) => g.id === id).map((g) => ({ ...edit(g, now), updatedAt: now })) }));
    };
    return {
      logTalk: async (contact: Reachable, kind: InteractionKind, at?: number) => {
        await change((j, now) => {
          const { id, added } = personFor(j, contact, now);
          return { people: added, events: planTalk(j.relationships, id, kind, at ?? now, now) };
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
      setRhythm: async (contact: Reachable, days: number | null) => {
        await change((j, now) => {
          const { id, added } = personFor(j, contact, now);
          const events = planRhythm(j.relationships, id, days, now);
          return events.length > 0 ? { people: added, events } : null;
        });
      },
      setEvergreen: async (contact: Reachable, evergreen: boolean) => {
        await change((j, now) => {
          const { id, added } = personFor(j, contact, now);
          const events = planEvergreen(j.relationships, id, evergreen, now);
          return events.length > 0 ? { people: added, events } : null;
        });
      },
      setNext: (contact: Reachable, next: string) => setDetail(contact, { next: next.trim() || undefined }, { next: undefined }),
      setAccount: (contact: Reachable, account: LinkedAccount | undefined) => setDetail(contact, { account }, { account: undefined }),
      setMessageWith: (contact: Reachable, messageWith: string) => setDetail(contact, { messageWith }, { messageWith: undefined }),
      /** Someone's name and only number can change in one edit, and then nothing else would find them again. */
      contactEdited: async (personId: string, contact: Reachable) => {
        await change((j, now, before) => ({
          people: before.people.filter((p) => (j.matches.canonical.get(p.id) ?? p.id) === personId).map((p) => ({ ...p, ...detailsOf(contact), updatedAt: now })),
        }));
      },
      contactDeleted: async (personId: string) => {
        await change((j, now) => {
          const ring = j.relationships.get(personId)?.ring;
          return ring && ring !== 'dormant' ? { events: [{ type: 'tier_set', ring: 'dormant', contactId: personId, at: now }] } : null;
        });
      },
      planMerge: (parts: readonly (MergePart & { contactId: string })[]) =>
        inTurn(async ({ store, saved: before }) => {
          const { matches } = buildJournal(before.people, [], contactsNow.current ?? NOBODY, Date.now());
          const peopleOf = (contactId: string) => [...matches.contactOf].flatMap(([id, c]) => (c.id === contactId ? [id] : []));
          const merge: Merge = { id: Crypto.randomUUID(), parts: parts.map(({ contactId, raws, nameRow }) => ({ raws, nameRow, people: peopleOf(contactId) })) };
          const merges = [...before.merges, merge];
          await store.setMerges(merges);
          publish({ ...before, merges });
          return merge.id;
        }),
      mergeDone: async (id: string, contact: Reachable) => {
        await change((_, now, before) => {
          const people = new Set(before.merges.find((m) => m.id === id)?.parts.flatMap((p) => p.people));
          return { people: before.people.filter((p) => people.has(p.id)).map((p) => ({ ...afterMerge(p, contact), updatedAt: now })) };
        });
      },
      mergeOver: async (id: string, now?: readonly (Reachable | null)[]) => {
        await change((_, at, before) => {
          const parts = before.merges.find((m) => m.id === id)?.parts ?? [];
          return { people: parts.flatMap(({ people }, i) => { const c = now?.[i]; return c ? before.people.filter((p) => people.includes(p.id)).map((p) => ({ ...p, ...detailsOf(c), updatedAt: at })) : []; }) };
        });
        await inTurn(async ({ store, saved: before }) => {
          const merges = before.merges.filter((m) => m.id !== id);
          await store.setMerges(merges);
          publish({ ...before, merges });
        });
      },
      setNotSame: (contactIds: readonly string[]) =>
        inTurn(async ({ store, saved: before }) => {
          const notSame = [...new Set([...before.notSame, ...pairsOf(contactIds)])];
          await store.setNotSame(notSame);
          publish({ ...before, notSame });
        }),
      setAccountHidden: (key: string, hidden: boolean) =>
        inTurn(async ({ store, saved: before }) => {
          const others = before.hiddenAccounts.filter((k) => k !== key);
          const hiddenAccounts = hidden ? [...others, key] : others;
          await store.setHiddenAccounts(hiddenAccounts);
          publish({ ...before, hiddenAccounts });
        }),
      setPrefs: (patch: Partial<Prefs>) =>
        inTurn(async ({ store, saved: before }) => {
          const prefs = { ...before.prefs, ...patch };
          await store.setPrefs(prefs);
          publish({ ...before, prefs });
        }),
      setReachedOut: (reachedOut: ReachedOut | undefined) =>
        inTurn(async ({ store, saved: before }) => {
          await store.setReachedOut(reachedOut);
          publish({ ...before, reachedOut });
        }),
      markAccountsSeen: (dids: readonly string[]) =>
        inTurn(async ({ store, saved: before }) => {
          const seenAccounts = [...new Set([...before.seenAccounts, ...dids])];
          if (seenAccounts.length === before.seenAccounts.length) return;
          await store.setSeenAccounts(seenAccounts);
          publish({ ...before, seenAccounts });
        }),
      dismissAccount: (did: string) =>
        inTurn(async ({ store, saved: before }) => {
          const dismissedAccounts = [...new Set([...before.dismissedAccounts, did])];
          await store.setDismissedAccounts(dismissedAccounts);
          publish({ ...before, dismissedAccounts });
        }),
      setGrounds: (contact: Reachable, ids: readonly string[]) => setDetail(contact, { grounds: ids.length > 0 ? [...ids] : undefined }, { grounds: undefined }),
      addGround: async (contact: Reachable, typed: string) => {
        const name = typed.trim();
        await change((j, now, before) => {
          const existing = before.grounds.find((g) => fold(g.name) === fold(name));
          const ground = existing ?? { id: Crypto.randomUUID(), name, flower: nextFlower(before.grounds.map((g) => g.flower)), breaks: [], createdAt: now, updatedAt: now };
          const current = j.people.get(contact.id)?.grounds.map((g) => g.id) ?? [];
          return {
            grounds: existing ? [] : [ground],
            people: withDetail(j, before, contact, now, { grounds: [...new Set([...current, ground.id])] }, { grounds: undefined }),
          };
        });
      },
      updateGround: (id: string, patch: Partial<Pick<VaultGround, 'name' | 'flower' | 'rhythmDays'>>) => editGround(id, (g) => ({ ...g, ...patch })),
      setBreak: (id: string, until: number | undefined) =>
        editGround(id, (g, now) => {
          // One that's on now is ended or extended. Past ones stay, so their time still doesn't count.
          const on = g.breaks.find((b) => isOnBreak({ name: g.name, breaks: [b] }, now));
          const others = g.breaks.filter((b) => b !== on);
          if (!on && until === undefined) return g;
          return { ...g, breaks: [...others, { from: on?.from ?? now, until: until ?? now }] };
        }),
      removeGround: (id: string) =>
        inTurn(async ({ store, saved: before }) => {
          await store.removeGround(id, Date.now());
          publish({ ...before, grounds: before.grounds.filter((g) => g.id !== id) });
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
    if (saved) return { status: 'ready', ...saved, journal: buildJournal(saved.people, saved.events, contacts ?? NOBODY, Date.now(), saved.grounds) };
    return failure ? { status: 'error', ...failure } : { status: 'loading' };
  }, [saved, failure, contacts]);

  const value = useMemo(() => ({ state, ...actions }), [state, actions]);
  return <JournalContext.Provider value={value}>{children}</JournalContext.Provider>;
}
