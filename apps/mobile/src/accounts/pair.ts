import type { ContactSummary } from '../contacts/model';
import { fold } from '../contacts/search';
import { groupBy } from '../journal/match';
import type { Profile } from './api';

export interface Found {
  knownContacts: boolean;
  profiles: readonly Profile[];
}

export interface Pairing {
  /** Same name. Still only a suggestion. */
  pairs: { profile: Profile; contact: ContactSummary }[];
  /** Known to be one of your contacts, but not which. */
  unpaired: Profile[];
}

/** Letters and digits only, since display names often carry emoji or pronouns in brackets. */
const nameKey = (name: string): string => fold(name.replace(/[([{].*?[)\]}]/g, ' ')).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Suggests who's who by name, on the phone. The user confirms each one. */
export function pairAccounts(found: readonly Found[], contacts: readonly ContactSummary[], taken: { dids: ReadonlySet<string>; contactIds: ReadonlySet<string> }): Pairing {
  const byName = groupBy(contacts, (c) => [nameKey(c.displayName)]);
  const out: Pairing = { pairs: [], unpaired: [] };
  const seen = new Set(taken.dids);
  const used = new Set(taken.contactIds);
  for (const { knownContacts, profiles } of found) {
    for (const profile of profiles) {
      if (seen.has(profile.did)) continue;
      const name = nameKey(profile.displayName ?? '');
      const same = name ? (byName.get(name) ?? []) : [];
      // A first name alone is too little to go on among strangers.
      const [contact] = same.length === 1 && (knownContacts || name.includes(' ')) ? same : [];
      if (contact && !used.has(contact.id)) {
        used.add(contact.id);
        out.pairs.push({ profile, contact });
      } else if (knownContacts) out.unpaired.push(profile);
      else continue;
      seen.add(profile.did);
    }
  }
  return out;
}
