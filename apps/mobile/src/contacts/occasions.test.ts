import { describe, expect, it } from 'vitest';
import { parseDates, parseSummaries } from './model';
import { headline, milestone, nextTime, pickFeatured, upcoming, upcomingBirthday, when } from './occasions';
import { type Range, readAround } from './read-around';

const from = { year: 2027, month: 1, day: 5 }; // a Tuesday

type Entry = [label: string | null, month: number, day: number, year?: number];
function people(...list: { name: string; favorite?: boolean; dates: Entry[] }[]) {
  const dates = parseDates(list.map((p) => ({ id: p.name, dates: p.dates.map(([label, month, day, year], i) => ({ id: String(i), label, date: { month, day, year } })) })));
  return parseSummaries(list.map((p) => ({ id: p.name, fullName: `${p.name} Smith`, givenName: p.name, isFavourite: p.favorite })), dates).contacts;
}

describe('nextTime', () => {
  it.each([
    ['today', { month: 1, day: 5, year: 1990 }, { year: 2027, month: 1, day: 5 }],
    ['yesterday', { month: 1, day: 4, year: undefined }, { year: 2028, month: 1, day: 4 }],
    ['29 February in a common year', { month: 2, day: 29, year: 1992 }, { year: 2027, month: 2, day: 28 }],
    ['a date still to come', { month: 6, day: 1, year: 2029 }, { year: 2029, month: 6, day: 1 }],
  ])('%s', (_, date, expected) => expect(nextTime(date, from)).toEqual(expected));

  it('keeps 29 February in a leap year', () => {
    expect(nextTime({ month: 2, day: 29, year: 1992 }, { year: 2028, month: 1, day: 1 }).day).toBe(29);
  });
});

describe('upcoming', () => {
  it('sorts by day, then favorites, and lists a repeated date once', () => {
    const list = upcoming(
      people({ name: 'Al', dates: [['birthday', 1, 9]] }, { name: 'Zoe', favorite: true, dates: [['birthday', 1, 9], ['Birthday', 1, 9, 1990]] }, { name: 'Bo', dates: [['birthday', 1, 6]] }),
      from,
    );
    expect(list.map((o) => [o.contact.id, o.days])).toEqual([['Bo', 1], ['Zoe', 4], ['Al', 4]]);
  });

  it('features a favorite within a week, or else whoever is next', () => {
    const [bo, near, far] = [{ name: 'Bo', dates: [['birthday', 1, 6]] }, { name: 'Zoe', favorite: true, dates: [['birthday', 1, 12]] }, { name: 'Zoe', favorite: true, dates: [['birthday', 1, 13]] }] satisfies Parameters<typeof people>;
    expect(pickFeatured(upcoming(people(bo, near), from))?.contact.id).toBe('Zoe');
    expect(pickFeatured(upcoming(people(bo, far), from))?.contact.id).toBe('Bo');
    expect(pickFeatured([])).toBeUndefined();
  });

  it.each<[Entry, string, string | undefined]>([
    [['birthday', 1, 5, 1987], 'Ada’s birthday is today', 'Turns 40'],
    [['birthday', 1, 6], 'Ada’s birthday is tomorrow', undefined],
    [['anniversary', 1, 11, 2026], 'Ada’s anniversary is Monday', '1 year'],
    [['birthday', 1, 12, 1604], 'Ada’s birthday is January 12', undefined],
    [['Adoption day', 1, 7, 2006], 'Ada: Adoption day, Thursday', '21 years'],
    [[null, 3, 9], 'Ada: Date, March 9', undefined],
  ])('%j', (entry, title, years) => {
    const o = upcoming(people({ name: 'Ada', dates: [entry] }), from)[0];
    expect(o && [headline(o, 'en-US'), milestone(o)]).toEqual([title, years]);
  });

  it('counts days across a clock change and a year end', () => {
    const o = upcoming(people({ name: 'Ada', dates: [['birthday', 1, 4]] }), from)[0];
    expect(o?.days).toBe(364);
    expect(o && when(o, 'en-US')).toBe('January 4');
  });
});

describe('upcomingBirthday', () => {
  it.each<[string, Entry, { year: number; month: number; day: number }, number | undefined]>([
    ['today', ['birthday', 1, 5, 1990], from, 0],
    ['in 6 days', ['birthday', 1, 11], from, 6],
    ['in 7 days', ['birthday', 1, 12], from, undefined],
    ['anniversary today', ['anniversary', 1, 5], from, undefined],
    ['Feb 29 in a non-leap year', ['birthday', 2, 29, 1992], { year: 2027, month: 2, day: 25 }, 3],
  ])('%s', (_, entry, day, expectedDays) => {
    const [ada] = people({ name: 'Ada', dates: [entry] });
    if (!ada) throw new Error('missing contact');
    expect(upcomingBirthday(ada, day)?.days).toBe(expectedDays);
  });
});

describe('readAround', () => {
  const everyone = Array.from({ length: 1000 }, (_, i) => i);
  const reader = (bad: number[]) => (range?: Range) => {
    const rows = range ? everyone.slice(range.offset, range.offset + range.limit) : everyone;
    return rows.some((r) => bad.includes(r)) ? Promise.reject(new Error('bad date')) : Promise.resolve<unknown[]>(rows);
  };

  it('skips only the contacts that fail', async () => {
    const { rows, skipped } = await readAround(1000, reader([0, 417, 999]));
    expect(skipped).toBe(3);
    expect(rows).toEqual(everyone.filter((r) => ![0, 417, 999].includes(r)));
  });

  it('reads once when nothing is wrong', async () => {
    let calls = 0;
    await readAround(1000, (range) => (calls++, reader([])(range)));
    expect(calls).toBe(1);
  });
});
