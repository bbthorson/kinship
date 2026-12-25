import { addContactsChangeListener, getPermissionsAsync, requestPermissionsAsync } from 'expo-contacts';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { loadSummaries } from './native';
import { type IndexedContact, indexContacts } from './search';

export interface ReadyContacts {
  status: 'ready';
  index: IndexedContact[];
  unreadable: number;
  datesSkipped: number;
}

type State =
  | { status: 'loading' }
  | { status: 'needs-permission'; canAsk: boolean }
  | { status: 'error' }
  | ReadyContacts;

interface ContactsValue {
  state: State;
  /** Goes up whenever the phone's contacts may have changed. */
  revision: number;
  requestPermission: () => Promise<void>;
  reload: () => Promise<void>;
}

const ContactsContext = createContext<ContactsValue | null>(null);

export function useContacts(): ContactsValue {
  const value = useContext(ContactsContext);
  if (!value) throw new Error('useContacts needs a ContactsProvider');
  return value;
}

const CHANGE_DEBOUNCE_MS = 500;

export function ContactsProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>({ status: 'loading' });
  const [revision, setRevision] = useState(0);
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const run = ++latest.current;
    let next: State;
    try {
      const permission = await getPermissionsAsync();
      if (permission.granted) {
        const { contacts, unreadable, datesSkipped } = await loadSummaries();
        next = { status: 'ready', index: indexContacts(contacts), unreadable, datesSkipped };
      } else next = { status: 'needs-permission', canAsk: permission.canAskAgain };
    } catch (err) {
      // The error's name only: a message could quote a contact.
      console.warn('could not load contacts', err instanceof Error ? err.name : 'unknown');
      next = { status: 'error' };
    }
    if (run !== latest.current) return; // a newer load has started
    // Keep showing the list if a background refresh fails.
    setState((prev) => (next.status === 'error' && prev.status === 'ready' ? prev : next));
    setRevision((r) => r + 1);
  }, []);

  const requestPermission = useCallback(async () => {
    await requestPermissionsAsync();
    await reload();
  }, [reload]);

  useEffect(() => {
    void reload();
    // Edits made in another contacts app, or permission granted in Settings.
    const app = AppState.addEventListener('change', (s) => {
      if (s === 'active') void reload();
    });
    return () => app.remove();
  }, [reload]);

  // Android refuses to watch contacts until the permission is granted.
  const granted = state.status === 'ready';
  useEffect(() => {
    if (!granted) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const changes = addContactsChangeListener(() => {
      clearTimeout(timer); // one edit can send several events
      timer = setTimeout(() => void reload(), CHANGE_DEBOUNCE_MS);
    });
    return () => {
      clearTimeout(timer);
      changes.remove();
    };
  }, [granted, reload]);

  const value = useMemo(() => ({ state, revision, requestPermission, reload }), [state, revision, requestPermission, reload]);
  return <ContactsContext.Provider value={value}>{children}</ContactsContext.Provider>;
}
