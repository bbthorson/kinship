import type { AccountMembers } from './stored';

export const accountKey = (a: { type?: string | null | undefined; name?: string | null | undefined }): string => JSON.stringify([a.type ?? null, a.name ?? null]);

/**
 * Contacts saved only in hidden accounts. Someone who is also in a shown
 * account stays, and so does anyone in `keep`. Apps such as WhatsApp don't
 * count as an account, so their copy doesn't keep anyone here.
 */
export function hiddenContacts(members: AccountMembers, hidden: readonly string[], keep: ReadonlySet<string>): Set<string> {
  const isHidden = (m: AccountMembers[number]) => hidden.includes(accountKey(m));
  const shown = new Set(members.filter((m) => !isHidden(m)).flatMap((m) => m.contacts));
  return new Set(members.filter(isHidden).flatMap((m) => m.contacts).filter((id) => !shown.has(id) && !keep.has(id)));
}
