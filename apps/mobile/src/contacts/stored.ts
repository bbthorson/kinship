import { z } from 'zod';

/**
 * A contact as Android keeps it, for editing. One person can have several
 * copies: one in a Google account, one kept by WhatsApp. Android shows them
 * joined, and each entry belongs to one of them.
 */
const Values = z.record(z.string(), z.string().nullable());
const Row = z.object({ id: z.string().min(1), mime: z.string(), canWrite: z.boolean(), values: Values });
const RawContact = z.object({
  id: z.string().min(1),
  version: z.string(),
  accountType: z.string().nullish(),
  accountName: z.string().nullish(),
  canWrite: z.boolean(),
  rows: z.array(Row),
});
export const StoredContact = z.object({ nameRawId: z.string().nullish(), raws: z.array(RawContact) });
export type StoredContact = z.infer<typeof StoredContact>;
export type RawContact = z.infer<typeof RawContact>;
export type StoredRow = z.infer<typeof Row>;
export type Values = z.infer<typeof Values>;

const StoreAccount = z.object({ type: z.string().nullish(), name: z.string().nullish(), label: z.string().nullish(), contacts: z.number() });
export type StoreAccount = z.infer<typeof StoreAccount>;
export const StoreAccounts = z.object({ default: StoreAccount.nullish(), all: z.array(StoreAccount) });
/** Which contacts have a copy in an account. Copies kept by apps such as WhatsApp aren't listed. */
export const AccountMembers = z.array(z.object({ type: z.string().nullish(), name: z.string().nullish(), label: z.string().nullish(), contacts: z.array(z.string()) }));
export type AccountMembers = z.infer<typeof AccountMembers>;
export type StoreAccounts = z.infer<typeof StoreAccounts>;

export type Edit =
  | { op: 'update'; row: string; values: Values }
  | { op: 'insert'; raw: string; mime: string; values: Values }
  | { op: 'delete'; row: string }
  | { op: 'set-photo'; raw: string; row?: string | undefined; uri: string; superPrimary?: boolean | undefined };

export const MIME = {
  name: 'vnd.android.cursor.item/name',
  work: 'vnd.android.cursor.item/organization',
  phone: 'vnd.android.cursor.item/phone_v2',
  email: 'vnd.android.cursor.item/email_v2',
  address: 'vnd.android.cursor.item/postal-address_v2',
  date: 'vnd.android.cursor.item/contact_event',
  note: 'vnd.android.cursor.item/note',
  nickname: 'vnd.android.cursor.item/nickname',
  relation: 'vnd.android.cursor.item/relation',
  website: 'vnd.android.cursor.item/website',
  photo: 'vnd.android.cursor.item/photo',
} as const;

const APPS: Record<string, string> = {
  'com.google': 'Google',
  'com.whatsapp': 'WhatsApp',
  'com.whatsapp.w4b': 'WhatsApp Business',
  'org.thoughtcrime.securesms': 'Signal',
  'org.telegram.messenger': 'Telegram',
  'com.viber.voip': 'Viber',
  'com.google.android.apps.tachyon': 'Google Meet',
};
/** Who keeps a copy, for people to read. */
export const keeperName = (accountType: string | null | undefined): string => APPS[accountType ?? ''] ?? (/\bsim\d?$/i.test(accountType ?? '') ? 'Your SIM card' : 'Another app');

/** Which account a copy is in, for people to read: "Google (nora@whitfield.example)". */
export function describeCopy({ accountType, accountName, label }: Pick<RawContact, 'accountType' | 'accountName'> & { label?: string | null | undefined }): string {
  if (!accountType || accountType === 'vnd.sec.contact.phone') return 'This phone';
  const kind = label ?? APPS[accountType];
  if (!accountName?.includes('@')) return kind ?? keeperName(accountType);
  return kind ? `${kind} (${accountName})` : accountName;
}

/**
 * Where a new contact goes: where Android says, or else with most of the
 * others. Null leaves it to Android.
 */
export function homeForNew({ default: chosen, all }: StoreAccounts): StoreAccount | null {
  return chosen ?? [...all].sort((a, b) => b.contacts - a.contacts)[0] ?? null;
}

/** "Google (nora@whitfield.example)", or "this phone only" when nothing copies it anywhere. */
export function describeHome(home: StoreAccount | null): string {
  if (!home?.type) return 'this phone only';
  const label = home.label ?? APPS[home.type];
  // An on-device account made by the phone's maker isn't named by an address.
  if (!label || !home.name?.includes('@')) return label ?? 'this phone only';
  return `${label} (${home.name})`;
}
