import { builtInAlgorithms, builtInInteractions, builtInSuggesters, cadenceAlgorithm, type Choice, type InteractionKind, quietSuggester, type Ring, RING_CAPS } from '@kinship/dunbar';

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

/** Usual gap between talks for each ring, in days, when neither the person nor their main label overrides it. */
export const RING_RHYTHMS: Record<Exclude<Ring, 'dormant'>, number> = { support: 7, sympathy: 30, affinity: 90, clan: 365 };

/** Who has gone quiet, by how long since you talked, with no score to watch. The garden's seasons use it too. */
const QUIET: Choice = { id: cadenceAlgorithm.id, params: { intervalDays: RING_RHYTHMS } };
export const pickedAlgorithm = builtInAlgorithms.pick(QUIET);
export const algorithm = pickedAlgorithm.value;

const SUGGEST: Choice = {
  id: quietSuggester.id,
  params: { algorithm: QUIET },
};
export const picked = builtInSuggesters.pick(SUGGEST);
export const suggester = picked.value;

/** At most this many suggestions on home. */
export const MAX_SUGGESTIONS = 2;
export const NOT_NOW_DAYS = 7;

/** Offered as the usual gap between talks for a label or person, in days. */
export const RHYTHMS: readonly { days: number; label: string }[] = [
  { days: 7, label: 'Weekly' },
  { days: 14, label: 'Every 2 weeks' },
  { days: 30, label: 'Monthly' },
  { days: 90, label: 'Every few months' },
  { days: 182, label: 'Twice a year' },
  { days: 365, label: 'Yearly' },
];

export function describeRhythm(days: number): string {
  return RHYTHMS.find((r) => r.days === days)?.label ?? (days === 1 ? 'Daily' : `Every ${days} days`);
}

/** How long a label can take a break for, in months. */
export const BREAK_MONTHS: readonly number[] = [1, 3, 6];
