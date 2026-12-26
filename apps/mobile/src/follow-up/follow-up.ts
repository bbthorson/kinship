import type { InteractionKind } from '@kinship/dunbar';
import { z } from 'zod';
import type { Person } from '../journal/journal';

/** A call or message started from Kinship, kept until it has asked about it. */
export const ReachedOutSchema = z.object({ contactId: z.string(), kind: z.enum(['call', 'dm_thread']), at: z.number() });
export type ReachedOut = z.infer<typeof ReachedOutSchema> & { kind: InteractionKind };

/** Coming back sooner than this means the call or message didn't happen. */
export const TOO_SOON_MS = 10_000;
/** Later than this, nobody remembers which call it was. */
export const TOO_LATE_MS = 12 * 3_600_000;

/**
 * Whether to ask if they talked. Only for people in a ring, so a call to the
 * dentist never brings it up, and not when a talk was already logged since.
 */
export function shouldAsk(reached: ReachedOut, person: Pick<Person, 'ring' | 'lastTalkedAt'> | undefined, now: number): boolean {
  const away = now - reached.at;
  return away >= TOO_SOON_MS && away < TOO_LATE_MS && person !== undefined && person.ring !== 'dormant' && (person.lastTalkedAt ?? 0) < reached.at;
}
