import type { LinkedAccount, VaultContact } from '@kinship/core';
import type { InteractionKind, Ring } from '@kinship/dunbar';
import { type Journal, planEvergreen, planRhythm, planRing, planSnooze, planTalk } from './journal';
import { detailsOf, type Reachable } from './match';
import type { JournalSession, Saved } from './session';

/** Finds someone's Kinship id, or makes them one the first time something is saved about them. */
function personFor(session: JournalSession, j: Journal, contact: Reachable, now: number): { id: string; added: VaultContact[] } {
  const id = j.matches.personOf.get(contact.id);
  if (id) return { id, added: [] };
  const person: VaultContact = { id: session.random.uuid(), ...detailsOf(contact), createdAt: now, updatedAt: now };
  return { id: person.id, added: [person] };
}

/** Contacts merged on the phone can each have had a value of their own. This replaces them all. */
export function withDetail(session: JournalSession, j: Journal, before: Saved, contact: Reachable, now: number, value: Partial<VaultContact>, cleared: Partial<VaultContact>): VaultContact[] {
  const { id, added } = personFor(session, j, contact, now);
  const same = [...before.people, ...added].filter((p) => (j.matches.canonical.get(p.id) ?? p.id) === id);
  return same.map((p) => ({ ...p, ...(p.id === id ? value : cleared), updatedAt: now }));
}

export async function setDetail(session: JournalSession, contact: Reachable, value: Partial<VaultContact>, cleared: Partial<VaultContact>): Promise<void> {
  await session.change((j, now, before) => ({ people: withDetail(session, j, before, contact, now, value, cleared) }));
}

/** Rings, talks and what's kept about one person. */
export const peopleActions = (session: JournalSession) => ({
  /** `at` is now unless it's given. */
  logTalk: async (contact: Reachable, kind: InteractionKind, at?: number): Promise<void> => {
    await session.change((j, now) => {
      const { id, added } = personFor(session, j, contact, now);
      return { people: added, events: planTalk(j.relationships, id, kind, at ?? now, now) };
    });
  },
  removeTalk: (tid: string): Promise<void> =>
    session.inTurn(async ({ store, saved }) => {
      await store.removeEvent(tid);
      session.publish({ ...saved, events: saved.events.filter((e) => e.tid !== tid) });
    }),
  /** False when the ring is full and nobody was named to move out. */
  setRing: (contact: Reachable, ring: Ring, moveOut?: string): Promise<boolean> =>
    session.change((j, now) => {
      const { id, added } = personFor(session, j, contact, now);
      const plan = planRing(j.relationships, id, ring, now, moveOut);
      return plan.ok ? { people: added, events: plan.events } : null;
    }),
  /** Sets this person's own usual gap in days, or clears it (`null`) back to their label or ring. Also clears evergreen. */
  setRhythm: async (contact: Reachable, days: number | null): Promise<void> => {
    await session.change((j, now) => {
      const { id, added } = personFor(session, j, contact, now);
      const events = planRhythm(j.relationships, id, days, now);
      return events.length > 0 ? { people: added, events } : null;
    });
  },
  /** Marks someone as never fading and never suggested, or turns that off. */
  setEvergreen: async (contact: Reachable, evergreen: boolean): Promise<void> => {
    await session.change((j, now) => {
      const { id, added } = personFor(session, j, contact, now);
      const events = planEvergreen(j.relationships, id, evergreen, now);
      return events.length > 0 ? { people: added, events } : null;
    });
  },
  notNow: async (personId: string): Promise<void> => {
    await session.change((_, now) => ({ events: planSnooze(personId, now) }));
  },
  setNext: (contact: Reachable, next: string): Promise<void> => setDetail(session, contact, { next: next.trim() || undefined }, { next: undefined }),
  /** Links a contact to an account, or unlinks it. */
  setAccount: (contact: Reachable, account: LinkedAccount | undefined): Promise<void> => setDetail(session, contact, { account }, { account: undefined }),
  setMessageWith: (contact: Reachable, messageWith: string): Promise<void> => setDetail(session, contact, { messageWith }, { messageWith: undefined }),
  /**
   * Keeps up with someone whose contact was just edited here. Their name and only number
   * can change in one edit, and then nothing else would find them again.
   */
  contactEdited: async (personId: string, contact: Reachable): Promise<void> => {
    await session.change((j, now, before) => ({
      people: before.people.filter((p) => (j.matches.canonical.get(p.id) ?? p.id) === personId).map((p) => ({ ...p, ...detailsOf(contact), updatedAt: now })),
    }));
  },
  /** Frees their place in a ring. What was saved about them stays, in case they come back. */
  contactDeleted: async (personId: string): Promise<void> => {
    await session.change((j, now) => {
      const ring = j.relationships.get(personId)?.ring;
      return ring && ring !== 'dormant' ? { events: [{ type: 'tier_set', ring: 'dormant', contactId: personId, at: now }] } : null;
    });
  },
});
