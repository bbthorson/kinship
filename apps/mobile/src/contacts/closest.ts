import type { ContactSummary } from './model';
import { fold } from './search';

/** Who to offer first when asking who someone is closest to: starred, then with a saved date, then with a photo. */
export function likelyClosest(contacts: readonly ContactSummary[], max: number): ContactSummary[] {
  const score = (c: ContactSummary) => (c.isFavourite ? 4 : 0) + (c.dates.length > 0 ? 2 : 0) + (c.thumbnail ? 1 : 0);
  const seen = new Set<string>();
  return contacts
    .filter((c) => c.phones.length > 0 && score(c) > 0)
    .sort((a, b) => score(b) - score(a))
    .filter((c) => {
      const key = fold(c.displayName); // the same person can be saved more than once
      return !seen.has(key) && seen.add(key);
    })
    .slice(0, max);
}
