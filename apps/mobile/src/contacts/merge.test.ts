import { describe, expect, it } from 'vitest';
import { everyNoteAndJob, findDuplicates, MAX_MERGE_COPIES, mergeBehind, nameChoices, pairsOf, preview, tooManyCopies, toPart } from './merge';
import { type ContactDetail, parseDetail, parseSummaries } from './model';
import { MIME, type StoredContact, type StoredRow, type Values } from './stored';

interface Saved { id: string; fullName?: string; company?: string; phones?: { id: string; number: string }[]; emails?: { id: string; address: string }[] }
const who = (id: string, fullName: string | undefined, numbers: string[] = [], email?: string): Saved => ({
  id, ...(fullName ? { fullName } : {}), phones: numbers.map((number) => ({ id: number, number })), ...(email ? { emails: [{ id: 'e', address: email }] } : {}),
});
const find = (rows: Saved[], notSame: string[] = []) =>
  findDuplicates(parseSummaries(rows).contacts, new Set(notSame)).map((g) => ({ ids: g.contacts.map((c) => c.id).sort(), sure: g.sameName, because: g.because }));

describe('findDuplicates', () => {
  it.each<[string, Saved[], ReturnType<typeof find>]>([
    ['one number written three ways', [who('1', 'Sarah Bell', ['+1 414-555-0142']), who('2', 'Sarah', ['(414) 555-0142']), who('3', 'Sarah B.', ['4145550142'])], [{ ids: ['1', '2', '3'], sure: true, because: 'Same phone number' }]],
    ['a number saved without a name', [who('1', 'Sarah Bell', ['4145550142']), who('2', undefined, ['4145550142'])], [{ ids: ['1', '2'], sure: true, because: 'Same phone number' }]],
    ['one email, in any case', [who('1', 'José Diaz', [], 'Jose@x.example'), who('2', 'jose diaz', [], 'jose@x.example')], [{ ids: ['1', '2'], sure: true, because: 'Same email address' }]],
    ['a full name alone', [who('1', 'Nora Whitfield', ['4145550142']), who('2', 'Nora Whitfield', ['4145550199'])], [{ ids: ['1', '2'], sure: true, because: 'Same name' }]],
    ['a home number, but not ticked', [who('1', 'Walt Bell', ['4145550142']), who('2', 'Nora Bell', ['4145550142'])], [{ ids: ['1', '2'], sure: false, because: 'Same phone number' }]],
    ['a nickname, but not ticked', [who('1', 'Sis', ['4145550142']), who('2', 'Sarah Bell', ['4145550142'])], [{ ids: ['1', '2'], sure: false, because: 'Same phone number' }]],
    ['a company and its owner, but not ticked', [who('1', 'Walt Bell', ['4145550142']), { ...who('2', undefined, ['4145550142']), company: 'Bell Glass' }], [{ ids: ['1', '2'], sure: false, because: 'Same phone number' }]],
    ['no one by first name alone', [who('1', 'Nora', ['4145550142']), who('2', 'Nora', ['4145550199'])], []],
    ['no one in two countries', [who('1', 'Nora W', ['+14145550142']), who('2', 'Nora V', ['+444145550142'])], []],
    ['no one on a switchboard', Array.from({ length: 6 }, (_, i) => who(String(i), `Person ${i}`, ['4145550100'])), []],
  ])('finds %s', (_, rows, expected) => expect(find(rows)).toEqual(expected));

  it('keeps a relative on the same number out of a sure group', () => {
    expect(find([who('1', 'Sarah Bell', ['4145550142']), who('2', 'Sarah Bell', ['4145550142']), who('3', 'Walt Bell', ['4145550142'])])).toEqual([
      { ids: ['1', '2'], sure: true, because: 'Same phone number' },
      { ids: ['1', '2', '3'], sure: false, because: 'Same phone number' },
    ]);
  });

  it('remembers who is different', () => {
    const rows = [who('1', 'Walt Bell', ['4145550142']), who('2', 'Nora Bell', ['4145550142'])];
    expect(find(rows, pairsOf(['2', '1']))).toEqual([]);
  });
});

const row = (id: string, mime: string, values: Values, canWrite = true): StoredRow => ({ id, mime, canWrite, values });
const nameOf = (id: string, name: string, canWrite = true) => row(id, MIME.name, { data1: name }, canWrite);
const raw = (id: string, rows: StoredRow[], canWrite = true): StoredContact['raws'][number] => ({ id, version: '1', accountType: canWrite ? 'com.google' : 'com.whatsapp', canWrite, rows });

describe('merging', () => {
  const sarah: StoredContact = { nameRawId: '2', raws: [raw('1', [nameOf('10', 'Sarah Bell'), row('11', MIME.note, { data1: 'Allergic to nuts' })]), raw('2', [nameOf('20', 'Sarah', false)], false)] };
  const sis: StoredContact = { nameRawId: '3', raws: [raw('3', [nameOf('30', 'Sis'), row('31', MIME.note, { data1: 'Likes tea' }), row('32', MIME.work, { data1: 'Bell & Co.', data4: 'Potter', data5: null })])] };

  it('keeps every copy of a contact together, and offers only names it may set', () => {
    expect(toPart(sarah)).toEqual({ raws: ['1', '2'], nameRow: '10' });
    expect(nameChoices([{ stored: sis }, { stored: sarah }])).toEqual([{ nameRow: '10', name: 'Sarah Bell' }, { nameRow: '30', name: 'Sis' }]);
  });

  it('shows everything from each, once', () => {
    const detail = (id: string, more: object) => parseDetail(id, { id, ...more });
    const found = [
      detail('1', { fullName: 'Sarah Bell', note: 'Allergic to nuts', phones: [{ id: 'a', number: '+14145550142' }] }),
      detail('2', { fullName: 'Sis', note: 'Likes tea', isFavourite: true, phones: [{ id: 'b', number: '4145550142' }, { id: 'c', number: '4145550199' }], emails: [{ id: 'e', address: 's@x.example' }] }),
    ].filter((c): c is ContactDetail => c !== null);
    expect(preview(found, 'Sarah Bell')).toMatchObject({
      displayName: 'Sarah Bell', isFavourite: true, notes: ['Allergic to nuts', 'Likes tea'], phones: [{ number: '+14145550142' }, { number: '4145550199' }], emails: [{ address: 's@x.example' }],
    });
  });

  it('keeps every note and job after a merge', () => {
    expect(everyNoteAndJob({ nameRawId: '1', raws: [...sarah.raws, ...sis.raws] })).toEqual({ notes: ['Allergic to nuts', 'Likes tea'], works: ['Potter, Bell & Co.'] });
  });

  it('takes back the newest merge first, and only one that is still in place', () => {
    const [a, b, c] = ['1', '2', '3'].map((id) => ({ raws: [id], nameRow: null }));
    if (!a || !b || !c) throw new Error('unreachable');
    const merges = [{ id: 'first', parts: [a, b] }, { id: 'second', parts: [{ raws: ['1', '2'], nameRow: null }, c] }];
    const contact = (...ids: string[]): StoredContact => ({ nameRawId: null, raws: ids.map((id) => raw(id, [])) });
    expect(mergeBehind(merges, contact('1', '2', '3'))?.id).toBe('second');
    expect(mergeBehind(merges, contact('1', '2'))?.id).toBe('first');
    expect(mergeBehind(merges, contact('1'))).toBeUndefined();
  });

  it('enforces the 30-copy merge limit', () => {
    const withCopies = (n: number) => ({ stored: { nameRawId: null, raws: Array.from({ length: n }, (_, i) => raw(String(i), [])) } });
    expect(MAX_MERGE_COPIES).toBe(30);
    expect(tooManyCopies([withCopies(15), withCopies(15)])).toBe(false);
    expect(tooManyCopies([withCopies(15), withCopies(16)])).toBe(true);
  });
});
