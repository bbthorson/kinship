import { useEffect, useMemo, useState } from 'react';
import { type Duplicates, findDuplicates } from '../contacts/merge';
import { useContacts } from '../contacts/provider';
import { useJournal } from '../journal/provider';

/** Contacts that may be the same person. Undefined until it has looked, which waits so it never holds up a screen. */
export function useDuplicates(): Duplicates[] | undefined {
  const { state } = useContacts();
  const { state: journal } = useJournal();
  const index = state.status === 'ready' ? state.index : undefined;
  // Kept as text, so other changes to the journal don't start another search.
  const notSame = journal.status === 'ready' ? journal.notSame.join(' ') : undefined;
  const pairs = useMemo(() => new Set(notSame?.split(' ')), [notSame]);
  const known = notSame !== undefined || journal.status === 'error';
  const [found, setFound] = useState<Duplicates[]>();
  useEffect(() => {
    if (!index || !known) return;
    const timer = setTimeout(() => setFound(findDuplicates(index.map((i) => i.contact), pairs)), 0);
    return () => clearTimeout(timer);
  }, [index, pairs, known]);
  return found;
}
