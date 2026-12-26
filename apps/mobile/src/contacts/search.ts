import { dropTrunkZero } from './format';
import type { ContactSummary } from './model';

/** Lowercase and without accents, so "jose" finds "José". */
export const fold = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const digits = (s: string): string => s.replace(/\D/g, '');

export interface IndexedContact {
  contact: ContactSummary;
  /** Folded display name: the sort key. */
  key: string;
  words: string[];
  phones: string[];
  emails: string[];
}

export function indexContacts(contacts: readonly ContactSummary[]): IndexedContact[] {
  return contacts
    .map((contact) => {
      const key = fold(contact.displayName);
      return {
        contact,
        key,
        words: `${key} ${fold(contact.company ?? '')}`.split(/[\s\-.,()'"]+/).filter(Boolean),
        phones: contact.phones.map((p) => digits(dropTrunkZero(p.number ?? ''))).filter(Boolean),
        emails: contact.emails.map((e) => fold(e.address ?? '')).filter(Boolean),
      };
    })
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : a.contact.id < b.contact.id ? -1 : 1));
}

/**
 * Every typed word must start a word of the name or company, in any order. A
 * query that looks like a phone number also matches any run of digits, with or
 * without the leading zero that international numbers drop.
 */
export function search(index: readonly IndexedContact[], query: string): ContactSummary[] {
  const q = fold(query.trim());
  if (!q) return index.map((i) => i.contact);
  const terms = q.split(/[\s\-.,()'"]+/).filter(Boolean);
  const number = /^[\d\s()+\-.*#]+$/.test(q) ? digits(q) : '';
  const national = number.replace(/^0+/, '');

  const startsWith: ContactSummary[] = [];
  const others: ContactSummary[] = [];
  for (const i of index) {
    if (i.key.startsWith(q)) startsWith.push(i.contact);
    else if (
      (terms.length > 0 && terms.every((t) => i.words.some((w) => w.startsWith(t)))) ||
      (number.length >= 2 && i.phones.some((p) => p.includes(number) || (national.length >= 4 && p.includes(national)))) ||
      (q.length >= 2 && i.emails.some((e) => e.includes(q)))
    ) others.push(i.contact);
  }
  return [...startsWith, ...others];
}
