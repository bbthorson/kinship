import { useRouter } from 'expo-router';
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { BackHandler, KeyboardAvoidingView, Pressable, ScrollView, ToastAndroid, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { likelyClosest } from '../contacts/closest';
import { mainNumber } from '../contacts/format';
import type { ContactSummary } from '../contacts/model';
import { type IndexedContact, search } from '../contacts/search';
import { useJournal } from '../journal/provider';
import { FIRST_RING, FIRST_RING_SIZE } from '../journal/setup';
import { Avatar } from './avatar';
import { Bloom } from './bloom';
import { Button } from './button';
import { ContactsGate } from './contacts-gate';
import { TextField } from './field';
import { Text } from './text';
import { useTheme } from './theme';

const OFFERED = 12;
const FOUND = 8;

/** The first run: hello, access to contacts, and who's closest. */
export function Welcome() {
  const [started, setStarted] = useState(false);
  useEffect(() => {
    if (!started) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      setStarted(false);
      return true;
    });
    return () => back.remove();
  }, [started]);
  return started ? <ContactsGate>{({ index }) => <Closest index={index} />}</ContactsGate> : <Hello onStart={() => setStarted(true)} />;
}

function Page({ children, footer }: { children: ReactNode; footer: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, paddingTop: insets.top }}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 24, paddingTop: 24, paddingBottom: 16, gap: 20 }}>
        {children}
      </ScrollView>
      <View style={{ paddingHorizontal: 24, paddingTop: 12, paddingBottom: insets.bottom + 16, gap: 4 }}>{footer}</View>
    </KeyboardAvoidingView>
  );
}

function Hello({ onStart }: { onStart: () => void }) {
  const t = useTheme();
  const router = useRouter();
  return (
    <Page
      footer={
        <>
          <Button label="Get started" color={t.onAccent} background={t.accent} style={{ minHeight: 56 }} onPress={onStart} />
          <Button label="Restore a backup" color={t.accent} background="transparent" onPress={() => router.push({ pathname: '/backup', params: { only: 'restore' } })} />
        </>
      }
    >
      <View style={{ flex: 1, justifyContent: 'center', gap: 20 }}>
        <View style={{ marginLeft: -14 }}>
          <Bloom size={168} />
        </View>
        <Text accessibilityRole="header" style={{ fontSize: 42, lineHeight: 46, fontWeight: '700' }}>Your contacts, closer</Text>
        <Text style={{ fontSize: 19, lineHeight: 28 }}>Call and message your people, remember what matters to them, and see who you haven't talked to in a while.</Text>
        <Text style={{ color: t.muted, fontSize: 16, lineHeight: 23 }}>No account needed. What you add is locked on this phone.</Text>
      </View>
    </Page>
  );
}

function Closest({ index }: { index: IndexedContact[] }) {
  const t = useTheme();
  const { setRing, finishWelcome } = useJournal();
  const [picks, setPicks] = useState<ContactSummary[]>([]);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);

  const offered = useMemo(() => likelyClosest(index.map((i) => i.contact), OFFERED), [index]);
  const typed = query.trim() !== '';
  const shown = typed ? search(index, query).slice(0, FOUND) : [...picks.filter((p) => !offered.some((o) => o.id === p.id)), ...offered];
  const isPicked = (c: ContactSummary) => picks.some((p) => p.id === c.id);
  const full = picks.length >= FIRST_RING_SIZE;

  const toggle = (c: ContactSummary) => {
    setPicks((prev) => (prev.some((p) => p.id === c.id) ? prev.filter((p) => p.id !== c.id) : prev.length < FIRST_RING_SIZE ? [...prev, c] : prev));
    setQuery('');
  };
  const finish = async (chosen: ContactSummary[]) => {
    setBusy(true);
    try {
      for (const c of chosen) await setRing(c, FIRST_RING);
      await finishWelcome();
    } catch {
      ToastAndroid.show("Couldn't save that. Try again.", ToastAndroid.SHORT);
      setBusy(false);
    }
  };

  return (
    <Page
      footer={
        <>
          <Button label="Done" color={t.onAccent} background={t.accent} disabled={busy || picks.length === 0} style={{ minHeight: 56 }} onPress={() => void finish(picks)} />
          {/* Gone once someone is picked, so it can't throw picks away. Its space stays. */}
          <View style={{ minHeight: 48 }}>
            {picks.length === 0 ? <Button label="Skip for now" color={t.accent} background="transparent" disabled={busy} onPress={() => void finish([])} /> : null}
          </View>
        </>
      }
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Text accessibilityRole="header" style={{ flex: 1, fontSize: 30, lineHeight: 35, fontWeight: '700' }}>Who are you closest to?</Text>
        <Bloom size={96} filled={picks.length} />
      </View>
      <Text accessibilityLiveRegion="polite" style={{ color: t.muted, fontSize: 16, lineHeight: 23, marginTop: -8 }}>
        {full ? "That's five. To add someone else, tap one of them first." : picks.length > 0 ? `${picks.length} of ${FIRST_RING_SIZE} picked.` : `Pick up to ${FIRST_RING_SIZE}. The home screen will suggest saying hello when it's been a while. Only you can see this.`}
      </Text>
      <TextField label="Search your contacts" background={t.surface} value={query} onChangeText={setQuery} />
      {typed ? (
        <View>
          {shown.map((c) => (
            <Pressable
              key={c.id}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: isPicked(c), disabled: full && !isPicked(c) }}
              accessibilityLabel={c.displayName}
              disabled={full && !isPicked(c)}
              onPress={() => toggle(c)}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 60, opacity: pressed ? 0.6 : full && !isPicked(c) ? 0.4 : 1 })}
            >
              <Avatar name={c.displayName} uri={c.thumbnail} size={44} />
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={{ fontWeight: '500' }}>{c.displayName}</Text>
                <Text numberOfLines={1} style={{ color: t.muted, fontSize: 15 }}>{isPicked(c) ? 'Picked' : (mainNumber(c.phones) ?? 'No number')}</Text>
              </View>
            </Pressable>
          ))}
          {shown.length === 0 ? <Text style={{ color: t.muted }}>Nobody by that name.</Text> : null}
        </View>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 16, marginHorizontal: -6 }}>
          {shown.map((c) => {
            const picked = isPicked(c);
            return (
              <Pressable
                key={c.id}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: picked, disabled: full && !picked }}
                accessibilityLabel={c.displayName}
                disabled={full && !picked}
                onPress={() => toggle(c)}
                style={({ pressed }) => ({ width: '33.33%', alignItems: 'center', gap: 6, paddingHorizontal: 4, opacity: pressed ? 0.6 : full && !picked ? 0.4 : 1 })}
              >
                <View style={{ padding: 4, borderRadius: 46, borderWidth: 3, borderColor: picked ? t.accent : 'transparent' }}>
                  <Avatar name={c.displayName} uri={c.thumbnail} size={72} />
                </View>
                <Text numberOfLines={2} style={{ fontSize: 15, lineHeight: 19, textAlign: 'center', fontWeight: picked ? '700' : '500' }}>{c.displayName}</Text>
              </Pressable>
            );
          })}
        </View>
      )}
    </Page>
  );
}
