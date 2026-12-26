import { DAY_MS, type Ring } from '@kinship/dunbar';
import { drawPlant, FLOWERS, flowerOf, nextFlower, place, type PlantVisual, WILDFLOWER } from '@kinship/garden';
import { describe, expect, it } from 'vitest';
import { parseDates, parseSummaries } from '../contacts/model';
import type { Person, Talk } from '../journal/journal';
import { describeRhythm } from '../journal/setup';
import { breakUntil, describeGround, monthsFrom } from './labels';
import { layOut, SCENE } from './layout';
import { daysTalked, describePlant, plantOf, type Season, type Stage, toPlantVisual } from './plant';

const NOW = new Date(2027, 0, 5, 12).getTime();
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ground = { id: uuid(1), name: 'Rugby', flower: 'poppy', breaks: [], createdAt: 0, updatedAt: 0 };
const talk = (daysAgo: number, kind = 'call'): Talk => ({ tid: `${daysAgo}`, type: 'interaction', kind, contactId: 'a', at: NOW - daysAgo * DAY_MS });
const talks = (n: number) => Array.from({ length: n }, (_, i) => talk(i));

function person(n: number, ring: Ring, over: Partial<Person> = {}, dateEntries: { label: string | null; month: number; day: number; year?: number }[] = []): Person {
  const dates = dateEntries.length > 0 ? parseDates([{ id: `c${n}`, dates: dateEntries.map(({ label, month, day, year }, i) => ({ id: String(i), label, date: { month, day, year } })) }]) : undefined;
  const contact = parseSummaries([{ id: `c${n}`, fullName: `Person ${n}`, phones: [], emails: [] }], dates).contacts[0];
  if (!contact) throw new Error('no contact');
  return { id: uuid(n), contact, ring, grounds: [], score: { score: 100, drifting: false, resting: false }, since: n, snoozed: false, evergreen: false, rhythmDays: undefined, lastTalkedAt: undefined, next: undefined, account: undefined, messageWith: undefined, talks: [], ...over };
}

describe('plantOf', () => {
  it('grows nothing outside the rings', () => expect(plantOf(person(1, 'dormant'), NOW)).toBeUndefined());

  it.each([[0, 1], [1, 2], [4, 2], [5, 3], [14, 3], [15, 4], [90, 4]])('after %i days of talking is at stage %i', (days, stage) => {
    expect(plantOf(person(1, 'support', { talks: talks(days) }), NOW)?.stage).toBe(stage);
  });

  it('counts days, not messages, and no likes', () => {
    expect(daysTalked({ talks: [talk(0), talk(0), talk(1, 'atproto_like'), talk(2)] })).toBe(2);
  });

  it.each<[string, boolean, boolean, Season]>([['talking', false, false, 'bloom'], ['quiet', true, false, 'green'], ['long quiet', true, true, 'rest']])('takes its season from the score: %s', (_, drifting, resting, season) => {
    expect(plantOf(person(1, 'support', { talks: talks(2), score: { score: 1, drifting, resting } }), NOW)?.season).toBe(season);
  });

  it('never rests before the first talk', () => {
    expect(plantOf(person(1, 'support', { score: { score: 0, drifting: true, resting: true } }), NOW)).toMatchObject({ stage: 1, season: 'green' });
  });

  it("takes the main label's flower and its break", () => {
    expect(plantOf(person(1, 'support'), NOW)).toMatchObject({ flower: WILDFLOWER, mulched: false });
    const onBreak = { ...ground, breaks: [{ from: NOW - 1, until: NOW + 1 }] };
    const plant = plantOf(person(1, 'support', { grounds: [onBreak, { ...ground, flower: 'tulip' }] }), NOW);
    expect(plant).toMatchObject({ flower: { id: 'poppy' }, mulched: true });
    expect(plant && describePlant(plant)).toBe('Just planted, on a break');
  });

  it('keeps evergreen plants blooming without mulch, and says so in words', () => {
    const onBreak = { ...ground, breaks: [{ from: NOW - 1, until: NOW + 1 }] };
    const sprout = plantOf(person(1, 'support', { evergreen: true, snoozed: true, grounds: [onBreak] }), NOW);
    expect(sprout).toMatchObject({ stage: 1, season: 'green', mulched: false, evergreen: true });
    expect(sprout && describePlant(sprout)).toBe('Just planted, never fades');

    const grown = plantOf(person(1, 'support', { evergreen: true, snoozed: true, grounds: [onBreak], talks: talks(2), score: { score: 0, drifting: true, resting: true } }), NOW);
    expect(grown).toMatchObject({ stage: 2, season: 'bloom', mulched: false, evergreen: true });
    expect(grown && describePlant(grown)).toBe('First flower, always in bloom');
  });

  it.each<[string, { label: string | null; month: number; day: number }, string | undefined]>([
    ['today', { label: 'birthday', month: 1, day: 5 }, 'today'],
    ['tomorrow', { label: 'birthday', month: 1, day: 6 }, 'tomorrow'],
    ['in five days', { label: 'birthday', month: 1, day: 10 }, 'Sunday'],
    ['a week away', { label: 'birthday', month: 1, day: 12 }, undefined],
    ['an anniversary today', { label: 'anniversary', month: 1, day: 5 }, undefined],
  ])('shows upcoming birthday on the plant: %s', (_, entry, expected) => {
    const plant = plantOf(person(1, 'support', {}, [entry]), NOW, 'en-US');
    expect(plant?.birthday).toBe(expected);
    expect(plant && toPlantVisual(plant).birthday).toBe(expected !== undefined);
    expect(plant && describePlant(plant)).toBe(expected ? `Just planted, birthday ${expected}` : 'Just planted');
  });
});

describe('flowers', () => {
  it('gives each new label one that is not used yet, for as long as there are any', () => {
    const used: string[] = [];
    for (const _ of FLOWERS) used.push(nextFlower(used));
    expect(new Set(used).size).toBe(FLOWERS.length);
    expect(nextFlower([...used, 'from-a-newer-version'])).toBe(FLOWERS[0]?.id);
  });
  it('grows an unknown one as a wildflower', () => expect(flowerOf('from-a-newer-version')).toBe(WILDFLOWER));
});

describe('drawPlant', () => {
  const colors = { stem: '#1', leaf: '#2', leafUnder: '#3', restStem: '#4', restLeaf: '#5', restLeafUnder: '#6', restBud: '#7', mulch: '#8', mulchDark: '#9', birthday: '#A', birthdayLight: '#B' };
  const stages: Stage[] = [1, 2, 3, 4];
  const seasons: Season[] = ['bloom', 'green', 'rest'];
  const every: PlantVisual[] = [...FLOWERS, WILDFLOWER].flatMap((flower) =>
    stages.flatMap((stage) => seasons.flatMap((season) => [{ flower, stage, season, mulched: true, birthday: false }, { flower, stage, season, mulched: true, birthday: true }])),
  );

  it('moves every point of a path', () => expect(place([2, 0, 0, 2, 10, -5], 'M0 0L-1.5 3Z')).toBe('M10 -5L7 1Z'));

  it('draws every plant as a few well-formed paths, whatever its state', () => {
    for (const plant of every) {
      const layers = drawPlant(plant, colors, { x: 50, y: 200, scale: 0.17 });
      expect(layers.length).toBeLessThan(25);
      for (const l of layers) expect(l.d).toMatch(/^(M-?[\d.]+ -?[\d.]+|L-?[\d.]+ -?[\d.]+|C(-?[\d.]+ ?){6}|Z)+$/);
    }
  });
});

describe('layOut', () => {
  const many = (ring: Ring, n: number, from: number) => Array.from({ length: n }, (_, i) => person(from + i, ring));

  it('fits every ring at its fullest inside the scene, the closest in front', () => {
    const spots = layOut([...many('support', 5, 0), ...many('sympathy', 15, 100), ...many('affinity', 50, 200), ...many('dormant', 9, 300)]);
    expect(spots).toHaveLength(70);
    for (const s of spots) expect(s.x > 0 && s.x < SCENE.width && s.y > 0 && s.y < SCENE.height).toBe(true);
    expect(spots.filter((s) => s.front).map((s) => s.person.ring)).toEqual(Array(5).fill('support'));
    const ys = (ring: Ring) => spots.filter((s) => s.person.ring === ring).map((s) => s.y);
    expect(Math.max(...ys('affinity'))).toBeLessThan(Math.min(...ys('sympathy')));
    expect(Math.max(...ys('sympathy'))).toBeLessThan(Math.min(...ys('support')));
  });

  it.each<[string, [Ring, number][], number[]]>([
    ['two friends', [['affinity', 2]], [2]],
    ['too many friends for the front', [['affinity', 9]], [0]],
    ['a few in each outer circle', [['sympathy', 3], ['affinity', 4]], [3]],
    ['one closest and some friends', [['support', 1], ['affinity', 4]], [1]],
  ])('moves circles up into empty beds, still in order of closeness: %s', (_, groups, [named]) => {
    const spots = layOut(groups.flatMap(([ring, n], i) => many(ring, n, i * 100)));
    expect(spots).toHaveLength(groups.reduce((sum, [, n]) => sum + n, 0));
    expect(spots.filter((s) => s.front)).toHaveLength(named ?? 0);
    const order = groups.map(([ring]) => Math.min(...spots.filter((s) => s.person.ring === ring).map((s) => s.scale)));
    expect(order).toEqual([...order].sort((a, b) => b - a));
    expect(new Set(order).size).toBe(order.length);
  });

  it('never hides anyone right behind someone else in their circle', () => {
    for (let n = 1; n <= 50; n++) {
      const spots = layOut(many('affinity', n, 0));
      for (const s of spots) {
        expect(s.x > 0 && s.x < SCENE.width).toBe(true);
        const inLine = spots.filter((o) => Math.abs(o.x - s.x) < 1).map((o) => o.y).sort((a, b) => a - b);
        inLine.slice(1).forEach((y, i) => expect(y - (inLine[i] ?? 0)).toBeGreaterThanOrEqual(40));
      }
    }
  });

  it('keeps the order people were planted in, whatever order they come in', () => {
    const people = many('support', 4, 0);
    const order = (list: Person[]) => layOut(list).map((s) => s.person.id);
    expect(order([...people].reverse())).toEqual(order(people));
  });
});

describe('labels', () => {
  it('describes one in words', () => {
    const until = new Date(2027, 2, 5).getTime();
    expect(describeGround({ ...ground, rhythmDays: 7, breaks: [{ from: NOW, until }] }, 1, NOW, 'en-US')).toBe('1 person · Weekly · On a break until March 5');
    expect(breakUntil({ ...ground, breaks: [{ from: 0, until: NOW }] }, NOW)).toBeUndefined();
  });
  it('ends a break within the month', () => {
    expect(new Date(monthsFrom(new Date(2027, 0, 31, 9).getTime(), 1))).toEqual(new Date(2027, 1, 28));
  });
  it.each<[number, string]>([
    [7, 'Weekly'],
    [182, 'Twice a year'],
    [1, 'Daily'],
    [45, 'Every 45 days'],
  ])('describes %i days as %s', (days, expected) => {
    expect(describeRhythm(days)).toBe(expected);
  });
});
