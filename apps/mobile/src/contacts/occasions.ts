import { formatDate, formatLabel } from './format';
import type { ContactDate, ContactSummary, DatedEntry } from './model';

/** A calendar day on the phone, with no time or time zone. */
export interface Day {
  year: number;
  month: number;
  day: number;
}

export interface Occasion {
  contact: ContactSummary;
  kind: 'birthday' | 'anniversary' | 'other';
  label: string;
  on: Day;
  /** Whole days from today: 0 is today. */
  days: number;
  /** The age or number of years, when the year is known. */
  years: number | undefined;
}

const DAY_MS = 86_400_000;
const utc = (d: Day): number => Date.UTC(d.year, d.month - 1, d.day);
const leap = (y: number): boolean => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

export const today = (now = new Date()): Day => ({ year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() });

/** The next time a date comes round. 29 February is kept on the 28th in other years. */
export function nextTime(date: ContactDate, from: Day): Day {
  const inYear = (year: number): Day => ({ year, month: date.month, day: date.month === 2 && date.day === 29 && !leap(year) ? 28 : date.day });
  if (date.year && date.year > from.year) return inYear(date.year); // hasn't happened yet
  const thisYear = inYear(from.year);
  return utc(thisYear) >= utc(from) ? thisYear : inYear(from.year + 1);
}

export function toOccasion(contact: ContactSummary, entry: DatedEntry, from: Day): Occasion | null {
  if (!entry.date) return null;
  const on = nextTime(entry.date, from);
  const name = entry.label?.toLowerCase();
  const years = entry.date.year ? on.year - entry.date.year : 0;
  return {
    contact,
    kind: name === 'birthday' || name === 'anniversary' ? name : 'other',
    label: name === 'other' ? 'Date' : formatLabel(entry.label, 'Date'),
    on,
    days: Math.round((utc(on) - utc(from)) / DAY_MS),
    // Some apps store a made-up year, such as 1604, for "year unknown".
    years: years > 0 && years <= 120 ? years : undefined,
  };
}

/** Everyone's occasions, soonest first, favorites first within a day, each listed once. */
export function upcoming(contacts: readonly ContactSummary[], from: Day): Occasion[] {
  const seen = new Set<string>();
  return contacts
    .flatMap((c) => c.dates.map((d) => toOccasion(c, d, from)))
    .filter((o): o is Occasion => o !== null)
    .filter((o) => {
      const key = `${o.contact.id} ${o.label} ${o.on.month}-${o.on.day}`;
      return !seen.has(key) && seen.add(key);
    })
    .sort((a, b) => a.days - b.days || Number(b.contact.isFavourite) - Number(a.contact.isFavourite) || a.contact.displayName.localeCompare(b.contact.displayName));
}

const SOON_DAYS = 7;

/** The one to feature: a favorite's within a week, or else whatever is next. */
export function pickFeatured(occasions: readonly Occasion[]): Occasion | undefined {
  return occasions.find((o) => o.contact.isFavourite && o.days <= SOON_DAYS) ?? occasions[0];
}

/** This contact's birthday if it's within the next week (0–6 days), or undefined. */
export function upcomingBirthday(contact: ContactSummary, from: Day): Occasion | undefined {
  return upcoming([contact], from).find((o) => o.kind === 'birthday' && o.days < 7);
}

export const firstName = (c: ContactSummary): string => c.givenName ?? c.displayName;

/** "today", "tomorrow", "Thursday", then "March 9". */
export function when(o: Occasion, locale?: string): string {
  if (o.days === 0) return 'today';
  if (o.days === 1) return 'tomorrow';
  if (o.days < 7) return new Date(utc(o.on)).toLocaleDateString(locale, { timeZone: 'UTC', weekday: 'long' });
  return formatDate({ year: undefined, month: o.on.month, day: o.on.day }, locale);
}

export function headline(o: Occasion, locale?: string): string {
  const name = firstName(o.contact);
  return o.kind === 'other' ? `${name}: ${o.label}, ${when(o, locale)}` : `${name}’s ${o.kind} is ${when(o, locale)}`;
}

/** "Turns 40", "12 years", or nothing when the year isn't known. */
export function milestone(o: Occasion): string | undefined {
  if (o.years === undefined) return undefined;
  if (o.kind === 'birthday') return `Turns ${o.years}`;
  return o.years === 1 ? '1 year' : `${o.years} years`;
}
