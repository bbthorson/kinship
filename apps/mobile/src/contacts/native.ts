import { Contact, ContactField } from 'expo-contacts';
import { type ContactDetail, type ContactSummary, parseDetail, parseSummaries } from './model';

/**
 * The only file that touches the phone's contacts. It reads and never writes:
 * app.json removes WRITE_CONTACTS, so Android would refuse a write anyway.
 */
const SUMMARY = [ContactField.FULL_NAME, ContactField.COMPANY, ContactField.THUMBNAIL, ContactField.IS_FAVOURITE, ContactField.PHONES, ContactField.EMAILS] as const;
const DETAIL = [
  ...SUMMARY, ContactField.IMAGE, ContactField.JOB_TITLE, ContactField.DEPARTMENT, ContactField.NOTE, ContactField.ADDRESSES,
  ContactField.DATES, ContactField.RELATIONS, ContactField.URL_ADDRESSES, ContactField.EXTRA_NAMES,
] as const;

export async function loadSummaries(): Promise<{ contacts: ContactSummary[]; unreadable: number }> {
  return parseSummaries(await Contact.getAllDetails(SUMMARY));
}

export async function loadDetail(id: string): Promise<ContactDetail | null> {
  return parseDetail(id, await new Contact(id).getDetails(DETAIL));
}
