import { DAY_MS } from './model';

/** A stretch of time that doesn't count as going quiet. */
export interface Break {
  from: number;
  until: number;
}

/**
 * What a friendship runs on, such as Rugby or Family: the second axis, separate
 * from how close someone is (decision 0010). This is the part scoring and
 * suggestions may use. It never puts anyone in a ring or moves them between rings.
 */
export interface Ground {
  /** The user's own label. */
  name: string;
  /** The usual gap between talks. The person's own rhythm comes before it, the ring's after it. */
  rhythmDays?: number | undefined;
  /** Such as a sport out of season. */
  breaks?: readonly Break[];
}

/** Each contact's main ground, by contact id. */
export type Grounds = ReadonlyMap<string, Ground>;

export const isOnBreak = (g: Ground | undefined, now: number): boolean => g?.breaks?.some((b) => b.from <= now && now < b.until) ?? false;

/** Whether a break ended in the last `days`, and no other is on. */
export const isBackFromBreak = (g: Ground | undefined, now: number, days: number): boolean =>
  !isOnBreak(g, now) && (g?.breaks?.some((b) => b.until <= now && now - b.until < days * DAY_MS) ?? false);

/** Time between two moments, leaving out breaks. Overlapping breaks count once. */
export function activeTime(from: number, to: number, breaks: readonly Break[]): number {
  let active = Math.max(0, to - from);
  let covered = from;
  for (const b of [...breaks].sort((x, y) => x.from - y.from)) {
    const start = Math.max(covered, b.from);
    const end = Math.min(to, b.until);
    if (end <= start) continue;
    active -= end - start;
    covered = end;
  }
  return active;
}
