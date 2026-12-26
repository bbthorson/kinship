import { emailKey, samePhone } from './duplicates';
import { webUrl } from './format';
import type { ContactSummary } from './model';
import { describeCopy, type Edit, keeperName, MIME, type RawContact, type StoredContact, type StoredRow, type Values } from './stored';

/**
 * What the add and edit screens hold, and what saving it does. The rule
 * throughout: an entry that wasn't changed is never written, and an entry that
 * can't be read is never touched.
 */
export interface Kind {
  /** Android's own number for a label: 2 is Mobile. '0' means a label someone typed. */
  type: string;
  label?: string | undefined;
}

export interface Entry {
  /** The id of the entry it came from, or one starting with "new". */
  key: string;
  kind: Kind;
  fields: Record<string, string>;
  /** Set when only another app's copy has this, so it can't be changed here. */
  keptBy?: string | undefined;
}

export type PhotoState =
  | { kind: 'keep'; uri?: string | undefined }
  | { kind: 'set'; uri: string }
  | { kind: 'remove' };

export const NAME_FIELDS = ['prefix', 'first', 'middle', 'last', 'suffix'] as const;
export type NameField = (typeof NAME_FIELDS)[number];

export interface ContactForm {
  photo: PhotoState;
  name: Record<NameField, string>;
  work: Record<'company' | 'title', string>;
  note: Record<'note', string>;
  phones: Entry[];
  emails: Entry[];
  addresses: Entry[];
  dates: Entry[];
  nicknames: Entry[];
  relations: Entry[];
  websites: Entry[];
}
export const LISTS = ['phones', 'emails', 'addresses', 'dates', 'nicknames', 'relations', 'websites'] as const;
export type ListName = (typeof LISTS)[number];

interface ListSpec {
  mime: string;
  fields: readonly string[];
  /** Null when the entry can't be shown for editing. It's then left as it is. */
  read: (v: Values) => Record<string, string> | null;
  write: (f: Record<string, string>) => Values;
  same: (a: Record<string, string>, b: Record<string, string>) => boolean;
  /** The labels offered, then the names of others a contact may already have. */
  kinds: readonly (readonly [type: string, label: string])[];
  otherKinds: Record<string, string>;
  /** Android's number for "Other", used when a typed label is left empty. */
  other: string;
}

/** A field's text, or empty when it isn't filled in. */
export const at = (f: Record<string, string>, k: string): string => f[k] ?? '';
const byColumn = (columns: Record<string, string>) => ({
  fields: Object.keys(columns),
  read: (v: Values) => Object.fromEntries(Object.entries(columns).map(([field, column]) => [field, v[column]?.trim() ?? ''])),
  write: (f: Record<string, string>): Values => Object.fromEntries(Object.entries(columns).map(([field, column]) => [column, at(f, field).trim() || null])),
});
const everyField = (a: Record<string, string>, b: Record<string, string>): boolean => Object.keys(a).every((k) => at(a, k).trim() === at(b, k).trim());

const SPECS: Record<ListName, ListSpec> = {
  phones: {
    mime: MIME.phone,
    ...byColumn({ value: 'data1' }),
    same: (a, b) => samePhone(at(a, 'value'), at(b, 'value')),
    kinds: [['2', 'Mobile'], ['1', 'Home'], ['3', 'Work'], ['12', 'Main'], ['7', 'Other']],
    otherKinds: { 4: 'Work fax', 5: 'Home fax', 6: 'Pager', 8: 'Callback', 9: 'Car', 10: 'Company main', 11: 'ISDN', 13: 'Other fax', 14: 'Radio', 15: 'Telex', 16: 'TTY/TDD', 17: 'Work mobile', 18: 'Work pager', 19: 'Assistant', 20: 'MMS' },
    other: '7',
  },
  emails: {
    mime: MIME.email,
    ...byColumn({ value: 'data1' }),
    same: (a, b) => emailKey(at(a, 'value')) === emailKey(at(b, 'value')),
    kinds: [['1', 'Home'], ['2', 'Work'], ['3', 'Other']],
    otherKinds: { 4: 'Mobile' },
    other: '3',
  },
  addresses: {
    mime: MIME.address,
    ...byColumn({ street: 'data4', city: 'data7', region: 'data8', postcode: 'data9', country: 'data10' }),
    same: everyField,
    kinds: [['1', 'Home'], ['2', 'Work'], ['3', 'Other']],
    otherKinds: {},
    other: '3',
  },
  dates: {
    mime: MIME.date,
    fields: ['month', 'day', 'year'],
    read: (v) => {
      const m = /^(?:(\d{4})|-)-(\d{2})-(\d{2})$/.exec(v['data1']?.trim() ?? '');
      return m && { month: String(Number(m[2])), day: String(Number(m[3])), year: m[1] ?? '' };
    },
    write: (f) => ({ data1: `${at(f, 'year').trim() || '-'}-${at(f, 'month').padStart(2, '0')}-${at(f, 'day').trim().padStart(2, '0')}` }),
    same: everyField,
    kinds: [['3', 'Birthday'], ['1', 'Anniversary'], ['2', 'Other']],
    otherKinds: {},
    other: '2',
  },
  nicknames: {
    mime: MIME.nickname,
    ...byColumn({ value: 'data1' }),
    same: everyField,
    kinds: [['1', 'Nickname'], ['3', 'Maiden name'], ['4', 'Short name'], ['5', 'Initials'], ['2', 'Other name']],
    otherKinds: {},
    other: '2',
  },
  relations: {
    mime: MIME.relation,
    ...byColumn({ value: 'data1' }),
    same: everyField,
    kinds: [['14', 'Spouse'], ['10', 'Partner'], ['3', 'Child'], ['9', 'Parent'], ['8', 'Mother'], ['5', 'Father'], ['13', 'Sister'], ['2', 'Brother'], ['6', 'Friend'], ['12', 'Relative']],
    otherKinds: { 1: 'Assistant', 4: 'Domestic partner', 7: 'Manager', 11: 'Referred by' },
    other: '12',
  },
  websites: {
    mime: MIME.website,
    ...byColumn({ value: 'data1' }),
    same: everyField,
    kinds: [['1', 'Homepage'], ['4', 'Home'], ['5', 'Work'], ['2', 'Blog'], ['3', 'Profile'], ['7', 'Other']],
    otherKinds: { 6: 'FTP' },
    other: '7',
  },
};

export const kindsOf = (list: ListName) => SPECS[list].kinds;
export function kindLabel(list: ListName, kind: Kind): string {
  const { kinds, otherKinds } = SPECS[list];
  if (kind.type === '0') return kind.label?.trim() || 'Custom';
  return kinds.find(([type]) => type === kind.type)?.[1] ?? otherKinds[kind.type] ?? 'Other';
}

let made = 0;
export function newEntry(list: ListName, kind?: string): Entry {
  const { fields, kinds } = SPECS[list];
  return { key: `new${++made}`, kind: { type: kind ?? kinds[0]?.[0] ?? '0' }, fields: Object.fromEntries(fields.map((f) => [f, ''])) };
}

const blank = (e: Entry): boolean => Object.values(e.fields).every((v) => v.trim() === '');
const readKind = (v: Values): Kind => ({ type: v['data2'] ?? '', label: v['data3']?.trim() || undefined });
const writeKind = (k: Kind, spec: ListSpec): Values => {
  const label = k.type === '0' ? k.label?.trim() : undefined;
  return label ? { data2: '0', data3: label } : { data2: k.type === '0' ? spec.other : k.type || spec.other, data3: null };
};
const sameKind = (a: Kind, b: Kind): boolean => a.type === b.type && (a.type !== '0' || (a.label?.trim() ?? '') === (b.label?.trim() ?? ''));

interface Found {
  raw: RawContact;
  row: StoredRow;
  fields: Record<string, string>;
}
const rowsOf = (stored: StoredContact, mime: string): { raw: RawContact; row: StoredRow }[] =>
  stored.raws.flatMap((raw) => raw.rows.filter((row) => row.mime === mime).map((row) => ({ raw, row })));

/** The same detail in several copies shows once, as on the contact's page. */
function groups(stored: StoredContact, spec: ListSpec): Found[][] {
  const out: Found[][] = [];
  for (const { raw, row } of rowsOf(stored, spec.mime)) {
    const fields = spec.read(row.values);
    if (!fields || Object.values(fields).every((v) => v === '')) continue;
    const group = out.find((g) => g[0] && spec.same(g[0].fields, fields));
    if (group) group.push({ raw, row, fields });
    else out.push([{ raw, row, fields }]);
  }
  // What's shown is a copy that can be changed, when there is one.
  return out.map((g) => [...g.filter((f) => f.row.canWrite), ...g.filter((f) => !f.row.canWrite)]);
}

function toEntry(group: Found[]): Entry[] {
  const [first] = group;
  if (!first) return [];
  return [{ key: first.row.id, kind: readKind(first.row.values), fields: first.fields, ...(first.row.canWrite ? {} : { keptBy: keeperName(first.raw.accountType) }) }];
}

/** The copy that gets new entries: the one Android takes the name from, if it can be changed. */
export function homeCopy(stored: StoredContact): RawContact | undefined {
  return stored.raws.find((r) => r.canWrite && r.id === stored.nameRawId) ?? stored.raws.find((r) => r.canWrite);
}

const NAME = byColumn({ prefix: 'data4', first: 'data2', middle: 'data5', last: 'data3', suffix: 'data6' });
const WORK = byColumn({ company: 'data1', title: 'data4' });
const NOTE = byColumn({ note: 'data1' });

function shownRow(stored: StoredContact, mime: string, preferred: string | null | undefined): StoredRow | undefined {
  const rows = rowsOf(stored, mime);
  return (rows.find((r) => r.raw.id === preferred) ?? rows.find((r) => r.row.canWrite) ?? rows[0])?.row;
}
const shownName = (s: StoredContact) => shownRow(s, MIME.name, s.nameRawId);
const shownSingle = (s: StoredContact, mime: string) => shownRow(s, mime, homeCopy(s)?.id);

export function photoInfo(stored: StoredContact): { hasPhoto: boolean; canRemove: boolean; keptBy?: string | undefined } {
  const rows = rowsOf(stored, MIME.photo);
  const canRemove = rows.some((r) => r.row.canWrite);
  const keptBy = !canRemove && rows[0] ? keeperName(rows[0].raw.accountType) : undefined;
  return { hasPhoto: rows.length > 0, canRemove, ...(keptBy ? { keptBy } : {}) };
}

export function emptyForm(): ContactForm {
  return {
    photo: { kind: 'keep' },
    name: { prefix: '', first: '', middle: '', last: '', suffix: '' },
    work: { company: '', title: '' },
    note: { note: '' },
    phones: [], emails: [], addresses: [], dates: [],
    nicknames: [], relations: [], websites: [],
  };
}

export function toForm(stored: StoredContact, photoUri?: string): ContactForm {
  const read = (row: StoredRow | undefined, spec: { read: (v: Values) => Record<string, string> }) => spec.read(row?.values ?? {});
  const list = (name: ListName) => groups(stored, SPECS[name]).flatMap(toEntry);
  const form = emptyForm();
  return {
    photo: { kind: 'keep', uri: photoUri },
    name: { ...form.name, ...read(shownName(stored), NAME) },
    work: { ...form.work, ...read(shownSingle(stored, MIME.work), WORK) },
    note: { ...form.note, ...read(shownSingle(stored, MIME.note), NOTE) },
    phones: list('phones'),
    emails: list('emails'),
    addresses: list('addresses'),
    dates: list('dates'),
    nicknames: list('nicknames'),
    relations: list('relations'),
    websites: list('websites'),
  };
}

/** How many dates are stored in a way that can't be shown. They stay as they are. */
export const unreadableDates = (stored: StoredContact): number => rowsOf(stored, MIME.date).filter((r) => r.row.values['data1'] && !SPECS.dates.read(r.row.values)).length;

export interface Plan {
  /** The version each changed copy had when it was read, so a change made meanwhile isn't overwritten. */
  versions: Record<string, string>;
  edits: Edit[];
  /** Apps whose own copy keeps an old value, so it may still show. */
  leftWith: string[];
}

const changes = (before: Values, after: Values): Values => Object.fromEntries(Object.entries(after).filter(([k, v]) => (before[k] ?? null) !== v));

/** The smallest set of changes that turns what's stored into what's in the form. */
export function planEdit(stored: StoredContact, form: ContactForm): Plan {
  const home = homeCopy(stored);
  if (!home) return { versions: {}, edits: [], leftWith: [] };
  const edits: Edit[] = [];
  const touched = new Set<string>();
  const left = new Set<string>();
  const change = (raw: RawContact, edit: Edit) => {
    edits.push(edit);
    touched.add(raw.id);
  };
  const insert = (mime: string, values: Values) => change(home, { op: 'insert', raw: home.id, mime, values });

  const before = toForm(stored);
  for (const name of LISTS) {
    const spec = SPECS[name];
    const found = groups(stored, spec);
    const wanted = new Map<string, Entry>(form[name].map((e) => [e.key, e]));
    for (const old of before[name]) {
      if (old.keptBy) continue;
      const group = found.find((g) => g[0]?.row.id === old.key) ?? [];
      const now = wanted.get(old.key);
      const gone = !now || blank(now);
      const values = gone ? {} : { ...changes(spec.write(old.fields), spec.write(now.fields)), ...(sameKind(old.kind, now.kind) ? {} : writeKind(now.kind, spec)) };
      if (!gone && Object.keys(values).length === 0) continue;
      for (const { raw, row } of group) {
        if (row.canWrite) change(raw, gone ? { op: 'delete', row: row.id } : { op: 'update', row: row.id, values });
        else if (gone || !everyField(old.fields, now.fields)) left.add(keeperName(raw.accountType));
      }
    }
    const known = new Set(before[name].map((e) => e.key));
    for (const e of form[name]) if (!known.has(e.key) && !blank(e)) insert(spec.mime, { ...spec.write(e.fields), ...writeKind(e.kind, spec) });
  }

  if (!everyField(before.name, form.name)) {
    const values = NAME.write(form.name);
    const nameless = Object.values(values).every((v) => v === null);
    const shown = shownName(stored)?.values['data1'];
    const targets = rowsOf(stored, MIME.name).filter((r) => r.row.canWrite && (r.raw.id === home.id || r.row.values['data1'] === shown));
    // Android shows one copy's name. This asks it to show the one that was just typed.
    const first: Values = stored.raws.length > 1 ? { is_super_primary: '1' } : {};
    for (const { raw, row } of targets) change(raw, nameless ? { op: 'delete', row: row.id } : { op: 'update', row: row.id, values: raw.id === home.id ? { ...values, ...first } : values });
    if (!nameless && !targets.some((r) => r.raw.id === home.id)) insert(MIME.name, { ...values, ...first });
    if (nameless) for (const { raw, row } of rowsOf(stored, MIME.name)) if (!row.canWrite) left.add(keeperName(raw.accountType));
  }

  for (const [mime, spec, old, now] of [[MIME.work, WORK, before.work, form.work], [MIME.note, NOTE, before.note, form.note]] as const) {
    if (everyField(old, now)) continue;
    const values = changes(spec.write(old), spec.write(now));
    const shown = shownSingle(stored, mime);
    if (!shown?.canWrite) {
      if (Object.values(spec.write(now)).some((v) => v !== null)) insert(mime, spec.write(now));
      if (shown) for (const { raw, row } of rowsOf(stored, mime)) if (!row.canWrite) left.add(keeperName(raw.accountType));
      continue;
    }
    for (const { raw, row } of rowsOf(stored, mime)) {
      if (!everyField(spec.read(row.values), old)) continue;
      if (!row.canWrite) left.add(keeperName(raw.accountType));
      else {
        // A department, say, isn't shown in the form, so it mustn't go with the company.
        const rest = Object.entries({ ...row.values, ...values }).some(([k, v]) => k !== 'data2' && k !== 'data3' && v);
        change(raw, rest ? { op: 'update', row: row.id, values } : { op: 'delete', row: row.id });
      }
    }
  }
  if (form.photo.kind === 'remove') {
    for (const { raw, row } of rowsOf(stored, MIME.photo)) {
      if (row.canWrite) change(raw, { op: 'delete', row: row.id });
      else left.add(keeperName(raw.accountType));
    }
  } else if (form.photo.kind === 'set') {
    const superPrimary = stored.raws.length > 1;
    const writable = rowsOf(stored, MIME.photo).filter((r) => r.row.canWrite);
    for (const { raw, row } of writable) {
      change(raw, { op: 'set-photo', raw: raw.id, row: row.id, uri: form.photo.uri, ...(raw.id === home.id && superPrimary ? { superPrimary: true } : {}) });
    }
    if (!writable.some((r) => r.raw.id === home.id)) {
      change(home, { op: 'set-photo', raw: home.id, uri: form.photo.uri, ...(superPrimary ? { superPrimary: true } : {}) });
    }
  }
  return { versions: Object.fromEntries(stored.raws.filter((r) => touched.has(r.id)).map((r) => [r.id, r.version])), edits, leftWith: [...left] };
}

export function planCreate(form: ContactForm): Extract<Edit, { op: 'insert' | 'set-photo' }>[] {
  const out: Extract<Edit, { op: 'insert' | 'set-photo' }>[] = [];
  const add = (mime: string, values: Values) => {
    if (Object.entries(values).some(([k, v]) => k !== 'data2' && k !== 'data3' && v) || mime === MIME.name) out.push({ op: 'insert', raw: '', mime, values });
  };
  const name = NAME.write(form.name);
  if (Object.values(name).some((v) => v !== null)) add(MIME.name, name);
  add(MIME.work, WORK.write(form.work));
  for (const list of LISTS) for (const e of form[list]) if (!blank(e)) add(SPECS[list].mime, { ...SPECS[list].write(e.fields), ...writeKind(e.kind, SPECS[list]) });
  add(MIME.note, NOTE.write(form.note));
  if (form.photo.kind === 'set') out.push({ op: 'set-photo', raw: '', uri: form.photo.uri });
  return out;
}

/** Whether what Android holds after saving is what was asked for. */
export function wasSaved(edits: readonly Edit[], after: StoredContact): boolean {
  const rows = after.raws.flatMap((r) => r.rows);
  const holds = (row: StoredRow, values: Values) => Object.entries(values).every(([k, v]) => !k.startsWith('data') || (row.values[k] || null) === v);
  return edits.every((e) => {
    if (e.op === 'set-photo') {
      const scope = e.raw ? after.raws.filter((r) => r.id === e.raw) : after.raws;
      return scope.some((r) => r.rows.some((row) => row.mime === MIME.photo));
    }
    if (e.op === 'insert') return rows.some((r) => r.mime === e.mime && holds(r, e.values));
    const row = rows.find((r) => r.id === e.row);
    return e.op === 'delete' ? !row : row !== undefined && holds(row, e.values);
  });
}

function realDay(f: Record<string, string>): boolean {
  const [month, day] = [Number(at(f, 'month')), Number(at(f, 'day'))];
  const typed = at(f, 'year').trim();
  if (!/^\d{1,2}$/.test(at(f, 'day').trim()) || (typed && !/^[12]\d{3}$/.test(typed))) return false;
  const d = new Date(Date.UTC(typed ? Number(typed) : 2000, month - 1, day)); // 2000 is a leap year
  return month >= 1 && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

/** What to fix before saving, by entry. Entries that were already there and weren't changed never count. */
export function problems(form: ContactForm, before: ContactForm = emptyForm()): Map<string, string> {
  const out = new Map<string, string>();
  for (const list of LISTS) {
    for (const e of form[list]) {
      const old = before[list].find((b) => b.key === e.key);
      if (blank(e) || (old && everyField(old.fields, e.fields))) continue;
      if (list === 'phones' && !/\d/.test(at(e.fields, 'value'))) out.set(e.key, "This number doesn't have any digits.");
      if (list === 'emails' && !/^\S+@\S+$/.test(at(e.fields, 'value').trim())) out.set(e.key, 'An email address looks like name@example.com.');
      if (list === 'dates' && !realDay(e.fields)) out.set(e.key, 'Pick a month and a day. The year is optional, and has four digits.');
      if (list === 'websites') {
        const url = at(e.fields, 'value').trim();
        if (/\s/.test(url) || !url.includes('.') || webUrl(url) === null) out.set(e.key, 'A website looks like example.com.');
      }
    }
  }
  return out;
}

/** Whether there's anything to find this contact by. */
export const canBeFound = (f: ContactForm): boolean =>
  [...Object.values(f.name), f.work.company, ...[...f.phones, ...f.emails].map((e) => at(e.fields, 'value'))].some((v) => v.trim() !== '');

/** Where a contact is deleted from, for people to read, and which apps may go on listing them. */
export function describeDelete(stored: StoredContact): { name: string | undefined; copies: string; appsWithCopy: string[] } {
  const name = [...stored.raws].sort((a, b) => Number(b.id === stored.nameRawId) - Number(a.id === stored.nameRawId)).flatMap((r) => r.rows).find((r) => r.mime === MIME.name && r.values['data1'])?.values['data1'];
  const places = [...new Set(stored.raws.filter((r) => r.canWrite).map(describeCopy))].map((p) => (p === 'This phone' ? 'this phone' : p));
  const copies = places.length > 1 ? `${places.slice(0, -1).join(', ')} and ${places.at(-1) ?? ''}` : (places[0] ?? 'this phone');
  return { name: name ?? undefined, copies, appsWithCopy: [...new Set(stored.raws.filter((r) => !r.canWrite).map((r) => keeperName(r.accountType)))] };
}

/** Someone else who already has a number or address that was just typed. */
export function alreadyWith(form: ContactForm, before: ContactForm, contacts: readonly ContactSummary[], self?: string): ContactSummary | undefined {
  const fresh = (list: 'phones' | 'emails') => form[list].filter((e) => !before[list].some((b) => b.key === e.key && everyField(b.fields, e.fields))).map((e) => at(e.fields, 'value').trim());
  const numbers = fresh('phones').filter((n) => n.replace(/\D/g, '').length >= 7);
  const addresses = fresh('emails').filter((a) => a.includes('@'));
  if (numbers.length + addresses.length === 0) return undefined;
  return contacts.find(
    (c) => c.id !== self && (c.phones.some((p) => p.number && numbers.some((n) => samePhone(n, p.number ?? ''))) || c.emails.some((e) => e.address && addresses.some((a) => emailKey(a) === emailKey(e.address ?? '')))),
  );
}
