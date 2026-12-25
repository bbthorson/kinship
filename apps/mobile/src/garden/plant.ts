import { isOnBreak } from '@kinship/dunbar';
import type { Person } from '../journal/journal';
import { isSameDay } from '../journal/journal';
import { interactions } from '../journal/setup';
import { type Flower, flowerOf } from './flowers';

/** How much of a history you've logged together. Time apart never lowers it. */
export type Stage = 1 | 2 | 3 | 4;
/** How recent things are, by the scoring algorithm's opinion. */
export type Season = 'bloom' | 'green' | 'rest';

export interface Plant {
  flower: Flower;
  stage: Stage;
  season: Season;
  /** Its clock is stopped, by "Not now" or by a break for its label. */
  mulched: boolean;
}

/** Days you talked on, not talks, so a flurry of messages is one day. */
const STAGE_DAYS: readonly [Stage, number][] = [[4, 15], [3, 5], [2, 1]];

export function daysTalked(p: Pick<Person, 'talks'>): number {
  // Newest first, so talks on one day are next to each other.
  const talks = p.talks.filter((t) => !interactions.get(t.kind).light);
  return talks.filter((t, i) => i === 0 || !isSameDay(t.at, talks[i - 1]?.at ?? 0)).length;
}

/** The plant for someone in the rings, or nothing for anyone outside them. */
export function plantOf(p: Pick<Person, 'ring' | 'talks' | 'score' | 'grounds' | 'snoozed'>, now: number): Plant | undefined {
  if (p.ring === 'dormant') return undefined;
  const days = daysTalked(p);
  const stage = STAGE_DAYS.find(([, least]) => days >= least)?.[0] ?? 1;
  return {
    flower: flowerOf(p.grounds[0]?.flower),
    stage,
    // A new plant has nothing to have gone quiet from.
    season: stage === 1 ? 'green' : p.score?.resting ? 'rest' : p.score?.drifting ? 'green' : 'bloom',
    mulched: p.snoozed || isOnBreak(p.grounds[0], now),
  };
}

const STAGE_WORDS: Record<Stage, string> = { 1: 'Just planted', 2: 'First flower', 3: 'Well rooted', 4: 'Full grown' };
const SEASON_WORDS: Record<Season, string> = { bloom: 'in bloom', green: 'green for now', rest: 'resting' };

/** The plant in words, since nothing should be shown by color or shape alone. */
export function describePlant(p: Plant): string {
  return [STAGE_WORDS[p.stage], p.stage === 1 ? undefined : SEASON_WORDS[p.season], p.mulched ? 'on a break' : undefined].filter(Boolean).join(', ');
}
