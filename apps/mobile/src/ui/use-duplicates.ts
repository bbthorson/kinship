import { useEffect, useMemo, useState } from 'react';
import { type Duplicates, findDuplicates } from '../contacts/merge';
import { useJournal } from '../journal/provider';
import { useShown } from './use-shown';

/** Contacts that may be the same person. Undefined until it has looked, which waits so it never holds up a screen. */
export function useDuplicates(): Duplicates[] | undefined {
  const { state: journal } = useJournal();
  const index = useShown()?.index;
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
