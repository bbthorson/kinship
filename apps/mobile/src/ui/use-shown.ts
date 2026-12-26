import { useMemo } from 'react';
import { type ReadyContacts, useContacts } from '../contacts/provider';
import { hiddenContacts } from '../contacts/sources';
import { useJournal } from '../journal/provider';

export interface ShownContacts extends ReadyContacts {
  /** How many contacts are left out because their account is hidden. */
  hidden: number;
}

/**
 * The contacts to list. Those in hidden accounts are left out, except people
 * in a ring. The garden and matching use all of them.
 */
export function useShown(): ShownContacts | undefined {
  const { state } = useContacts();
  const { state: journal } = useJournal();
  const accounts = journal.status === 'ready' ? journal.hiddenAccounts : undefined;
  const people = journal.status === 'ready' ? journal.journal.people : undefined;
  const hidden = useMemo(() => {
    if (state.status !== 'ready' || !accounts || accounts.length === 0) return undefined;
    const inRings = new Set([...(people ?? [])].flatMap(([id, p]) => (p.ring === 'dormant' ? [] : [id])));
    return hiddenContacts(state.members, accounts, inRings);
  }, [state, accounts, people]);
  return useMemo(() => {
    if (state.status !== 'ready') return undefined;
    if (!hidden || hidden.size === 0) return { ...state, hidden: 0 };
    return { ...state, index: state.index.filter((i) => !hidden.has(i.contact.id)), hidden: hidden.size };
  }, [state, hidden]);
}
