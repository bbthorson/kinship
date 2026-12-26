import { z } from 'zod';
import { emailKey, samePhone, uniqueBy } from './duplicates';

/**
 * What Android's contacts database gives us, validated. Every value a person
 * can leave blank is optional, and one odd row never hides the others.
 */
const text = z.string().nullish().transform((v) => v?.trim() || undefined);
const list = <T extends z.ZodType>(item: T) => z.array(item).nullish().transform((v) => v ?? []);

const Phone = z.object({ id: z.string(), label: text, number: text });
const Email = z.object({ id: z.string(), label: text, address: text });

const SummaryRow = z.object({
  id: z.string().min(1),
  fullName: text,
  givenName: text,
  company: text,
  thumbnail: text,
  isFavourite: z.boolean().nullish().transform((v) => v ?? false),
  phones: list(Phone),
  emails: list(Email),
});

const ContactDate = z.object({
  year: z.number().int().nullish().transform((v) => v ?? undefined),
  month: z.number().int().min(1).max(12),
  day: z.number().int().min(1).max(31),
});
export type ContactDate = z.infer<typeof ContactDate>;

// A date Android stored in a form we can't read is dropped, not fatal.
const Dates = list(z.object({ id: z.string(), label: text, date: ContactDate.nullish().catch(null) }));
export type DatedEntry = z.infer<typeof Dates>[number];
const DatesRow = z.object({ id: z.string().min(1), dates: Dates });

const DetailRow = SummaryRow.extend({
  image: text,
  jobTitle: text,
  department: text,
  note: text,
  addresses: list(z.object({ id: z.string(), label: text, street: text, city: text, region: text, postcode: text, country: text })),
  dates: Dates,
  relations: list(z.object({ id: z.string(), label: text, name: text })),
  urlAddresses: list(z.object({ id: z.string(), label: text, url: text })),
  extraNames: list(z.object({ id: z.string(), label: text, name: text })),
});

export type ContactSummary = z.infer<typeof SummaryRow> & { displayName: string; dates: DatedEntry[] };
export type ContactDetail = Omit<z.infer<typeof DetailRow>, 'note' | 'jobTitle' | 'department'> & {
  displayName: string;
  /** Each account's copy can have its own. */
  notes: string[];
  works: string[];
};

function displayName(c: z.infer<typeof SummaryRow>): string {
  return c.fullName ?? c.company ?? c.phones.find((p) => p.number)?.number ?? c.emails.find((e) => e.address)?.address ?? 'No name';
}

/** Reports how many rows couldn't be read, so a missing contact is never silent. */
export function parseSummaries(rows: readonly unknown[], dates: ReadonlyMap<string, DatedEntry[]> = new Map()): { contacts: ContactSummary[]; unreadable: number } {
  const contacts: ContactSummary[] = [];
  for (const row of rows) {
    const r = SummaryRow.safeParse(row);
    if (r.success) contacts.push({ ...r.data, displayName: displayName(r.data), dates: dates.get(r.data.id) ?? [] });
  }
  return { contacts, unreadable: rows.length - contacts.length };
}

export function parseDates(rows: readonly unknown[]): Map<string, DatedEntry[]> {
  const byContact = new Map<string, DatedEntry[]>();
  for (const row of rows) {
    const r = DatesRow.safeParse(row);
    if (r.success && r.data.dates.length > 0) byContact.set(r.data.id, r.data.dates);
  }
  return byContact;
}

const sameFields = (a: { id: string }, b: { id: string }): boolean => JSON.stringify({ ...a, id: '' }) === JSON.stringify({ ...b, id: '' });

export function parseDetail(id: string, row: unknown): ContactDetail | null {
  const r = DetailRow.safeParse(typeof row === 'object' && row !== null ? { ...row, id } : row);
  if (!r.success) return null;
  const { note, jobTitle, department, ...c } = r.data;
  const work = [jobTitle, department, c.company].filter(Boolean).join(', ');
  return withoutRepeats({ ...c, displayName: displayName(c), notes: note ? [note] : [], works: work ? [work] : [] });
}

export function withoutRepeats(c: ContactDetail): ContactDetail {
  return {
    ...c,
    // Android joins one person's entries from every account, so details repeat.
    phones: uniqueBy(c.phones, (a, b) => samePhone(a.number ?? '', b.number ?? '')),
    emails: uniqueBy(c.emails, (a, b) => emailKey(a.address ?? '') === emailKey(b.address ?? '')),
    addresses: uniqueBy(c.addresses, (a, b) => sameFields(a, b)),
    dates: uniqueBy(c.dates, (a, b) => sameFields(a, b)),
    relations: uniqueBy(c.relations, (a, b) => sameFields(a, b)),
    urlAddresses: uniqueBy(c.urlAddresses, (a, b) => a.url === b.url),
    extraNames: uniqueBy(c.extraNames, (a, b) => a.name === b.name),
  };
}
