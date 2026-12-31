import { type MergePart, pairsOf } from '../contacts/merge';
import { buildJournal } from './journal';
import { afterMerge, detailsOf, type Reachable } from './match';
import type { JournalSession } from './session';
import type { Merge } from './store';

/** Keeping people attached to contacts that are merged, and taken apart again (decision 0012). */
export const mergeActions = (session: JournalSession) => ({
  /** Notes a merge before it's made, so it can always be taken back. Returns its id. */
  planMerge: (parts: readonly (MergePart & { contactId: string })[]): Promise<string> =>
    session.inTurn(async ({ store, saved }) => {
      const { matches } = buildJournal(saved.people, [], session.contacts, Date.now());
      const peopleOf = (contactId: string) => [...matches.contactOf].flatMap(([id, c]) => (c.id === contactId ? [id] : []));
      const merge: Merge = { id: session.random.uuid(), parts: parts.map(({ contactId, raws, nameRow }) => ({ raws, nameRow, people: peopleOf(contactId) })) };
      const merges = [...saved.merges, merge];
      await store.setMerges(merges);
      session.publish({ ...saved, merges });
      return merge.id;
    }),
  /** Moves everyone in the merge to the one contact. */
  mergeDone: async (id: string, contact: Reachable): Promise<void> => {
    await session.change((_, now, before) => {
      const people = new Set(before.merges.find((m) => m.id === id)?.parts.flatMap((p) => p.people));
      return { people: before.people.filter((p) => people.has(p.id)).map((p) => ({ ...afterMerge(p, contact), updatedAt: now })) };
    });
  },
  /** Forgets a merge that failed or was taken back. `contacts` has what each part is now. */
  mergeOver: async (id: string, contacts?: readonly (Reachable | null)[]): Promise<void> => {
    await session.change((_, now, before) => {
      const parts = before.merges.find((m) => m.id === id)?.parts ?? [];
      return {
        people: parts.flatMap(({ people }, i) => {
          const contact = contacts?.[i];
          if (!contact) return [];
          return before.people.filter((p) => people.includes(p.id)).map((p) => ({ ...p, ...detailsOf(contact), updatedAt: now }));
        }),
      };
    });
    await session.inTurn(async ({ store, saved }) => {
      const merges = saved.merges.filter((m) => m.id !== id);
      await store.setMerges(merges);
      session.publish({ ...saved, merges });
    });
  },
  setNotSame: (contactIds: readonly string[]): Promise<void> =>
    session.inTurn(async ({ store, saved }) => {
      const notSame = [...new Set([...saved.notSame, ...pairsOf(contactIds)])];
      await store.setNotSame(notSame);
      session.publish({ ...saved, notSame });
    }),
});
