import * as Crypto from 'expo-crypto';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useContacts } from '../contacts/provider';
import { backupActions } from './backup-actions';
import { readBackup, saveBackup, shareBackup } from './backup-file';
import { discardJournalDb, KeyLostError, openJournalDb } from './db';
import { groundActions } from './ground-actions';
import { buildJournal, type Journal } from './journal';
import { mergeActions } from './merge-actions';
import { peopleActions } from './people-actions';
import { JournalSession, type Saved } from './session';
import { settingActions } from './setting-actions';

export type { RestoreResult } from './backup-actions';

type State = { status: 'loading' } | { status: 'error'; keyLost: boolean } | ({ status: 'ready'; journal: Journal } & Saved);

const newSession = () => new JournalSession({ bytes: Crypto.getRandomBytes, uuid: Crypto.randomUUID });
const actionsOf = (session: JournalSession) => ({
  ...peopleActions(session),
  ...groundActions(session),
  ...mergeActions(session),
  ...settingActions(session),
  ...backupActions(session, { share: shareBackup, save: saveBackup, read: readBackup }),
});

type JournalValue = ReturnType<typeof actionsOf> & {
  state: State;
  /** Throws away a journal whose key is lost. */
  startOver: () => Promise<void>;
};

const JournalContext = createContext<JournalValue | null>(null);

export function useJournal(): JournalValue {
  const value = useContext(JournalContext);
  if (!value) throw new Error('useJournal needs a JournalProvider');
  return value;
}

/** Kinship's own records: rings, talks and what to ask next. Contacts themselves stay in Android's database. */
export function JournalProvider({ children }: { children: ReactNode }) {
  const { state: contactsState } = useContacts();
  const index = contactsState.status === 'ready' ? contactsState.index : undefined;
  const contacts = useMemo(() => index?.map((i) => i.contact), [index]);

  const [session] = useState(newSession);
  session.contacts = contacts ?? [];
  const saved = useSyncExternalStore(session.subscribe, session.snapshot);
  const [failure, setFailure] = useState<{ keyLost: boolean }>();

  const open = useCallback(async () => {
    try {
      await session.open(await openJournalDb());
      setFailure(undefined);
    } catch (err) {
      console.warn('could not open the journal', err instanceof Error ? err.name : 'unknown');
      setFailure({ keyLost: err instanceof KeyLostError });
    }
  }, [session]);
  useEffect(() => void open(), [open]);

  useEffect(() => {
    if (saved && contacts) session.refreshDetails().catch(() => console.warn('could not refresh saved details'));
  }, [saved, contacts, session]);

  const actions = useMemo(
    () => ({
      ...actionsOf(session),
      startOver: async () => {
        await discardJournalDb();
        setFailure(undefined);
        await open();
      },
    }),
    [session, open],
  );

  const state = useMemo((): State => {
    if (saved) return { status: 'ready', ...saved, journal: buildJournal(saved.people, saved.events, contacts ?? [], Date.now(), saved.grounds) };
    return failure ? { status: 'error', ...failure } : { status: 'loading' };
  }, [saved, failure, contacts]);

  const value = useMemo(() => ({ state, ...actions }), [state, actions]);
  return <JournalContext.Provider value={value}>{children}</JournalContext.Provider>;
}
