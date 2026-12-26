import { describe, expect, it } from 'vitest';
import { likelyClosest } from './closest';
import type { ContactSummary } from './model';

const contact = (id: string, displayName: string, over: Partial<ContactSummary> = {}): ContactSummary => ({
  id, displayName, fullName: displayName, givenName: undefined, company: undefined, thumbnail: undefined, isFavourite: false,
  phones: [{ id: 'p', label: undefined, number: '4145550142' }], emails: [], dates: [], ...over,
});
const birthday = { dates: [{ id: 'd', label: 'birthday', date: { year: undefined, month: 3, day: 1 } }] };

describe('likelyClosest', () => {
  it('puts starred people first, then dates, then photos', () => {
    const all = [contact('1', 'Plumber'), contact('2', 'Photo', { thumbnail: 'file:///x' }), contact('3', 'Dated', birthday), contact('4', 'Starred', { isFavourite: true })];
    expect(likelyClosest(all, 9).map((c) => c.id)).toEqual(['4', '3', '2']);
    expect(likelyClosest(all, 1).map((c) => c.id)).toEqual(['4']);
  });

  it('offers someone saved twice once, and nobody without a number', () => {
    const all = [contact('1', 'Zoë', birthday), contact('2', 'zoe', { isFavourite: true }), contact('3', 'No number', { isFavourite: true, phones: [] })];
    expect(likelyClosest(all, 9).map((c) => c.id)).toEqual(['2']);
  });
});
