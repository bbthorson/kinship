import { describe, expect, it } from 'vitest';
import { samePhone } from './duplicates';
import { formatAddress, formatDate, formatLabel, initials, mailUrl, mainNumber, mapUrl, telUrl, webUrl } from './format';
import { parseDetail, parseSummaries } from './model';
import { indexContacts, search } from './search';
import { toRows, toSections } from './sections';

const row = (id: string, fullName: string | null, over: Record<string, unknown> = {}) => ({ id, fullName, company: null, thumbnail: null, isFavourite: null, phones: [], emails: [], ...over });
const phones = (number: string) => ({ phones: [{ id: 'p', label: 'mobile', number }] });

describe('parseSummaries', () => {
  it('names a contact by the best thing it has', () => {
    const { contacts } = parseSummaries([
      row('1', ' Ada '), row('2', '', { company: 'Acme' }), row('3', null, phones('123')),
      row('4', null, { phones: null, emails: [{ id: 'e', label: null, address: 'a@b.c' }] }), row('5', null),
    ]);
    expect(contacts.map((c) => c.displayName)).toEqual(['Ada', 'Acme', '123', 'a@b.c', 'No name']);
  });

  it('counts unreadable rows and keeps the rest', () => {
    const r = parseSummaries([row('1', 'Ada'), { fullName: 'no id' }, null]);
    expect(r.contacts).toHaveLength(1);
    expect(r.unreadable).toBe(2);
  });
});

describe('parseDetail', () => {
  it('drops an unreadable date but keeps the contact', () => {
    const d = parseDetail('1', { ...row('1', 'Ada'), dates: [{ id: 'a', label: 'birthday', date: { month: 0, day: 5 } }, { id: 'b', label: 'birthday', date: { month: 12, day: 10 } }] });
    expect(d?.dates.map((x) => x.date?.month)).toEqual([undefined, 12]);
  });

  it('lists a detail repeated by several accounts once', () => {
    const phone = (id: string, number: string) => ({ id, label: 'mobile', number });
    const date = { label: 'birthday', date: { month: 3, day: 1 } };
    const d = parseDetail('1', {
      ...row('1', 'Ada'),
      phones: [phone('a', '+1 555-010-0199'), phone('b', '+15550100199'), phone('c', '(555) 010-0199'), phone('d', '+1 555-010-0142')],
      emails: [{ id: 'a', label: 'home', address: 'Ada@x.example' }, { id: 'b', label: 'work', address: 'ada@x.example' }],
      dates: [{ id: 'a', ...date }, { id: 'b', ...date }],
    });
    expect(d?.phones.map((p) => p.id)).toEqual(['a', 'd']);
    expect(d?.emails).toHaveLength(1);
    expect(d?.dates).toHaveLength(1);
  });

  it('keeps numbers that only look alike', () => {
    expect(samePhone('+1 5550100199', '+44 5550100199')).toBe(false);
    expect(samePhone('5550100199,,12', '5550100199,,13')).toBe(false);
    expect(samePhone('0199', '+15550100199')).toBe(false);
  });

  it('returns null when there is nothing to read', () => expect(parseDetail('1', null)).toBeNull());
});

describe('search', () => {
  const index = indexContacts(parseSummaries([
    row('1', 'José García', phones('+44 7700 900123')),
    row('2', 'Mary-Ann Jones', { company: 'Garden Co' }),
    row('3', 'Bob Smith', { emails: [{ id: 'e', label: 'work', address: 'bob@garage.example' }] }),
  ]).contacts);
  const ids = (q: string) => search(index, q).map((c) => c.id);

  it.each([
    ['jose', ['1']], ['GARC jos', ['1']], ['ann', ['2']], ['mary-ann j', ['2']], ['garden', ['2']],
    ['arcia', []], // the middle of a word is noise in a name
    ['garage', ['3']], ['900 123', ['1']], ['07700 900', ['1']], ['+44 77', ['1']], ['-', []], ['zzz', []],
  ])('%s', (q, expected) => expect(ids(q)).toEqual(expected));

  it('returns everyone, sorted, for a blank query', () => expect(ids('  ')).toEqual(['3', '1', '2']));

  it('puts names that start with the query first', () => {
    const i = indexContacts(parseSummaries([row('1', 'Aaron Sam'), row('2', 'Sam Zed')]).contacts);
    expect(search(i, 'sam').map((c) => c.id)).toEqual(['2', '1']);
  });
});

describe('toSections', () => {
  it('groups accents together with symbols last', () => {
    const { contacts } = parseSummaries([row('1', '3D Print'), row('2', 'Élodie'), row('3', 'Eve', { isFavourite: true }), row('4', 'emma'), row('5', 'Ян')]);
    expect(toSections(indexContacts(contacts)).map((s) => [s.title, s.data.map((c) => c.id)])).toEqual([
      ['E', ['2', '4', '3']], ['Я', ['5']], ['#', ['1']],
    ]);
  });
});

describe('toRows', () => {
  it('records where each letter starts', () => {
    const { contacts } = parseSummaries([row('1', 'Al'), row('2', 'Ann'), row('3', 'Bo')]);
    const { rows, starts } = toRows(toSections(indexContacts(contacts)));
    expect(starts).toEqual([{ title: 'A', row: 0 }, { title: 'B', row: 3 }]);
    expect(rows).toHaveLength(5);
  });
});

describe('format', () => {
  it('prefers a mobile number for the main buttons', () => {
    expect(mainNumber([{ label: 'work', number: '1' }, { label: 'workmobile', number: '2' }])).toBe('2');
    expect(mainNumber([{ label: 'mobile' }, { label: 'work', number: '1' }])).toBe('1');
    expect(mainNumber([])).toBeUndefined();
  });

  it('builds links that survive odd input', () => {
    expect(telUrl('+44 (0) 7700-900')).toBe('tel:+447700900');
    expect(telUrl('*#06#')).toBe('tel:*%2306%23');
    expect(mailUrl('a+b@c.d?bcc=x@y.z')).toBe('mailto:a%2Bb@c.d%3Fbcc%3Dx@y.z');
    expect(mapUrl('1 A St\nParis')).toBe('geo:0,0?q=1%20A%20St%2C%20Paris');
  });

  it('opens only web links', () => {
    expect(webUrl('example.com/x')).toBe('https://example.com/x');
    expect(webUrl('HTTP://a.b')).toBe('HTTP://a.b');
    expect(webUrl('intent:#Intent;end')).toBeNull();
    expect(webUrl('javascript:alert(1)')).toBeNull();
  });

  it('formats for people', () => {
    expect(formatDate({ year: undefined, month: 2, day: 29 }, 'en-US')).toBe('February 29');
    expect(formatDate({ year: 1815, month: 12, day: 10 }, 'en-US')).toBe('December 10, 1815');
    expect(formatDate({ year: 1815, month: 12, day: 10 }, 'en-GB')).toBe('10 December 1815');
    expect(formatLabel('faxWork', 'Phone')).toBe('Work fax');
    expect(formatLabel(undefined, 'Phone')).toBe('Phone');
    expect(['default', 'otherName', 'maidenName', 'shortName', 'domesticpartner', 'referredby', 'ftp'].map((l) => formatLabel(l, 'Other'))).toEqual([
      'Nickname', 'Other name', 'Maiden name', 'Short name', 'Domestic partner', 'Referred by', 'FTP',
    ]);
    expect(formatAddress({ id: 'a', label: undefined, street: '1 A St', city: 'Paris', region: undefined, postcode: '75001', country: undefined })).toBe('1 A St\nParis 75001');
    expect([initials('Ada King Lovelace'), initials('Cher'), initials('+44 77')]).toEqual(['AL', 'C', '#']);
  });
});
