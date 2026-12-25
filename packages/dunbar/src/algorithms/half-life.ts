import { z } from 'zod';
import type { AlgorithmDefinition, Score, VitalityAlgorithm } from '../algorithm';
import { activeTime, type Ground } from '../ground';
import { builtInInteractions, type InteractionTypes } from '../interactions';
import { DAY_MS, DEFAULT_MULCH_DAYS, type DunbarEvent, type Ring, sortedByTid, WEEK_MS } from '../model';

/**
 * The PRD's algorithm: exponential decay with bounded impulses.
 *
 *   Decay:   V(t) = V0 · 2^(−Δt / t½)
 *            Δt excludes snoozes and the ground's breaks. t½ = the contact's
 *            custom half-life, else their ground's rhythm, else the ring's. Evergreen and dormant contacts don't decay.
 *   Impulse: V' = V + W · (1 − V / 100)
 *            Diminishing returns keep V in [0, 100]: an in-person meeting
 *            takes a cold contact from 0 to 45, a warm one from 80 to 89.
 *
 * Likes/reposts ("light" signals) count up to `lightWeeklyCap` of weight per
 * epoch week, floor(at / 7d). The fold is single-pass in tid order, so an
 * interaction logged late applies at the fold's current time.
 */

const ringHalfLives = z
  .object({
    support: z.number().positive().default(7),
    sympathy: z.number().positive().default(21),
    affinity: z.number().positive().default(60),
    clan: z.number().positive().default(180),
  })
  .prefault({});

export const HalfLifeParams = z.object({
  halfLifeDays: ringHalfLives,
  /** Overrides an interaction type's own weight, by its id. */
  weights: z.record(z.string(), z.number().min(0).max(100)).default({}),
  lightWeeklyCap: z.number().min(0).default(6),
  driftThreshold: z.number().min(0).max(100).default(25),
  /** Below this as well, a contact is resting. */
  restThreshold: z.number().min(0).max(100).default(5),
  initialVitality: z.number().min(0).max(100).default(50),
});
export type HalfLifeParams = z.infer<typeof HalfLifeParams>;

interface Contact {
  ring: Ring;
  vitality: number;
  asOf: number;
  snoozedUntil: number | null;
  evergreen: boolean;
  customHalfLifeDays: number | null;
  lightSpent: Map<number, number>;
}

export type HalfLifeSnapshot = Map<string, Contact>;

export function applyImpulse(v: number, weight: number): number {
  return Math.min(100, Math.max(0, v + weight * (1 - v / 100)));
}

function create(p: HalfLifeParams): VitalityAlgorithm<HalfLifeSnapshot> {
  const halfLife = (c: Contact, ground: Ground | undefined): number | null => {
    if (c.evergreen || c.ring === 'dormant') return null;
    return c.customHalfLifeDays ?? ground?.rhythmDays ?? p.halfLifeDays[c.ring];
  };

  const valueAt = (c: Contact, t: number, ground: Ground | undefined): number => {
    const hl = halfLife(c, ground);
    if (hl === null || t <= c.asOf) return c.vitality;
    // A snooze always starts "now", so it covers [asOf, snoozedUntil).
    const start = c.snoozedUntil !== null && c.snoozedUntil > c.asOf ? c.snoozedUntil : c.asOf;
    const dt = activeTime(start, t, ground?.breaks ?? []);
    return c.vitality * Math.pow(2, -dt / (hl * DAY_MS));
  };

  const advance = (c: Contact, t: number, ground: Ground | undefined) => {
    if (t <= c.asOf) return;
    c.vitality = valueAt(c, t, ground);
    c.asOf = t;
    if (c.snoozedUntil !== null && c.snoozedUntil <= t) c.snoozedUntil = null;
  };

  const apply = (c: Contact, e: DunbarEvent, interactions: InteractionTypes, ground: Ground | undefined) => {
    advance(c, e.at, ground);
    switch (e.type) {
      case 'interaction': {
        const type = interactions.get(e.kind);
        let w = p.weights[e.kind] ?? type.weight;
        if (type.light) {
          const week = Math.floor(e.at / WEEK_MS);
          const spent = c.lightSpent.get(week) ?? 0;
          w = Math.min(w, p.lightWeeklyCap - spent);
          if (w <= 0) return;
          c.lightSpent.set(week, spent + w);
        }
        c.vitality = applyImpulse(c.vitality, w);
        c.snoozedUntil = null;
        return;
      }
      case 'tier_set': c.ring = e.ring; return;
      case 'snooze': c.snoozedUntil = e.at + (e.days ?? DEFAULT_MULCH_DAYS) * DAY_MS; return;
      case 'prune': c.ring = 'dormant'; c.snoozedUntil = null; return;
      case 'evergreen_set': c.evergreen = e.evergreen; return;
      case 'half_life_set': c.customHalfLifeDays = e.days; return;
    }
  };

  return {
    id: halfLifeAlgorithm.id,
    version: halfLifeAlgorithm.version,
    fold(events, { now, from, interactions = builtInInteractions, grounds }) {
      const state: HalfLifeSnapshot = new Map();
      if (from) for (const [k, c] of from) state.set(k, { ...c, lightSpent: new Map(c.lightSpent) });
      for (const e of sortedByTid(events)) {
        let c = state.get(e.contactId);
        if (!c) {
          c = { ring: 'clan', vitality: p.initialVitality, asOf: e.at, snoozedUntil: null, evergreen: false, customHalfLifeDays: null, lightSpent: new Map() };
          state.set(e.contactId, c);
        }
        apply(c, e, interactions, grounds?.get(e.contactId));
      }
      const scores = new Map<string, Score>();
      for (const [id, c] of state) {
        const score = valueAt(c, now, grounds?.get(id));
        const drifting = score < p.driftThreshold;
        scores.set(id, { score, drifting, resting: drifting && score < p.restThreshold });
      }
      return { scores, snapshot: state };
    },
  };
}

export const halfLifeAlgorithm: AlgorithmDefinition<HalfLifeParams, HalfLifeSnapshot> = {
  id: 'app.kinship.algorithm.halfLife',
  version: 2,
  label: 'Vitality (half-life)',
  description: 'Every interaction tops a contact up; closeness fades by half each half-life of the ring. The PRD default.',
  params: HalfLifeParams,
  create,
};
