import { describe, expect, it } from 'vitest';
import { alreadyWith, canBeFound, type ContactForm, describeDelete, emptyForm, type Entry, kindLabel, newEntry, photoInfo, planCreate, planEdit, problems, toForm, unreadableDates, wasSaved } from './form';
import type { ContactSummary } from './model';
import { describeHome, homeForNew, MIME, type RawContact, type StoredContact, type StoredRow, type Values } from './stored';

const row = (id: string, mime: string, values: Values, canWrite = true): StoredRow => ({ id, mime, canWrite, values });
const phone = (id: string, number: string, type = '2', canWrite = true) => row(id, MIME.phone, { data1: number, data2: type, data3: null }, canWrite);
const nameRow = (id: string, first: string, last: string, canWrite = true) => row(id, MIME.name, { data1: `${first} ${last}`, data2: first, data3: last, data4: null, data5: 'Jane', data6: null }, canWrite);
const raw = (id: string, rows: StoredRow[], over: Partial<RawContact> = {}): RawContact => ({ id, version: `v${id}`, accountType: 'com.google', accountName: 'x', canWrite: true, rows, ...over });
const whatsapp = (id: string, rows: StoredRow[]) => raw(id, rows, { accountType: 'com.whatsapp', canWrite: false });
const stored = (...raws: RawContact[]): StoredContact => ({ nameRawId: raws[0]?.id ?? null, raws });

const nora = stored(
  raw('1', [
    nameRow('10', 'Nora', 'Whitfield'),
    phone('11', '+1 414-555-0142'),
    phone('12', '4145550199', '3'),
    row('13', MIME.date, { data1: '1987-04-03', data2: '3', data3: null }),
    row('14', MIME.date, { data1: 'sometime in June', data2: '1', data3: null }),
    row('15', MIME.work, { data1: 'Bell & Co.', data4: 'Potter', data5: 'Glazing' }),
    row('16', MIME.address, { data1: '218 Alder St\nMilwaukee', data2: '1', data3: null, data4: '218 Alder St', data6: 'Bay View', data7: 'Milwaukee', data8: null, data9: null, data10: null }),
  ]),
);
const edited = (s: StoredContact, change: (f: ContactForm) => void) => {
  const form = structuredClone(toForm(s));
  change(form);
  return planEdit(s, form);
};
const set = (e: Entry | undefined, field: string, value: string) => {
  if (e) e.fields[field] = value;
};

describe('editing a contact', () => {
  it('writes nothing when nothing changed', () => {
    expect(edited(nora, () => undefined)).toEqual({ versions: {}, edits: [], leftWith: [] });
  });

  it('writes only the column that changed', () => {
    expect(edited(nora, (f) => set(f.phones[0], 'value', '414 555 0150'))).toEqual({
      versions: { 1: 'v1' },
      edits: [{ op: 'update', row: '11', values: { data1: '414 555 0150' } }],
      leftWith: [],
    });
    expect(edited(nora, (f) => set(f.addresses[0], 'city', 'Madison')).edits).toEqual([{ op: 'update', row: '16', values: { data7: 'Madison' } }]);
  });

  it('never touches a date it cannot read', () => {
    expect(unreadableDates(nora)).toBe(1);
    expect(toForm(nora).dates).toHaveLength(1);
    expect(edited(nora, (f) => { f.dates = []; }).edits).toEqual([{ op: 'delete', row: '13' }]);
  });

  it('deletes an entry that was removed or emptied', () => {
    expect(edited(nora, (f) => f.phones.pop()).edits).toEqual([{ op: 'delete', row: '12' }]);
    expect(edited(nora, (f) => set(f.phones[1], 'value', '  ')).edits).toEqual([{ op: 'delete', row: '12' }]);
  });

  it('changes a label, including one that was typed', () => {
    const relabel = (kind: Entry['kind']) => edited(nora, (f) => { const e = f.phones[0]; if (e) e.kind = kind; }).edits;
    expect(relabel({ type: '1' })).toEqual([{ op: 'update', row: '11', values: { data2: '1', data3: null } }]);
    expect(relabel({ type: '0', label: 'Studio ' })).toEqual([{ op: 'update', row: '11', values: { data2: '0', data3: 'Studio' } }]);
    expect(relabel({ type: '0', label: ' ' })).toEqual([{ op: 'update', row: '11', values: { data2: '7', data3: null } }]);
  });

  it('adds entries, and skips empty ones', () => {
    const plan = edited(nora, (f) => {
      f.emails.push({ ...newEntry('emails'), fields: { value: ' nora@whitfield.example ' } }, newEntry('emails'));
      f.dates.push({ ...newEntry('dates', '1'), fields: { month: '6', day: '9', year: '' } });
    });
    expect(plan.edits).toEqual([
      { op: 'insert', raw: '1', mime: MIME.email, values: { data1: 'nora@whitfield.example', data2: '1', data3: null } },
      { op: 'insert', raw: '1', mime: MIME.date, values: { data1: '--06-09', data2: '1', data3: null } },
    ]);
  });

  it('keeps a middle name it was not asked to change', () => {
    expect(edited(nora, (f) => { f.name.last = 'Bell'; }).edits).toEqual([{ op: 'update', row: '10', values: { data2: 'Nora', data3: 'Bell', data4: null, data5: 'Jane', data6: null } }]);
  });

  it('keeps the department when the company and title are cleared', () => {
    expect(edited(nora, (f) => { f.work = { company: '', title: '' }; }).edits).toEqual([{ op: 'update', row: '15', values: { data1: null, data4: null } }]);
  });
});

describe('a contact kept in several places', () => {
  const joined = stored(
    raw('1', [nameRow('10', 'Nora', 'Whitfield'), phone('11', '+1 414-555-0142')]),
    whatsapp('2', [nameRow('20', 'Nora', 'Whitfield', false), phone('21', '4145550142', '2', false), phone('22', '4145550177', '2', false)]),
    raw('3', [nameRow('30', 'Nora', 'Whitfield'), phone('31', '414.555.0142')], { accountType: null }),
  );

  it('shows a repeated number once and changes every copy it can', () => {
    expect(toForm(joined).phones.map((p) => [p.key, p.keptBy])).toEqual([['11', undefined], ['22', 'WhatsApp']]);
    const plan = edited(joined, (f) => set(f.phones[0], 'value', '4145550150'));
    expect(plan.edits).toEqual([{ op: 'update', row: '11', values: { data1: '4145550150' } }, { op: 'update', row: '31', values: { data1: '4145550150' } }]);
    expect(plan.versions).toEqual({ 1: 'v1', 3: 'v3' });
    expect(plan.leftWith).toEqual(['WhatsApp']);
  });

  it("never writes to another app's copy", () => {
    expect(edited(joined, (f) => { set(f.phones[1], 'value', '1'); f.phones = f.phones.slice(0, 1); }).edits).toEqual([]);
  });

  it('asks Android to show the new name rather than the one an app keeps', () => {
    const { edits } = edited(joined, (f) => { f.name.last = 'Bell'; });
    expect(edits.map((e) => (e.op === 'update' ? [e.row, e.values['data3'], e.values['is_super_primary']] : e))).toEqual([['10', 'Bell', '1'], ['30', 'Bell', undefined]]);
  });

  it("adds to your own copy even when an app's copy gives the name", () => {
    const s = { ...joined, nameRawId: '2' };
    const { edits } = edited(s, (f) => { f.note.note = 'Kitchen redo'; f.name.first = 'Eleanor'; });
    expect(edits.map((e) => (e.op === 'insert' ? e.raw : e.op === 'update' ? e.row : ''))).toEqual(['10', '30', '1']);
  });

  it("can't change a contact that only an app keeps", () => {
    const only = stored(whatsapp('2', [nameRow('20', 'Jun', 'Park', false), phone('21', '4145550143', '2', false)]));
    expect(edited(only, (f) => { f.name.last = 'Bell'; }).edits).toEqual([]);
  });
});

describe('adding a contact', () => {
  it('saves what was typed and nothing else', () => {
    const form: ContactForm = { ...emptyForm(), phones: [{ ...newEntry('phones'), fields: { value: '4145550143' } }, newEntry('phones')] };
    form.name.first = 'Jun';
    expect(planCreate(form)).toEqual([
      { op: 'insert', raw: '', mime: MIME.name, values: { data2: 'Jun', data3: null, data4: null, data5: null, data6: null } },
      { op: 'insert', raw: '', mime: MIME.phone, values: { data1: '4145550143', data2: '2', data3: null } },
    ]);
    expect(planCreate(emptyForm())).toEqual([]);
  });

  it('needs a name, number or email', () => {
    expect(canBeFound(emptyForm())).toBe(false);
    expect(canBeFound({ ...emptyForm(), note: { note: 'x' } })).toBe(false);
    expect(canBeFound({ ...emptyForm(), work: { company: 'Bell & Co.', title: '' } })).toBe(true);
  });

  it("goes where Android says, or else where most contacts are", () => {
    const google = { type: 'com.google', name: 'nora@whitfield.example', label: 'Google', contacts: 40 };
    const device = { type: null, name: null, label: null, contacts: 2 };
    expect(homeForNew({ default: device, all: [device, google] })).toBe(device);
    expect(homeForNew({ default: null, all: [device, google] })).toBe(google);
    expect(homeForNew({ default: null, all: [] })).toBeNull();
    expect(describeHome(google)).toBe('Google (nora@whitfield.example)');
    expect(describeHome(device)).toBe('this phone only');
    expect(describeHome({ type: 'vnd.sec.contact.phone', name: 'vnd.sec.contact.phone', contacts: 3 })).toBe('this phone only');
  });
});

describe('checking what was typed', () => {
  const dated = (month: string, day: string, year = ''): ContactForm => ({ ...emptyForm(), dates: [{ ...newEntry('dates'), fields: { month, day, year } }] });

  it('accepts real days only', () => {
    for (const f of [dated('2', '29'), dated('4', '3', '1987'), dated('2', '29', '1988')]) expect(problems(f).size).toBe(0);
    for (const f of [dated('2', '30'), dated('2', '29', '1987'), dated('', '3'), dated('4', ''), dated('4', '3', '87')]) expect(problems(f).size).toBe(1);
  });

  it('never blocks saving because of something already there', () => {
    const odd = stored(raw('1', [phone('11', 'ask Jun')]));
    const before = toForm(odd);
    expect(problems(before, before).size).toBe(0);
    expect(problems(before).size).toBe(1);
  });

  it('notices a number someone else already has', () => {
    const contacts: ContactSummary[] = [{ id: '7', displayName: 'Jun Park', fullName: 'Jun Park', givenName: 'Jun', company: undefined, thumbnail: undefined, isFavourite: false, phones: [{ id: '1', label: 'mobile', number: '+14145550143' }], emails: [], dates: [] }];
    const form: ContactForm = { ...emptyForm(), phones: [{ ...newEntry('phones'), fields: { value: '(414) 555-0143' } }] };
    expect(alreadyWith(form, emptyForm(), contacts)?.id).toBe('7');
    expect(alreadyWith(form, emptyForm(), contacts, '7')).toBeUndefined();
    expect(alreadyWith(form, form, contacts)).toBeUndefined();
  });

  it('names labels it does not offer', () => {
    expect(kindLabel('phones', { type: '17' })).toBe('Work mobile');
    expect(kindLabel('phones', { type: '0', label: 'Studio' })).toBe('Studio');
    expect(kindLabel('emails', { type: '' })).toBe('Other');
  });
});

describe('checking after saving', () => {
  it('compares what Android holds with what was asked for', () => {
    const { edits } = edited(nora, (f) => { set(f.phones[0], 'value', '4145550150'); f.phones.pop(); });
    const after = (number: string) => stored(raw('1', [phone('11', number)]));
    expect(wasSaved(edits, after('4145550150'))).toBe(true);
    expect(wasSaved(edits, after('4145550142'))).toBe(false);
    expect(wasSaved(edits, nora)).toBe(false);
  });
});

describe('deleting a contact', () => {
  it('says everywhere they go from, and which apps may still list them', () => {
    const both = stored(raw('1', [nameRow('10', 'Nora', 'Whitfield')], { accountName: 'nora@x.example' }), whatsapp('2', [nameRow('20', 'Nora', 'W', false)]), raw('3', [], { accountType: null, accountName: null }));
    expect(describeDelete(both)).toEqual({ name: 'Nora Whitfield', copies: 'Google (nora@x.example) and this phone', appsWithCopy: ['WhatsApp'] });
  });
});

describe('nicknames, related people, and websites', () => {
  const rich = stored(
    raw('1', [
      nameRow('10', 'Nora', 'Whitfield'),
      row('11', MIME.nickname, { data1: 'Nor', data2: '1', data3: null }),
      row('12', MIME.relation, { data1: 'Walt', data2: '14', data3: null }),
      row('13', MIME.website, { data1: 'https://nora.example', data2: '1', data3: null }),
    ]),
    whatsapp('2', [
      row('21', MIME.nickname, { data1: 'Nor', data2: '1', data3: null }, false),
      row('22', MIME.relation, { data1: 'Walt', data2: '14', data3: null }, false),
      row('23', MIME.website, { data1: 'https://only-wa.example', data2: '1', data3: null }, false),
    ]),
  );

  it('reads, deduplicates preferring writable copies, and marks app-only entries', () => {
    const form = toForm(rich);
    expect(form.nicknames.map((e) => [e.key, e.fields['value'], e.keptBy])).toEqual([['11', 'Nor', undefined]]);
    expect(form.relations.map((e) => [e.key, e.fields['value'], e.keptBy])).toEqual([['12', 'Walt', undefined]]);
    expect(form.websites.map((e) => [e.key, e.fields['value'], e.keptBy])).toEqual([['13', 'https://nora.example', undefined], ['23', 'https://only-wa.example', 'WhatsApp']]);
  });

  it('plans minimal updates, custom label fallbacks, inserts, deletes, and leftWith', () => {
    const plan = edited(rich, (f) => {
      set(f.nicknames[0], 'value', 'Nori');
      if (f.nicknames[0]) f.nicknames[0].kind = { type: '0', label: ' ' };
      if (f.relations[0]) f.relations[0].kind = { type: '0', label: ' ' };
      f.websites = f.websites.filter((w) => w.key !== '13');
      f.websites.push({ ...newEntry('websites'), kind: { type: '0', label: ' ' }, fields: { value: 'pots.example' } });
    });
    expect(plan.edits).toEqual([
      { op: 'update', row: '11', values: { data1: 'Nori', data2: '2', data3: null } },
      { op: 'update', row: '12', values: { data2: '12', data3: null } },
      { op: 'delete', row: '13' },
      { op: 'insert', raw: '1', mime: MIME.website, values: { data1: 'pots.example', data2: '7', data3: null } },
    ]);
    expect(plan.leftWith).toEqual(['WhatsApp']);
  });

  it('includes nicknames, relations, websites, and photo in planCreate', () => {
    const form: ContactForm = {
      ...emptyForm(),
      photo: { kind: 'set', uri: 'file:///cache/picked-photos/a.jpg' },
      nicknames: [{ ...newEntry('nicknames'), fields: { value: 'Junny' } }],
      relations: [{ ...newEntry('relations'), fields: { value: 'Nora' } }],
      websites: [{ ...newEntry('websites'), fields: { value: 'jun.example' } }],
    };
    form.name.first = 'Jun';
    expect(planCreate(form)).toEqual([
      { op: 'insert', raw: '', mime: MIME.name, values: { data2: 'Jun', data3: null, data4: null, data5: null, data6: null } },
      { op: 'insert', raw: '', mime: MIME.nickname, values: { data1: 'Junny', data2: '1', data3: null } },
      { op: 'insert', raw: '', mime: MIME.relation, values: { data1: 'Nora', data2: '14', data3: null } },
      { op: 'insert', raw: '', mime: MIME.website, values: { data1: 'jun.example', data2: '1', data3: null } },
      { op: 'set-photo', raw: '', uri: 'file:///cache/picked-photos/a.jpg' },
    ]);
  });

  it('validates websites when changed', () => {
    const web = (value: string): ContactForm => ({ ...emptyForm(), websites: [{ ...newEntry('websites'), fields: { value } }] });
    for (const url of ['example.com', 'https://nora.example/pots']) expect(problems(web(url)).size).toBe(0);
    for (const url of ['not a site', 'nodot', 'javascript:alert(1)']) expect(problems(web(url)).size).toBe(1);
  });
});

describe('contact photos', () => {
  const uri = 'file:///cache/picked-photos/new.jpg';

  it('reports photoInfo for missing, writable, and read-only photos', () => {
    expect(photoInfo(stored(raw('1', [nameRow('10', 'Nora', 'W')])))).toEqual({ hasPhoto: false, canRemove: false });
    expect(photoInfo(stored(raw('1', [row('11', MIME.photo, {})])))).toEqual({ hasPhoto: true, canRemove: true });
    expect(photoInfo(stored(raw('1', []), whatsapp('2', [row('21', MIME.photo, {}, false)])))).toEqual({ hasPhoto: true, canRemove: false, keptBy: 'WhatsApp' });
  });

  it('leaves photos untouched on keep, and inserts or updates with superPrimary when multi-raw', () => {
    const none = stored(raw('1', [nameRow('10', 'Nora', 'W')]));
    expect(planEdit(none, toForm(none, 'content://old'))).toEqual({ versions: {}, edits: [], leftWith: [] });

    const multiNoWritablePhoto = stored(raw('1', [nameRow('10', 'Nora', 'W')]), whatsapp('2', [row('21', MIME.photo, {}, false)]));
    expect(edited(multiNoWritablePhoto, (f) => { f.photo = { kind: 'set', uri }; }).edits).toEqual([
      { op: 'set-photo', raw: '1', uri, superPrimary: true },
    ]);

    const multiWithWritablePhoto = stored(raw('1', [row('11', MIME.photo, {})]), raw('3', [row('31', MIME.photo, {})], { accountType: null }));
    expect(edited(multiWithWritablePhoto, (f) => { f.photo = { kind: 'set', uri }; }).edits).toEqual([
      { op: 'set-photo', raw: '1', row: '11', uri, superPrimary: true },
      { op: 'set-photo', raw: '3', row: '31', uri },
    ]);
  });

  it('removes writable photos and records app copies in leftWith', () => {
    const both = stored(raw('1', [row('11', MIME.photo, {})]), whatsapp('2', [row('21', MIME.photo, {}, false)]));
    const plan = edited(both, (f) => { f.photo = { kind: 'remove' }; });
    expect(plan.edits).toEqual([{ op: 'delete', row: '11' }]);
    expect(plan.leftWith).toEqual(['WhatsApp']);
  });

  it('verifies set-photo and photo delete in wasSaved', () => {
    const withPhoto = stored(raw('1', [row('11', MIME.photo, {})]));
    const withoutPhoto = stored(raw('1', []));
    expect(wasSaved([{ op: 'set-photo', raw: '1', uri }], withPhoto)).toBe(true);
    expect(wasSaved([{ op: 'set-photo', raw: '', uri }], withPhoto)).toBe(true);
    expect(wasSaved([{ op: 'set-photo', raw: '1', uri }], withoutPhoto)).toBe(false);
    expect(wasSaved([{ op: 'delete', row: '11' }], withoutPhoto)).toBe(true);
    expect(wasSaved([{ op: 'delete', row: '11' }], withPhoto)).toBe(false);
  });
});
