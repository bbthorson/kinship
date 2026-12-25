import type { ContactSummary } from './model';
import type { IndexedContact } from './search';

export interface Section {
  title: string;
  data: ContactSummary[];
}

/** Favourites, then one section per first letter, then `#` for anything that isn't a letter. */
export function toSections(index: readonly IndexedContact[]): Section[] {
  const letters = new Map<string, ContactSummary[]>();
  const rest: ContactSummary[] = [];
  for (const { contact, key } of index) {
    const first = String.fromCodePoint(key.codePointAt(0) ?? 35);
    if (!/\p{L}/u.test(first)) rest.push(contact);
    else {
      const title = first.toUpperCase();
      const group = letters.get(title);
      if (group) group.push(contact);
      else letters.set(title, [contact]);
    }
  }
  const favourites = index.filter((i) => i.contact.isFavourite).map((i) => i.contact);
  return [
    ...(favourites.length > 0 ? [{ title: 'Favourites', data: favourites }] : []),
    ...[...letters].map(([title, data]) => ({ title, data })),
    ...(rest.length > 0 ? [{ title: '#', data: rest }] : []),
  ];
}
