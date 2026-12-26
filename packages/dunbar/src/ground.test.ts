import { describe, expect, it } from 'vitest';
import { cadenceAlgorithm } from './algorithms/cadence';
import { halfLifeAlgorithm } from './algorithms/half-life';
import { activeTime, type Ground } from './ground';
import { DAY_MS } from './model';
import { ev, T0 } from './test-helpers';

const day = (n: number) => T0 + n * DAY_MS;
const algorithms = [cadenceAlgorithm.create(cadenceAlgorithm.params.parse({})), halfLifeAlgorithm.create(halfLifeAlgorithm.params.parse({}))];

describe('activeTime', () => {
  it.each<[string, [number, number][], number]>([
    ['no breaks', [], 10],
    ['one inside', [[2, 5]], 7],
    ['overlapping ones once', [[2, 6], [4, 8]], 4],
    ['one inside another', [[2, 8], [3, 4]], 4],
    ['only the part in range', [[-5, 1], [9, 20]], 8],
    ['one that covers everything', [[-1, 20]], 0],
  ])('leaves out %s', (_, breaks, days) => {
    expect(activeTime(day(0), day(10), breaks.map(([a, b]) => ({ from: day(a), until: day(b) }))) / DAY_MS).toBe(days);
  });
});

describe.each(algorithms)('a ground in $id', (algo) => {
  const score = (ground: Ground | undefined, now: number, extra: Parameters<typeof ev>[0][] = []) => {
    const events = [ev({ type: 'tier_set', ring: 'support', at: T0 }), ev({ type: 'interaction', kind: 'call', at: T0 }), ...extra.map((e) => ev(e))];
    return algo.fold(events, { now, ...(ground ? { grounds: new Map([['c1', ground]]) } : {}) }).scores.get('c1')?.score ?? 0;
  };

  it("sets the rhythm, unless the person has their own", () => {
    const slow = { name: 'College', rhythmDays: 180 };
    expect(score(slow, day(6))).toBeGreaterThan(score(undefined, day(6)));
    expect(score(slow, day(6), [{ type: 'half_life_set', days: 7, at: T0 }])).toBeCloseTo(score(undefined, day(6)));
  });

  it('stops the clock during a break, and carries on after it', () => {
    const rugby = { name: 'Rugby', breaks: [{ from: day(3), until: day(100) }] };
    expect(score(rugby, day(90))).toBeCloseTo(score(undefined, day(3)));
    expect(score(rugby, day(102))).toBeCloseTo(score(undefined, day(5)));
  });
});
