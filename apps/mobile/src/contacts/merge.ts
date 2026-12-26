import { emailKey, samePhone, uniqueBy } from './duplicates';
import { type ContactDetail, type ContactSummary, withoutRepeats } from './model';
import { fold } from './search';
import { MIME, type StoredContact } from './stored';

/** One of the contacts in a merge: its copies, and the entry its name comes from. */
export interface MergePart {
  raws: string[];
  nameRow: string | null;
}

export interface Duplicates {
  contacts: ContactSummary[];
  /** Whether they also have the same name, so they start out ticked. */
  sameName: boolean;
  /** What they have in common, for people to read. */
  because: string;
}

/** A detail on more contacts than this is a switchboard or a family line, not a duplicate. */
const TOO_COMMON = 5;
const phoneKey = (n: string): string => n.replace(/\D/g, '').slice(-10);
/** How a "these are different people" answer is remembered. */
export const pairKey = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`);
export const pairsOf = (ids: readonly string[]): string[] => ids.flatMap((a, i) => ids.slice(i + 1).map((b) => pairKey(a, b)));

const nameOf = (c: ContactSummary): string => fold(c.fullName ?? c.company ?? '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

function likeNames(a: ContactSummary, b: ContactSummary): boolean {
  const [x, y] = [nameOf(a), nameOf(b)];
  // A nameless entry shows its number as its name, so it can't disagree.
  if (!/\p{L}/u.test(x) || !/\p{L}/u.test(y)) return true;
  if (x === y) return true;
  const [p, q] = [x.split(' '), y.split(' ')];
  const [short, long] = p.length <= q.length ? [p, q] : [q, p];
  return short[0] === long[0] && short.every((w) => long.some((l) => l === w || (Math.min(w.length, l.length) === 1 && l[0] === w[0])));
}

/** Contacts that look like the same person, surest first. Nothing is merged from this without being looked at. */
export function findDuplicates(contacts: readonly ContactSummary[], notSame: ReadonlySet<string> = new Set()): Duplicates[] {
  const links = new Map<string, { a: ContactSummary; b: ContactSummary; same: boolean; because: string }>();
  const compare = (key: (c: ContactSummary) => string[], because: string, agree: (a: ContactSummary, b: ContactSummary) => boolean) => {
    const found = new Map<string, ContactSummary[]>();
    for (const c of contacts) {
      for (const k of new Set(key(c))) {
        const others = found.get(k);
        if (others) others.push(c);
        else found.set(k, [c]);
      }
    }
    for (const group of found.values()) {
      if (group.length < 2 || group.length > TOO_COMMON) continue;
      group.forEach((a, i) => group.slice(i + 1).forEach((b) => {
        const id = pairKey(a.id, b.id);
        if (!links.has(id) && !notSame.has(id) && agree(a, b)) links.set(id, { a, b, same: likeNames(a, b), because });
      }));
    }
  };
  const numbers = (c: ContactSummary) => c.phones.flatMap((p) => p.number ?? []);
  compare((c) => numbers(c).map(phoneKey).filter((k) => k.length >= 7), 'Same phone number', (a, b) => numbers(a).some((n) => numbers(b).some((m) => samePhone(n, m))));
  compare((c) => c.emails.flatMap((e) => (e.address ? emailKey(e.address) : [])), 'Same email address', () => true);
  // A first name alone says too little.
  compare((c) => { const n = nameOf(c); return n.includes(' ') ? [n] : []; }, 'Same name', () => true);

  // Those with the same name come together first, so one odd pairing doesn't untick them.
  const collect = (from: { a: ContactSummary; b: ContactSummary; because: string }[], sameName: boolean): Duplicates[] => {
    const groups: { members: Set<ContactSummary>; because: string }[] = [];
    for (const { a, b, because } of from) {
      const touching = groups.filter((g) => g.members.has(a) || g.members.has(b));
      const merged = { members: new Set([...touching.flatMap((g) => [...g.members]), a, b]), because: touching[0]?.because ?? because };
      for (const g of touching) groups.splice(groups.indexOf(g), 1);
      groups.push(merged);
    }
    return groups.map((g) => ({ contacts: [...g.members], sameName, because: g.because }));
  };
  const all = [...links.values()];
  const byName = (x: Duplicates, y: Duplicates) => (x.contacts[0]?.displayName ?? '').localeCompare(y.contacts[0]?.displayName ?? '');
  const sure = collect(all.filter((l) => l.same), true);
  const covered = (l: { a: ContactSummary; b: ContactSummary }) => sure.some((g) => g.contacts.includes(l.a) && g.contacts.includes(l.b));
  return [...sure.sort(byName), ...collect(all.filter((l) => !l.same && !covered(l)), false).sort(byName)];
}

/** How a contact goes into a merge. */
export function toPart(stored: StoredContact): MergePart {
  const rows = (raw: string) => stored.raws.find((r) => r.id === raw)?.rows.find((r) => r.mime === MIME.name && r.canWrite && r.values['data1']);
  const own = stored.nameRawId ? rows(stored.nameRawId) : undefined;
  return { raws: stored.raws.map((r) => r.id), nameRow: (own ?? stored.raws.map((r) => rows(r.id)).find(Boolean))?.id ?? null };
}

/** The names a merge can show, fullest first. Names other apps keep can't be chosen. */
export function nameChoices(from: readonly { stored: StoredContact }[]): { nameRow: string; name: string }[] {
  const names = from.flatMap(({ stored }) => {
    const { nameRow } = toPart(stored);
    const name = stored.raws.flatMap((r) => r.rows).find((r) => r.id === nameRow)?.values['data1']?.trim();
    return nameRow && name ? [{ nameRow, name }] : [];
  });
  const words = (n: string) => n.split(/\s+/).length;
  return uniqueBy(names, (a, b) => a.name === b.name).sort((a, b) => words(b.name) - words(a.name) || b.name.length - a.name.length);
}

/** The newest merge that this contact is the result of, if it can still be taken back. */
export function mergeBehind<M extends { parts: readonly MergePart[] }>(merges: readonly M[], stored: StoredContact): M | undefined {
  const here = new Set(stored.raws.map((r) => r.id));
  return [...merges].reverse().find((m) => m.parts.filter((p) => p.raws.some((r) => here.has(r))).length > 1);
}

export const MAX_MERGE_COPIES = 30;
/** Android takes at most 500 pair operations in one batch, which caps a merge at 30 copies. */
export const tooManyCopies = (from: readonly { stored: StoredContact }[]): boolean =>
  from.reduce((sum, item) => sum + item.stored.raws.length, 0) > MAX_MERGE_COPIES;

/** What the merged contact will show. */
export function preview(details: readonly ContactDetail[], name: string): ContactDetail | null {
  const [first] = details;
  if (!first) return null;
  const all = <T>(list: (c: ContactDetail) => T[]): T[] => details.flatMap(list);
  return withoutRepeats({
    ...first,
    displayName: name,
    image: details.find((c) => c.image)?.image,
    thumbnail: details.find((c) => c.thumbnail)?.thumbnail,
    isFavourite: details.some((c) => c.isFavourite),
    notes: [...new Set(all((c) => c.notes))],
    works: [...new Set(all((c) => c.works))],
    phones: all((c) => c.phones), emails: all((c) => c.emails), addresses: all((c) => c.addresses), dates: all((c) => c.dates),
    relations: all((c) => c.relations), urlAddresses: all((c) => c.urlAddresses), extraNames: all((c) => c.extraNames),
  });
}

/** Every different note and job among a contact's copies. Android's own summary gives only one of each. */
export function everyNoteAndJob(stored: StoredContact): Pick<ContactDetail, 'notes' | 'works'> {
  const rows = stored.raws.flatMap((r) => r.rows);
  const texts = (mime: string, read: (v: Record<string, string | null>) => string) => [...new Set(rows.filter((r) => r.mime === mime).map((r) => read(r.values)).filter(Boolean))];
  return {
    notes: texts(MIME.note, (v) => v['data1']?.trim() ?? ''),
    works: texts(MIME.work, (v) => [v['data4'], v['data5'], v['data1']].map((s) => s?.trim()).filter(Boolean).join(', ')),
  };
}
