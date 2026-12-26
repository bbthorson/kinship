import type { VaultContact } from '@kinship/core';
import { emailKey, samePhone } from '../contacts/duplicates';
import type { ContactSummary } from '../contacts/model';
import { fold } from '../contacts/search';

export type Reachable = Pick<ContactSummary, 'id' | 'displayName' | 'phones' | 'emails'>;

export interface Matches {
  /** Kinship id → the phone contact it belongs to. */
  contactOf: Map<string, ContactSummary>;
  /**
   * Kinship id → the id to use for it. Two people whose contacts were merged on
   * the phone share one here, without changing what's stored, so separating the
   * contacts again separates them in Kinship too.
   */
  canonical: Map<string, string>;
  /** Phone contact id → Kinship id. */
  personOf: Map<string, string>;
  /** People who aren't in the phone's contacts any more. */
  missing: VaultContact[];
}

const numbers = (c: Reachable): string[] => c.phones.flatMap((p) => p.number ?? []);
const addresses = (c: Reachable): string[] => c.emails.flatMap((e) => (e.address ? emailKey(e.address) : []));
const phoneKey = (n: string): string => n.replace(/\D/g, '').slice(-10);
const firstWord = (s: string): string => fold(s).split(/\s+/)[0] ?? '';

function sharesDetail(p: VaultContact, c: Reachable): boolean {
  const theirs = addresses(c);
  return numbers(c).some((n) => p.phones.some((q) => samePhone(n, q))) || p.emails.some((e) => theirs.includes(emailKey(e)));
}

/** Android's JavaScript engine may not have `Map.groupBy`, and here an item can have several keys. */
export function groupBy<T>(items: readonly T[], keys: (item: T) => string[]): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const item of items) {
    for (const key of new Set(keys(item))) {
      if (!key) continue;
      const group = out.get(key);
      if (group) group.push(item);
      else out.set(key, [item]);
    }
  }
  return out;
}

interface Directory {
  byId: Map<string, ContactSummary>;
  byPhone: Map<string, ContactSummary[]>;
  byEmail: Map<string, ContactSummary[]>;
  byName: Map<string, ContactSummary[]>;
}
/** Indexing thousands of contacts is the slow part, and each list is matched against many times. */
const directories = new WeakMap<readonly ContactSummary[], Directory>();

function directoryOf(contacts: readonly ContactSummary[]): Directory {
  const cached = directories.get(contacts);
  if (cached) return cached;
  const directory = {
    byId: new Map(contacts.map((c) => [c.id, c])),
    byPhone: groupBy(contacts, (c) => numbers(c).map(phoneKey)),
    byEmail: groupBy(contacts, addresses),
    byName: groupBy(contacts, (c) => [fold(c.displayName)]),
  };
  directories.set(contacts, directory);
  return directory;
}

const only = <T>(items: readonly T[]): T | undefined => (items.length === 1 ? items[0] : undefined);

/**
 * Finds each person among the phone's contacts. Showing someone's private note
 * on the wrong contact is worse than not finding them, so anything ambiguous
 * counts as missing. Nothing is lost: they return when the contact does.
 */
export function matchPeople(people: readonly VaultContact[], contacts: readonly ContactSummary[]): Matches {
  const out: Matches = { contactOf: new Map(), canonical: new Map(), personOf: new Map(), missing: [] };
  if (people.length === 0) return out;
  const { byId, byPhone, byEmail, byName } = directoryOf(contacts);

  const find = (p: VaultContact): ContactSummary | undefined => {
    const name = fold(p.name);
    // Android can give an old id to someone else, so the id alone isn't enough.
    const known = p.nativeId === undefined ? undefined : byId.get(p.nativeId);
    if (known && (fold(known.displayName) === name || sharesDetail(p, known))) return known;

    const near = new Set([...p.phones.flatMap((n) => byPhone.get(phoneKey(n)) ?? []), ...p.emails.flatMap((e) => byEmail.get(emailKey(e)) ?? [])]);
    const sharing = [...near].filter((c) => sharesDetail(p, c));
    const sameName = sharing.filter((c) => fold(c.displayName) === name);
    if (sameName.length > 0) return only(sameName);
    // A changed surname, but not someone else on the same home number.
    const sameFirst = only(sharing.filter((c) => firstWord(c.displayName) === firstWord(p.name)));
    if (sameFirst) return sameFirst;

    // A name alone will do only when there's nothing to compare it with.
    const named = only(byName.get(name) ?? []);
    const comparable = named && p.phones.length + p.emails.length > 0 && numbers(named).length + addresses(named).length > 0;
    return comparable ? undefined : named;
  };

  for (const p of [...people].sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1))) {
    const contact = find(p);
    if (!contact) {
      out.missing.push(p);
      continue;
    }
    const first = out.personOf.get(contact.id) ?? p.id;
    out.personOf.set(contact.id, first);
    out.canonical.set(p.id, first);
    out.contactOf.set(p.id, contact);
  }
  return out;
}

/** The details kept so the person can be found again. */
export const detailsOf = (c: Reachable) => ({ nativeId: c.id, name: c.displayName, phones: numbers(c), emails: addresses(c) });

/** People whose saved details are out of date. Merged ones keep theirs, so they can be told apart again. */
export function staleDetails(people: readonly VaultContact[], m: Matches): VaultContact[] {
  const shared = new Set<string>();
  for (const [id, first] of m.canonical) if (id !== first) shared.add(id).add(first);
  return people.flatMap((p) => {
    const contact = m.contactOf.get(p.id);
    if (!contact || shared.has(p.id)) return [];
    const now = detailsOf(contact);
    const same = p.nativeId === now.nativeId && p.name === now.name && p.phones.join() === now.phones.join() && p.emails.join() === now.emails.join();
    return same ? [] : [{ ...p, ...now }];
  });
}

/**
 * A person whose contact was just merged into another. They keep the details
 * that tell them apart, unless they have none, when only the name finds them.
 */
export function afterMerge(p: VaultContact, merged: Reachable): VaultContact {
  return { ...p, nativeId: merged.id, ...(p.phones.length + p.emails.length === 0 ? { name: merged.displayName } : {}) };
}
