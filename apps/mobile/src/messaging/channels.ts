import type { LinkedAccount } from '@kinship/core';
import { isSupportedCountry, parsePhoneNumberFromString } from 'libphonenumber-js/min';
import type { Profile } from '../accounts/api';
import { smsUrl } from '../contacts/format';

/** Who a message is for, as far as a messaging app needs to know. */
export interface Recipient {
  /** As saved in the contact. */
  number?: string;
  /** With its country code, or undefined if that can't be worked out. */
  international?: { e164: string; display: string };
  account?: LinkedAccount;
  /** Their public profile, looked up only when a channel needs it. */
  profile?: Profile;
  /** Whether they follow the user. */
  followsMe?: boolean;
  /** The user's own account. */
  me?: string;
}

/**
 * A way to message someone. Each only opens another app at that conversation;
 * nothing is sent. Adding one is adding it here, plus its link scheme in
 * `message-app-schemes.json` if it needs `installedIf` (decision 0008).
 */
export interface Channel {
  /** Permanent: it's remembered for each person. */
  id: string;
  label: string;
  /** A link only this app can open, to ask Android whether it's there. Without it, no app is needed. */
  installedIf?: string;
  /** Works from their linked account rather than a phone number. */
  usesAccount?: boolean;
  /** Undefined when this person can't be reached this way. */
  link: (to: Recipient) => string | undefined;
  /** Shown beside the label, so it's clear who will be messaged. */
  address: (to: Recipient) => string | undefined;
}

const digits = (to: Recipient) => to.international?.e164.slice(1);
const shownNumber = (to: Recipient) => to.international?.display;
const handle = (to: Recipient) => (to.account ? `@${to.account.handle}` : undefined);

export const CHANNELS: readonly Channel[] = [
  { id: 'sms', label: 'Text message', link: (to) => (to.number ? smsUrl(to.number) : undefined), address: (to) => to.number },
  { id: 'signal', label: 'Signal', installedIf: 'sgnl://signal.me', link: (to) => (digits(to) ? `sgnl://signal.me/#p/+${digits(to)}` : undefined), address: shownNumber },
  { id: 'whatsapp', label: 'WhatsApp', installedIf: 'whatsapp://send', link: (to) => (digits(to) ? `whatsapp://send?phone=${digits(to)}` : undefined), address: shownNumber },
  { id: 'telegram', label: 'Telegram', installedIf: 'tg://resolve', link: (to) => (digits(to) ? `tg://resolve?phone=${digits(to)}` : undefined), address: shownNumber },
  { id: 'germ', label: 'Germ', usesAccount: true, link: germLink, address: handle },
  {
    id: 'voxpop',
    label: 'Vox Pop',
    usesAccount: true,
    link: (to) => (to.account?.did ? `https://inbox.voxpop.audio/prompts/new/private?to=${encodeURIComponent(to.account.did)}` : undefined),
    address: handle,
  },
];

/** The same rules as Bluesky's own Germ button. */
function germLink({ profile, followsMe, me }: Recipient): string | undefined {
  const germ = profile?.associated?.germ;
  if (!profile || !germ) return undefined;
  if (germ.showButtonTo !== 'everyone' && !(germ.showButtonTo === 'usersIFollow' && followsMe)) return undefined;
  // The profile's owner chooses this address, so only Germ's own is followed.
  const base = /^https:\/\/landing\.ger\.mx(\/[^?#]*)?(\?[^#]*)?(#.*)?$/.exec(germ.messageMeUrl);
  if (!base) return undefined;
  return `https://landing.ger.mx${(base[1] ?? '').replace(/\/$/, '')}/android${base[2] ?? ''}#${profile.did}${me ? `+${me}` : ''}`;
}

/**
 * Messaging apps need the country code. A number saved without one is taken to
 * be from the phone's own region, as the dialer does.
 */
export function international(number: string | undefined, locale: string): Recipient['international'] {
  if (!number) return undefined;
  const region = /[-_]([A-Z]{2})(?=[-_]|$)/.exec(locale)?.[1];
  const parsed = parsePhoneNumberFromString(number, region && isSupportedCountry(region) ? region : undefined);
  return parsed?.isPossible() && !parsed.ext ? { e164: parsed.number, display: parsed.formatInternational() } : undefined;
}
