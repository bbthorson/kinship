import type { ContactDate, ContactDetail } from './model';

/** "+44 (0)20…" is written for people: the (0) isn't dialled after a country code. */
export const dropTrunkZero = (n: string): string => (n.trim().startsWith('+') ? n.replace(/\(0\)/, '') : n);

// `#` must be escaped or a dial code is cut short.
const phone = (n: string) => encodeURIComponent(dropTrunkZero(n).replace(/[^\d+*#,;]/g, '')).replace(/%2B/g, '+');
export const telUrl = (number: string): string => `tel:${phone(number)}`;
export const smsUrl = (number: string): string => `sms:${phone(number)}`;
export const mailUrl = (address: string): string => `mailto:${encodeURIComponent(address).replace(/%40/g, '@')}`;
export const mapUrl = (address: string): string => `geo:0,0?q=${encodeURIComponent(address.replace(/\n/g, ', '))}`;

/** The number to call from a single button: the first mobile, or else the first there is. */
export function mainNumber(phones: readonly { label?: string | undefined; number?: string | undefined }[]): string | undefined {
  return (phones.find((p) => p.number && /mobile|cell/i.test(p.label ?? '')) ?? phones.find((p) => p.number))?.number;
}

/** Only web links open. A contact synced from elsewhere could hold any scheme. */
export function webUrl(url: string): string | null {
  if (/^https?:\/\//i.test(url)) return url;
  return /^[a-z][a-z0-9+.-]*:/i.test(url) ? null : `https://${url}`;
}

/** In the phone's own date style. UTC, so the day never shifts with the time zone. */
export function formatDate(d: ContactDate, locale?: string): string {
  const date = new Date(Date.UTC(d.year ?? 2000, d.month - 1, d.day)); // 2000 is a leap year, so 29 February works
  return date.toLocaleDateString(locale, { timeZone: 'UTC', month: 'long', day: 'numeric', ...(d.year ? { year: 'numeric' } : {}) });
}

export function formatAddress(a: ContactDetail['addresses'][number]): string {
  return [a.street, [a.city, a.region, a.postcode].filter(Boolean).join(' '), a.country].filter(Boolean).join('\n');
}

export const capitalize = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

const LABELS: Record<string, string> = {
  default: 'Nickname',
  othername: 'Other name',
  maidenname: 'Maiden name',
  shortname: 'Short name',
  domesticpartner: 'Domestic partner',
  referredby: 'Referred by',
  ftp: 'FTP',
  faxwork: 'Work fax',
  faxhome: 'Home fax',
  otherfax: 'Other fax',
  companymain: 'Company main',
  workmobile: 'Work mobile',
  workpager: 'Work pager',
  ttytdd: 'TTY/TDD',
};
export function formatLabel(label: string | undefined, fallback: string): string {
  if (!label) return fallback;
  return LABELS[label.toLowerCase()] ?? capitalize(label);
}

export function initials(name: string): string {
  const words = name.split(/\s+/).filter((w) => /^\p{L}/u.test(w));
  const first = words[0];
  const last = words.length > 1 ? words[words.length - 1] : undefined;
  return [first, last].map((w) => (w ? String.fromCodePoint(w.codePointAt(0) ?? 0) : '')).join('').toUpperCase() || '#';
}
