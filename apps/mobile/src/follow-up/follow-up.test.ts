import { describe, expect, it } from 'vitest';
import { type ReachedOut, shouldAsk } from './follow-up';

const at = 1_000_000_000;
const MINUTE = 60_000;
const called: ReachedOut = { contactId: '7', kind: 'call', at };
const friend = { ring: 'support', lastTalkedAt: at - 9 * MINUTE } as const;

describe('asking whether you talked', () => {
  it.each<[string, Parameters<typeof shouldAsk>[1], number, boolean]>([
    ['after a call to someone in a ring', friend, 5 * MINUTE, true],
    ['after a first talk', { ring: 'affinity', lastTalkedAt: undefined }, 5 * MINUTE, true],
    ['not when the call was cancelled', friend, 3000, false],
    ['not the next day', friend, 20 * 60 * MINUTE, false],
    ['not about someone outside the rings', { ring: 'dormant', lastTalkedAt: undefined }, 5 * MINUTE, false],
    ['not about someone Kinship does not know', undefined, 5 * MINUTE, false],
    ['not when it was logged by hand', { ring: 'support', lastTalkedAt: at + MINUTE }, 5 * MINUTE, false],
  ])('%s', (_, person, later, expected) => expect(shouldAsk(called, person, at + later)).toBe(expected));
});
