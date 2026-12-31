import type { VaultGround } from '@kinship/core';
import { isOnBreak } from '@kinship/dunbar';
import { nextFlower } from '@kinship/garden';
import { fold } from '../contacts/search';
import type { Reachable } from './match';
import { setDetail, withDetail } from './people-actions';
import type { JournalSession } from './session';

/** Labels for what friendships run on (decision 0010). */
export const groundActions = (session: JournalSession) => {
  const edit = async (id: string, change: (g: VaultGround, now: number) => VaultGround): Promise<void> => {
    await session.change((_, now, before) => ({ grounds: before.grounds.filter((g) => g.id === id).map((g) => ({ ...change(g, now), updatedAt: now })) }));
  };
  return {
    /** What this friendship runs on, the main one first. */
    setGrounds: (contact: Reachable, ids: readonly string[]): Promise<void> => setDetail(session, contact, { grounds: ids.length > 0 ? [...ids] : undefined }, { grounds: undefined }),
    /** Adds a label to a contact, reusing one with the same name. */
    addGround: async (contact: Reachable, typed: string): Promise<void> => {
      const name = typed.trim();
      await session.change((j, now, before) => {
        const existing = before.grounds.find((g) => fold(g.name) === fold(name));
        const ground = existing ?? { id: session.random.uuid(), name, flower: nextFlower(before.grounds.map((g) => g.flower)), breaks: [], createdAt: now, updatedAt: now };
        const current = j.people.get(contact.id)?.grounds.map((g) => g.id) ?? [];
        return {
          grounds: existing ? [] : [ground],
          people: withDetail(session, j, before, contact, now, { grounds: [...new Set([...current, ground.id])] }, { grounds: undefined }),
        };
      });
    },
    updateGround: (id: string, patch: Partial<Pick<VaultGround, 'name' | 'flower' | 'rhythmDays'>>): Promise<void> => edit(id, (g) => ({ ...g, ...patch })),
    /** Pauses a label's people until then, or ends the pause. */
    setBreak: (id: string, until: number | undefined): Promise<void> =>
      edit(id, (g, now) => {
        // One that's on now is ended or extended. Past ones stay, so their time still doesn't count.
        const on = g.breaks.find((b) => isOnBreak({ name: g.name, breaks: [b] }, now));
        const others = g.breaks.filter((b) => b !== on);
        if (!on && until === undefined) return g;
        return { ...g, breaks: [...others, { from: on?.from ?? now, until: until ?? now }] };
      }),
    removeGround: (id: string): Promise<void> =>
      session.inTurn(async ({ store, saved }) => {
        await store.removeGround(id, Date.now());
        session.publish({ ...saved, grounds: saved.grounds.filter((g) => g.id !== id) });
      }),
  };
};
