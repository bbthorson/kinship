import { isOnBreak } from '@kinship/dunbar';
import { type Flower, flowerOf, type PlantVisual, type Season, type Stage } from '@kinship/garden';
import { today, upcomingBirthday, when } from '../contacts/occasions';
import type { Person } from '../journal/journal';
import { isSameDay } from '../journal/journal';
import { interactions } from '../journal/setup';

export type { Season, Stage };

export interface Plant {
  flower: Flower;
  stage: Stage;
  season: Season;
  /** Its clock is stopped, by "Not now" or by a break for its label. */
  mulched: boolean;
  /** Marked as never fading (evergreen). */
  evergreen: boolean;
  /** When their birthday is ("today", "tomorrow", "Thursday") if within the next week. */
  birthday: string | undefined;
}

export function toPlantVisual(plant: Plant): PlantVisual {
  return { flower: plant.flower, stage: plant.stage, season: plant.season, mulched: plant.mulched, birthday: plant.birthday !== undefined };
}

/** Days you talked on, not talks, so a flurry of messages is one day. */
const STAGE_DAYS: readonly [Stage, number][] = [[4, 15], [3, 5], [2, 1]];

export function daysTalked(p: Pick<Person, 'talks'>): number {
  // Newest first, so talks on one day are next to each other.
  const talks = p.talks.filter((t) => !interactions.get(t.kind).light);
  return talks.filter((t, i) => i === 0 || !isSameDay(t.at, talks[i - 1]?.at ?? 0)).length;
}

/** The plant for someone in the rings, or nothing for anyone outside them. */
export function plantOf(
  p: Pick<Person, 'contact' | 'ring' | 'talks' | 'score' | 'grounds' | 'snoozed' | 'evergreen'>,
  now: number,
  locale?: string,
): Plant | undefined {
  if (p.ring === 'dormant') return undefined;
  const days = daysTalked(p);
  const stage = STAGE_DAYS.find(([, least]) => days >= least)?.[0] ?? 1;
  const bday = upcomingBirthday(p.contact, today(new Date(now)));
  return {
    flower: flowerOf(p.grounds[0]?.flower),
    stage,
    // A new plant has nothing to have gone quiet from; an evergreen one always stays in bloom once it has flowered.
    season: stage === 1 ? 'green' : p.evergreen ? 'bloom' : p.score?.resting ? 'rest' : p.score?.drifting ? 'green' : 'bloom',
    mulched: !p.evergreen && (p.snoozed || isOnBreak(p.grounds[0], now)),
    evergreen: p.evergreen,
    birthday: bday ? when(bday, locale) : undefined,
  };
}

const STAGE_WORDS: Record<Stage, string> = { 1: 'Just planted', 2: 'First flower', 3: 'Well rooted', 4: 'Full grown' };
const SEASON_WORDS: Record<Season, string> = { bloom: 'in bloom', green: 'green for now', rest: 'resting' };

/** The plant in words, since nothing should be shown by color or shape alone. */
export function describePlant(p: Plant): string {
  const state = p.evergreen ? (p.stage === 1 ? 'never fades' : 'always in bloom') : p.stage === 1 ? undefined : SEASON_WORDS[p.season];
  return [STAGE_WORDS[p.stage], state, p.mulched ? 'on a break' : undefined, p.birthday ? `birthday ${p.birthday}` : undefined].filter(Boolean).join(', ');
}
