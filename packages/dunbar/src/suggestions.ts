import { z } from 'zod';
import type { VitalityAlgorithm } from './algorithm';
import { cadenceAlgorithm } from './algorithms/cadence';
import { halfLifeAlgorithm } from './algorithms/half-life';
import { type Grounds, isBackFromBreak, isOnBreak } from './ground';
import type { InteractionTypes } from './interactions';
import type { DunbarEvent, InteractionKind, Ring } from './model';
import type { Relationship } from './relationships';
import { Catalog, type Definition } from './replaceable';
import { gardenWalk, isEligible } from './rings';

/**
 * Replaceable suggestions: who to get in touch with, why, and how. Like scoring
 * (decision 0001), a suggester is an opinion, so it can be swapped, and it never
 * overrules the user: `suggestFrom` drops anyone they've left out of the rings,
 * snoozed or marked evergreen, or whose main ground is on a break.
 */
export interface Suggestion {
  contactId: string;
  /** `quiet` and `back` (a ground's break has just ended) are worded by the app. `text` is shown as it is. */
  reason: { type: 'quiet' } | { type: 'back'; ground: string } | { type: 'text'; text: string };
  /** Interaction types to offer, best first. */
  ways: readonly InteractionKind[];
}

export interface SuggestionInput {
  relationships: Map<string, Relationship>;
  events: readonly DunbarEvent[];
  interactions: InteractionTypes;
  grounds?: Grounds;
  now: number;
}

export interface Suggester {
  suggest(input: SuggestionInput): Suggestion[];
}

/** Every scoring algorithm this build ships. Adding one is adding it here. */
export const builtInAlgorithms = new Catalog<VitalityAlgorithm>([halfLifeAlgorithm, cadenceAlgorithm], halfLifeAlgorithm.id);

const ChoiceSchema = z.object({ id: z.string(), params: z.unknown().optional() });
const ways = z.array(z.string());

export const QuietParams = z.object({
  /** Decides who has gone quiet. */
  algorithm: ChoiceSchema.default({ id: cadenceAlgorithm.id }),
  /** For this long after a ground's break, that's the reason given. */
  backDays: z.number().positive().default(14),
  /** How to get in touch, by ring. */
  ways: z
    .object({
      support: ways.default(['dm_thread', 'call']),
      sympathy: ways.default(['dm_thread', 'call']),
      affinity: ways.default(['dm_thread', 'call']),
      clan: ways.default(['dm_thread', 'call']),
    } satisfies Record<Exclude<Ring, 'dormant'>, unknown>)
    .prefault({}),
});
export type QuietParams = z.infer<typeof QuietParams>;

export const quietSuggester: Definition<Suggester, QuietParams> = {
  id: 'app.kinship.suggester.quiet',
  version: 1,
  label: "It's been a while",
  description: 'People in your rings you have gone longer than usual without talking to, closest first.',
  params: QuietParams,
  create(p) {
    const algorithm = builtInAlgorithms.pick(p.algorithm).value;
    return {
      suggest({ relationships, events, interactions, grounds, now }) {
        const { scores } = algorithm.fold(events, { now, interactions, ...(grounds ? { grounds } : {}) });
        return gardenWalk(relationships, scores, now, { max: Number.POSITIVE_INFINITY }).map(({ relationship: r }) => {
          const ground = grounds?.get(r.contactId);
          return {
            contactId: r.contactId,
            reason: ground && isBackFromBreak(ground, now, p.backDays) ? { type: 'back', ground: ground.name } : { type: 'quiet' },
            ways: r.ring === 'dormant' ? [] : p.ways[r.ring],
          };
        });
      },
    };
  },
};

/** Every suggester this build ships. Adding one is adding it here. */
export const builtInSuggesters = new Catalog<Suggester>([quietSuggester], quietSuggester.id);

/** Runs a suggester and keeps to the user's own decisions, whatever it returns. */
export function suggestFrom(suggester: Suggester, input: SuggestionInput): Suggestion[] {
  const seen = new Set<string>();
  return suggester.suggest(input).filter(({ contactId }) => {
    const r = input.relationships.get(contactId);
    if (!r || !isEligible(r, input.now) || isOnBreak(input.grounds?.get(contactId), input.now) || seen.has(contactId)) return false;
    seen.add(contactId);
    return true;
  });
}
