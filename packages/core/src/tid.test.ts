import { describe, expect, it } from 'vitest';
import { createTidClock, TID } from './tid';

describe('createTidClock', () => {
  it('sorts in the order made, even within a millisecond or when the clock goes back', () => {
    const next = createTidClock(5);
    const tids = [1_800_000_000_000, 1_800_000_000_000, 1_700_000_000_000, 1_800_000_000_001].map(next);
    expect(tids.every((t) => TID.test(t))).toBe(true);
    expect([...tids].sort()).toEqual(tids);
    expect(new Set(tids).size).toBe(4);
  });

  it('continues after the newest stored one', () => {
    const stored = createTidClock(1)(1_900_000_000_000);
    expect(createTidClock(2, stored)(1_800_000_000_000) > stored).toBe(true);
  });

  it('puts the time above the 10-bit clock id', () => {
    // One microsecond, clock 0, then clock 1.
    expect(createTidClock(0)(0)).toBe('2222222222322');
    expect(createTidClock(1)(0)).toBe('2222222222323');
  });
});
