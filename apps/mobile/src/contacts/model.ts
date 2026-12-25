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

const DetailRow = SummaryRow.extend({
  image: text,
  jobTitle: text,
  department: text,
  note: text,
  addresses: list(z.object({ id: z.string(), label: text, street: text, city: text, region: text, postcode: text, country: text })),
  // A date Android stored in a form we can't read is dropped, not fatal.
  dates: list(z.object({ id: z.string(), label: text, date: ContactDate.nullish().catch(null) })),
  relations: list(z.object({ id: z.string(), label: text, name: text })),
  urlAddresses: list(z.object({ id: z.string(), label: text, url: text })),
  extraNames: list(z.object({ id: z.string(), label: text, name: text })),
});

export type ContactSummary = z.infer<typeof SummaryRow> & { displayName: string };
export type ContactDetail = z.infer<typeof DetailRow> & { displayName: string };

function displayName(c: z.infer<typeof SummaryRow>): string {
  return c.fullName ?? c.company ?? c.phones.find((p) => p.number)?.number ?? c.emails.find((e) => e.address)?.address ?? 'No name';
}

/** Reports how many rows couldn't be read, so a missing contact is never silent. */
export function parseSummaries(rows: readonly unknown[]): { contacts: ContactSummary[]; unreadable: number } {
  const contacts: ContactSummary[] = [];
  for (const row of rows) {
    const r = SummaryRow.safeParse(row);
    if (r.success) contacts.push({ ...r.data, displayName: displayName(r.data) });
  }
  return { contacts, unreadable: rows.length - contacts.length };
}

const sameFields = (a: { id: string }, b: { id: string }): boolean => JSON.stringify({ ...a, id: '' }) === JSON.stringify({ ...b, id: '' });

export function parseDetail(id: string, row: unknown): ContactDetail | null {
  const r = DetailRow.safeParse(typeof row === 'object' && row !== null ? { ...row, id } : row);
  if (!r.success) return null;
  const c = r.data;
  return {
    ...c,
    displayName: displayName(c),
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
