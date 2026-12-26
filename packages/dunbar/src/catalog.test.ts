import { describe, expect, it } from 'vitest';
import { cadenceAlgorithm } from './algorithms/cadence';
import { halfLifeAlgorithm } from './algorithms/half-life';
import { builtInAlgorithms } from './suggestions';

describe('builtInAlgorithms', () => {
  it('lists every shipped algorithm', () => {
    expect(builtInAlgorithms.list().map((d) => d.id)).toEqual([halfLifeAlgorithm.id, cadenceAlgorithm.id]);
  });

  it('builds the chosen algorithm with its params', () => {
    const r = builtInAlgorithms.pick({ id: cadenceAlgorithm.id, params: { driftAfter: 2 } });
    expect(r.value.id).toBe(cadenceAlgorithm.id);
  });

  it('falls back to the default for an id this build does not know', () => {
    const r = builtInAlgorithms.pick({ id: 'com.example.future' });
    expect(r.value.id).toBe(halfLifeAlgorithm.id);
  });

  it('reports bad params and still hands back a runnable default', () => {
    const r = builtInAlgorithms.pick({ id: cadenceAlgorithm.id, params: { driftAfter: -1 } });
    expect(r.problem).toBeTruthy();
    expect(r.value.id).toBe(halfLifeAlgorithm.id);
  });
});
