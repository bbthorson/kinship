import { z } from 'zod';
import type { AlgorithmDefinition, Score, VitalityAlgorithm } from '../algorithm';
import { activeTime } from '../ground';
import { builtInInteractions } from '../interactions';
import { DAY_MS, sortedByTid } from '../model';
import { foldRelationships } from '../relationships';

/**
 * A second, deliberately simpler algorithm: no weights, just "have you been in
 * touch as often as this ring expects?". Any meaningful interaction resets the
 * clock; light ones, such as likes, are ignored unless `countLightSignals`.
 *
 *   score = 100 · clamp(1 − elapsed / (2 · interval))
 *   drifting when elapsed > interval · driftAfter
 *   resting when elapsed > interval · restAfter as well
 *
 * `elapsed` excludes snoozes and the ground's breaks. The interval is the
 * contact's custom half-life hint, else their ground's rhythm, else the ring's. It exists as much to keep the algorithm
 * interface honest as for users who prefer a rhythm to a score.
 */

export const CadenceParams = z.object({
  intervalDays: z
    .object({
      support: z.number().positive().default(7),
      sympathy: z.number().positive().default(30),
      affinity: z.number().positive().default(90),
      clan: z.number().positive().default(365),
    })
    .prefault({}),
  driftAfter: z.number().positive().default(1),
  restAfter: z.number().positive().default(4),
  countLightSignals: z.boolean().default(false),
});
export type CadenceParams = z.infer<typeof CadenceParams>;

function create(p: CadenceParams): VitalityAlgorithm<null> {
  return {
    id: cadenceAlgorithm.id,
    version: cadenceAlgorithm.version,
    // Cheap enough to refold from scratch, so no incremental snapshot.
    fold(events, { now, interactions = builtInInteractions, grounds }) {
      const counted = sortedByTid(events).filter((e) => !(e.type === 'interaction' && !p.countLightSignals && interactions.get(e.kind).light));
      const rels = foldRelationships(counted);
      const scores = new Map<string, Score>();
      for (const r of rels.values()) {
        if (r.ring === 'dormant' || r.evergreen) {
          scores.set(r.contactId, { score: 100, drifting: false, resting: false });
          continue;
        }
        const ground = grounds?.get(r.contactId);
        const interval = (r.customHalfLifeDays ?? ground?.rhythmDays ?? p.intervalDays[r.ring]) * DAY_MS;
        const since = r.lastInteractionAt ?? r.firstSeenAt;
        // Snoozes and breaks pause the clock. They don't restart it.
        const snooze = r.snoozedFrom !== null && r.snoozedUntil !== null ? [{ from: r.snoozedFrom, until: r.snoozedUntil }] : [];
        const elapsed = activeTime(since, now, [...snooze, ...(ground?.breaks ?? [])]);
        const score = 100 * Math.min(1, Math.max(0, 1 - elapsed / (2 * interval)));
        const drifting = elapsed > interval * p.driftAfter;
        scores.set(r.contactId, { score, drifting, resting: drifting && elapsed > interval * p.restAfter });
      }
      return { scores, snapshot: null };
    },
  };
}

export const cadenceAlgorithm: AlgorithmDefinition<CadenceParams, null> = {
  id: 'app.kinship.algorithm.cadence',
  version: 3,
  label: 'Cadence',
  description: 'No scores to game: a contact drifts when you have gone longer than their ring expects without talking.',
  params: CadenceParams,
  create,
};
