import { describe, expect, it } from 'vitest';
import { cadenceAlgorithm } from './algorithms/cadence';
import { halfLifeAlgorithm } from './algorithms/half-life';
import { builtInInteractions, InteractionTypes } from './interactions';
import { DAY_MS, type DunbarEvent, DunbarEventSchema } from './model';
import { foldRelationships } from './relationships';
import { builtInSuggesters, quietSuggester, type Suggester, suggestFrom } from './suggestions';
import { ev, T0 } from './test-helpers';

const input = (events: DunbarEvent[], now: number, interactions = builtInInteractions) => ({ relationships: foldRelationships(events), events, interactions, now });
const inRing = (id: string) => ev({ type: 'tier_set', ring: 'support', at: T0 }, id);

describe('quiet suggester', () => {
  it('takes its ways and its algorithm from params', () => {
    const { value } = builtInSuggesters.pick({ id: quietSuggester.id, params: { ways: { support: ['letter'] }, algorithm: { id: cadenceAlgorithm.id, params: { intervalDays: { support: 1 } } } } });
    expect(suggestFrom(value, input([inRing('a')], T0 + 2 * DAY_MS))).toEqual([{ contactId: 'a', reason: { type: 'quiet' }, ways: ['letter'] }]);
  });
});

describe('suggestFrom', () => {
  it("runs any suggester but keeps to the user's decisions", () => {
    const everyone: Suggester = { suggest: () => ['in', 'in', 'out', 'later', 'unknown'].map((contactId) => ({ contactId, reason: { type: 'text', text: 'Because' }, ways: [] })) };
    const events = [inRing('in'), ev({ type: 'tier_set', ring: 'dormant', at: T0 }, 'out'), inRing('later'), ev({ type: 'snooze', at: T0 }, 'later')];
    expect(suggestFrom(everyone, input(events, T0 + DAY_MS)).map((s) => s.contactId)).toEqual(['in']);
  });
});

describe('a break', () => {
  const events = [inRing('a')];
  const suggest = (days: number) =>
    suggestFrom(builtInSuggesters.pick(null).value, { ...input(events, T0 + days * DAY_MS), grounds: new Map([['a', { name: 'Rugby', breaks: [{ from: T0 + 9 * DAY_MS, until: T0 + 60 * DAY_MS }] }]]) }).map((s) => s.reason);

  it('silences suggestions, then is the reason for one', () => {
    expect(suggest(8)).toEqual([{ type: 'quiet' }]);
    expect(suggest(30)).toEqual([]);
    expect(suggest(61)).toEqual([{ type: 'back', ground: 'Rugby' }]);
    expect(suggest(80)).toEqual([{ type: 'quiet' }]);
  });
});

describe('interaction types', () => {
  const now = T0 + 8 * DAY_MS;
  const talked = (kind: string) => [inRing('a'), DunbarEventSchema.parse(ev({ type: 'interaction', kind, at: T0 + 7 * DAY_MS }, 'a'))];

  it.each([cadenceAlgorithm, halfLifeAlgorithm])('counts a kind this build does not know as talking: $label', (def) => {
    const algo = def.create(def.params.parse({}) as never);
    const score = (events: DunbarEvent[]) => algo.fold(events, { now }).scores.get('a')?.score ?? 0;
    expect(score(talked('com.example.letter'))).toBeGreaterThan(score([inRing('a')]));
  });

  it('takes what a kind means from the types given', () => {
    const algo = cadenceAlgorithm.create(cadenceAlgorithm.params.parse({}));
    const interactions = new InteractionTypes([{ id: 'wave', label: 'Waved', weight: 1, light: true }]);
    expect(algo.fold(talked('wave'), { now, interactions }).scores.get('a')?.drifting).toBe(true);
    expect(algo.fold(talked('wave'), { now }).scores.get('a')?.drifting).toBe(false);
  });
});
