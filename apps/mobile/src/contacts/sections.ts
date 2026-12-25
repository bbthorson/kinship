import type { ContactSummary } from './model';
import type { IndexedContact } from './search';

export interface Section {
  title: string;
  data: ContactSummary[];
}

/** One section per first letter, then `#` for anything that isn't a letter. */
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
  return [
    ...[...letters].map(([title, data]) => ({ title, data })),
    ...(rest.length > 0 ? [{ title: '#', data: rest }] : []),
  ];
}

export type ListRow = { kind: 'letter'; title: string } | { kind: 'contact'; contact: ContactSummary };

/** One flat list, plus where each letter starts, so the A–Z strip can jump without drawing what's between. */
export function toRows(sections: readonly Section[]): { rows: ListRow[]; starts: { title: string; row: number }[] } {
  const rows: ListRow[] = [];
  const starts: { title: string; row: number }[] = [];
  for (const { title, data } of sections) {
    starts.push({ title, row: rows.length });
    rows.push({ kind: 'letter', title });
    for (const contact of data) rows.push({ kind: 'contact', contact });
  }
  return { rows, starts };
}
