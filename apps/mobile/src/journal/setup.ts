import { builtInInteractions, builtInSuggesters, cadenceAlgorithm, type Choice, type InteractionKind, quietSuggester, type Ring, RING_CAPS } from '@kinship/dunbar';

/**
 * How Kinship is set up: what you can log, how rings are named, and who gets
 * suggested. These are choices, not rules (decision 0006). Change them here;
 * nothing already saved depends on them.
 */

/** What each kind of talk is called and how to start one. */
export const interactions = builtInInteractions;

/** The buttons for logging a talk, in order. */
export const LOGGABLE: readonly InteractionKind[] = ['call', 'dm_thread', 'in_person'];

export const RING_LABELS: Record<Ring, string> = { support: 'Closest', sympathy: 'Close friends', affinity: 'Friends', clan: 'Wider circle', dormant: 'Not in a ring' };
/** The rings offered. Anyone can also be in none. */
export const CHOOSABLE_RINGS: readonly Ring[] = ['support', 'sympathy', 'affinity'];
/** The ring the welcome screen fills. */
export const FIRST_RING: Ring = 'support';
export const FIRST_RING_SIZE = RING_CAPS[FIRST_RING];

const SUGGEST: Choice = {
  id: quietSuggester.id,
  params: {
    // How long since you talked, with no score to watch.
    algorithm: { id: cadenceAlgorithm.id, params: { intervalDays: { support: 7, sympathy: 30, affinity: 90, clan: 365 } } },
  },
};
export const picked = builtInSuggesters.pick(SUGGEST);
export const suggester = picked.value;

/** At most this many suggestions on home. */
export const MAX_SUGGESTIONS = 2;
export const NOT_NOW_DAYS = 7;
