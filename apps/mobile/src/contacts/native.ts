import { Contact, ContactField } from 'expo-contacts';
import { everyNoteAndJob } from './merge';
import { type ContactDetail, type ContactSummary, parseDates, parseDetail, parseSummaries } from './model';
import { readAround } from './read-around';
import type { AccountMembers, StoredContact } from './stored';
import { readMembers, readStored } from './writer';

/**
 * Reads the phone's contacts, and never writes them: `writer.ts` does that.
 *
 * Dates are read apart from everything else because one that Android stored in
 * an unusual format makes the whole request fail.
 */
const SUMMARY = [
  ContactField.FULL_NAME, ContactField.GIVEN_NAME, ContactField.COMPANY, ContactField.THUMBNAIL, ContactField.IS_FAVOURITE,
  ContactField.PHONES, ContactField.EMAILS,
] as const;
const DETAIL = [
  ...SUMMARY, ContactField.IMAGE, ContactField.JOB_TITLE, ContactField.DEPARTMENT, ContactField.NOTE, ContactField.ADDRESSES,
  ContactField.RELATIONS, ContactField.URL_ADDRESSES, ContactField.EXTRA_NAMES,
] as const;
const DATES = [ContactField.DATES] as const;

export interface LoadedContacts {
  contacts: ContactSummary[];
  /** Contacts that couldn't be read at all. */
  unreadable: number;
  /** Contacts shown without their dates, because a date couldn't be read. */
  datesSkipped: number;
  /** Who is saved in which account. Empty if that couldn't be read, and then nobody can be hidden. */
  members: AccountMembers;
}

export async function loadSummaries(): Promise<LoadedContacts> {
  const rows = await Contact.getAllDetails(SUMMARY);
  const dates = await readAround(rows.length, (range) => Contact.getAllDetails(DATES, range));
  const members = await readMembers().catch(() => []);
  return { ...parseSummaries(rows, parseDates(dates.rows)), datesSkipped: dates.skipped, members };
}

export interface LoadedDetail {
  contact: ContactDetail;
  /** Its separate copies, or null if they couldn't be read. */
  stored: StoredContact | null;
  datesSkipped: boolean;
}

export async function loadDetail(id: string): Promise<LoadedDetail | null> {
  const native = new Contact(id);
  const row = await native.getDetails(DETAIL);
  const dates = await native.getDetails(DATES).catch(() => null);
  const contact = parseDetail(id, { ...row, dates: dates?.dates });
  if (!contact) return null;
  const stored = await readStored(id).catch(() => null);
  return { contact: stored ? { ...contact, ...everyNoteAndJob(stored) } : contact, stored, datesSkipped: dates === null };
}
