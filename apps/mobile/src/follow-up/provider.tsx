import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import { AppState, ToastAndroid, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { firstName } from '../contacts/occasions';
import { useJournal } from '../journal/provider';
import { Button } from '../ui/button';
import { Text } from '../ui/text';
import { useTheme } from '../ui/theme';
import { type ReachedOut, shouldAsk, TOO_SOON_MS } from './follow-up';

type Note = (contactId: string, kind: ReachedOut['kind']) => void;
const FollowUpContext = createContext<Note>(() => undefined);

/** Call it when a call or message to someone has been started. */
export const useNoteReachedOut = (): Note => useContext(FollowUpContext);

/** Asks once, on coming back, whether you talked. Self-contained, so it can be taken out. */
export function FollowUpProvider({ children }: { children: ReactNode }) {
  const { state, setReachedOut } = useJournal();
  const [back, setBack] = useState(0);
  const on = state.status === 'ready' && state.prefs.askIfTalked;
  const note = useCallback<Note>(
    (contactId, kind) => {
      if (on) setReachedOut({ contactId, kind, at: Date.now() }).catch(() => console.warn('could not note who was called'));
    },
    [on, setReachedOut],
  );
  useEffect(() => {
    const app = AppState.addEventListener('change', (s) => setBack(s === 'active' ? Date.now() : 0));
    setBack(Date.now()); // the app may have been closed during the call
    return () => app.remove();
  }, []);

  const reached = state.status === 'ready' ? state.reachedOut : undefined;
  // Back at once means it didn't happen, so it isn't brought up later either.
  const cancelled = reached !== undefined && back > reached.at && back - reached.at < TOO_SOON_MS;
  useEffect(() => {
    if (cancelled) setReachedOut(undefined).catch(() => console.warn('could not forget a cancelled call'));
  }, [cancelled, setReachedOut]);
  const person = state.status === 'ready' && reached ? state.journal.people.get(reached.contactId) : undefined;
  // Judged by when they came back, so it can't pop up over the dialer as it opens.
  const ask = on && reached && back > reached.at && shouldAsk(reached, person, back) ? { reached, person } : undefined;
  return (
    <FollowUpContext.Provider value={note}>
      {children}
      {ask?.person ? <Ask key={ask.reached.at} reached={ask.reached} contact={ask.person.contact} /> : null}
    </FollowUpContext.Provider>
  );
}

function Ask({ reached, contact }: { reached: ReachedOut; contact: Parameters<typeof firstName>[0] }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { logTalk, setReachedOut, setPrefs } = useJournal();
  const [busy, setBusy] = useState(false);
  const [declined, setDeclined] = useState(false);
  const answer = async (work: () => Promise<void>) => {
    setBusy(true);
    try {
      await work();
      await setReachedOut(undefined);
    } catch {
      ToastAndroid.show("Couldn't save that", ToastAndroid.SHORT);
      setBusy(false);
    }
  };
  const name = firstName(contact);
  const quiet = { color: t.muted, background: 'transparent', disabled: busy };
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 12, paddingBottom: insets.bottom + 12 }}>
      <View accessibilityLiveRegion="polite" style={{ borderRadius: 28, backgroundColor: t.surface, borderWidth: 1, borderColor: t.line, padding: 18, gap: 12, elevation: 8 }}>
        <Text accessibilityRole="header" style={{ fontSize: 19, lineHeight: 25, fontWeight: '700' }}>
          {declined ? 'Keep asking after calls and messages?' : reached.kind === 'call' ? `Did you talk to ${name}?` : `Did you and ${name} message?`}
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {declined ? (
            <>
              <Button label="Keep asking" color={t.onAccent} background={t.accent} disabled={busy} onPress={() => void answer(async () => undefined)} />
              <Button label="Stop asking" {...quiet} onPress={() => void answer(() => setPrefs({ askIfTalked: false }))} />
            </>
          ) : (
            <>
              <Button label={reached.kind === 'call' ? 'Yes, we talked' : 'Yes'} color={t.onAccent} background={t.accent} disabled={busy} onPress={() => void answer(() => logTalk(contact, reached.kind, reached.at))} />
              <Button label="No" {...quiet} onPress={() => void answer(async () => undefined)} />
              <Button label="Stop asking" {...quiet} onPress={() => setDeclined(true)} />
            </>
          )}
        </View>
      </View>
    </View>
  );
}
