import { useEffect, useState } from 'react';
import { useJournal } from '../journal/provider';
import { useAccount } from './provider';
import { SOURCES } from './sources';

const EVERY_MS = 12 * 3_600_000;
/** Kept while the app is open, so going back to home doesn't ask again. */
let last: { me: string; at: number; dids: Promise<string[]> } | undefined;

/**
 * How many people Bluesky has matched to your contacts since you last looked.
 * Only places that list known contacts are asked, and nothing is uploaded.
 */
export function useNewMatches(): number {
  const { account, as } = useAccount();
  const { state } = useJournal();
  const me = account.status === 'signed-in' ? account.did : undefined;
  const [dids, setDids] = useState<string[]>([]);
  useEffect(() => {
    if (!me) return setDids([]);
    let current = true;
    if (last?.me !== me || Date.now() - last.at > EVERY_MS) {
      const asked = Promise.all(SOURCES.filter((s) => s.knownContacts).map((s) => as(s.list))).then((found) => found.flat().map((p) => p.did));
      // Quiet when it fails: the Bluesky screen says what went wrong.
      last = { me, at: Date.now(), dids: asked.catch(() => []) };
    }
    void last.dids.then((found) => current && setDids(found));
    return () => {
      current = false;
    };
  }, [me, as]);
  if (state.status !== 'ready' || !me) return 0;
  const known = new Set([me, ...state.seenAccounts, ...state.dismissedAccounts, ...state.people.flatMap((p) => p.account?.did ?? [])]);
  return new Set(dids.filter((d) => !known.has(d))).size;
}
