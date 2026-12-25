import type { VaultGround } from '@kinship/core';
import { isOnBreak } from '@kinship/dunbar';
import type { Journal, Person } from '../journal/journal';
import { RHYTHMS } from '../journal/setup';

export const peopleWith = (j: Pick<Journal, 'people'>, groundId: string): Person[] =>
  [...j.people.values()].filter((p) => p.grounds.some((g) => g.id === groundId)).sort((a, b) => a.contact.displayName.localeCompare(b.contact.displayName));

/** When a break that's on now ends. */
export const breakUntil = (g: VaultGround, now: number): number | undefined => g.breaks.find((b) => isOnBreak({ name: g.name, breaks: [b] }, now))?.until;

export const formatDay = (at: number, locale?: string): string => new Date(at).toLocaleDateString(locale, { month: 'long', day: 'numeric' });

/** Midnight that many months on. A day the month doesn't have becomes its last one. */
export function monthsFrom(now: number, months: number): number {
  const d = new Date(now);
  const last = new Date(d.getFullYear(), d.getMonth() + months + 1, 0).getDate();
  return new Date(d.getFullYear(), d.getMonth() + months, Math.min(d.getDate(), last)).getTime();
}

export function describeGround(g: VaultGround, people: number, now: number, locale?: string): string {
  const until = breakUntil(g, now);
  const rhythm = RHYTHMS.find((r) => r.days === g.rhythmDays)?.label ?? (g.rhythmDays === undefined ? undefined : `Every ${g.rhythmDays} days`);
  return [people === 1 ? '1 person' : `${people} people`, rhythm, until === undefined ? undefined : `On a break until ${formatDay(until, locale)}`].filter(Boolean).join(' · ');
}
