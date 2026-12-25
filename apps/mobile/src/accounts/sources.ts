import { findFriendsMatches, follows, type Profile, type Send } from './api';

/** Someone's session, as far as finding people needs it. */
export interface Asker {
  did: string;
  send: Send;
}

/**
 * A place to look for the accounts of people you know. Adding one is adding it
 * here (decision 0007). None of them may send contacts anywhere.
 */
export interface AccountSource {
  id: string;
  label: string;
  /**
   * Whether it only lists people you're known to have as contacts. If not, only
   * those whose full name matches a contact are shown.
   */
  knownContacts: boolean;
  list: (me: Asker) => Promise<Profile[]>;
}

export const SOURCES: readonly AccountSource[] = [
  { id: 'find-friends', label: 'Find Friends', knownContacts: true, list: (me) => findFriendsMatches(me.send) },
  { id: 'follows', label: 'people you follow', knownContacts: false, list: (me) => follows(me.did) },
];
