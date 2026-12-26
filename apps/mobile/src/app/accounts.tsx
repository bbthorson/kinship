import { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, ScrollView, ToastAndroid, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { normalizeHandle, type Profile, ServiceError } from '../accounts/api';
import { type Found, pairAccounts } from '../accounts/pair';
import { useAccount } from '../accounts/provider';
import { SOURCES } from '../accounts/sources';
import { mainNumber } from '../contacts/format';
import type { ContactSummary } from '../contacts/model';
import { search } from '../contacts/search';
import { useJournal } from '../journal/provider';
import { Avatar } from '../ui/avatar';
import { Button } from '../ui/button';
import { ContactsGate } from '../ui/contacts-gate';
import { TextField } from '../ui/field';
import { Header } from '../ui/header';
import { Text } from '../ui/text';
import { useTheme } from '../ui/theme';
import type { ShownContacts } from '../ui/use-shown';

const CHOICES = 5;

function SignIn() {
  const t = useTheme();
  const { signIn } = useAccount();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const submit = async () => {
    const handle = normalizeHandle(typed);
    if (!handle) return setProblem("That doesn't look like a handle.");
    setBusy(true);
    setProblem(undefined);
    try {
      await signIn(handle);
    } catch (err) {
      console.warn('sign-in failed', err instanceof Error ? err.name : 'unknown');
      setProblem("Couldn't sign in. Check the handle and your connection, then try again.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Text style={{ color: t.muted, fontSize: 16, lineHeight: 23 }}>
        Sign in to see which of your contacts are on Bluesky. Kinship reads the matches Find Friends already made for you and the people you follow, and compares names on this phone. It doesn't upload your contacts, and it can't post or change anything on your account.
      </Text>
      <TextField label="Your handle, like name.bsky.social" value={typed} onChangeText={setTyped} background={t.surface} returnKeyType="go" onSubmitEditing={() => void submit()} />
      <Button label={busy ? 'Signing in…' : 'Sign in'} color={t.onAccent} background={t.accent} disabled={busy || !typed.trim()} onPress={() => void submit()} />
      <Text style={{ color: t.muted, fontSize: 15, lineHeight: 21 }}>You'll sign in on your account's own page. Kinship never sees your password.</Text>
      {problem ? <Text accessibilityLiveRegion="polite" style={{ lineHeight: 24, fontWeight: '500' }}>{problem}</Text> : null}
    </>
  );
}

function Card({ profile, children }: { profile: Profile; children: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ borderRadius: 24, backgroundColor: t.surface, padding: 16, gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <Avatar name={profile.displayName || profile.handle} uri={profile.avatar} size={52} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: '600' }}>{profile.displayName || profile.handle}</Text>
          <Text style={{ color: t.muted, fontSize: 15 }}>@{profile.handle}</Text>
        </View>
      </View>
      {children}
    </View>
  );
}

function People({ index }: ShownContacts) {
  const t = useTheme();
  const { account, as, signOut } = useAccount();
  const { state, setAccount, dismissAccount, markAccountsSeen } = useJournal();
  const [found, setFound] = useState<Found[]>();
  const [problems, setProblems] = useState<string[]>([]);
  const [choosing, setChoosing] = useState<string>();
  const [query, setQuery] = useState('');
  const did = account.status === 'signed-in' ? account.did : undefined;

  const load = useCallback(async () => {
    setFound(undefined);
    // Each source on its own, so one failing doesn't hide the others.
    const results = await Promise.all(
      SOURCES.map(async (s) => {
        try {
          return { found: { knownContacts: s.knownContacts, profiles: await as(s.list) } };
        } catch (err) {
          const why = err instanceof ServiceError ? ` (${err.message})` : '';
          return { problem: `Couldn't get ${s.label}${why}.` };
        }
      }),
    );
    const all = results.flatMap((r) => r.found ?? []);
    setFound(all);
    markAccountsSeen(all.filter((f) => f.knownContacts).flatMap((f) => f.profiles.map((p) => p.did))).catch(() => console.warn('could not remember which accounts were shown'));
    setProblems(results.flatMap((r) => r.problem ?? []));
  }, [as, markAccountsSeen]);
  useEffect(() => {
    if (did) void load();
  }, [did, load]);

  const contacts = useMemo(() => index.map((i) => i.contact), [index]);
  const pairing = useMemo(() => {
    if (!found || state.status !== 'ready') return undefined;
    const linked = [...state.journal.people.values()].filter((p) => p.account);
    return pairAccounts(found, contacts, {
      dids: new Set([...linked.flatMap((p) => p.account?.did ?? []), ...state.dismissedAccounts, ...(did ? [did] : [])]),
      contactIds: new Set(linked.map((p) => p.contact.id)),
    });
  }, [found, contacts, state, did]);

  const save = (work: () => Promise<void>) => void work().catch(() => ToastAndroid.show("Couldn't save that", ToastAndroid.SHORT));
  const link = (contact: ContactSummary, p: Profile) =>
    save(async () => {
      await setAccount(contact, { did: p.did, handle: p.handle });
      setChoosing(undefined);
      setQuery('');
    });

  if (account.status !== 'signed-in') return null;
  const heading = { fontSize: 19, fontWeight: '600', marginTop: 8 } as const;
  const muted = { color: t.muted, fontSize: 16, lineHeight: 23 } as const;
  const yes = { color: t.onAccent, background: t.accent };
  const no = { color: t.muted, background: 'transparent' };
  const row = { flexDirection: 'row', flexWrap: 'wrap', gap: 8 } as const;
  return (
    <>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={muted}>Signed in as @{account.handle}</Text>
        <Button label="Sign out" {...no} color={t.accent} style={{ paddingHorizontal: 0 }} onPress={() => save(signOut)} />
      </View>
      {state.status === 'error' ? <Text style={muted}>Kinship can't open your rings and notes, so it can't save links. Open Backup to see why.</Text> : null}
      {!pairing && state.status !== 'error' ? <ActivityIndicator style={{ marginTop: 40 }} color={t.accent} accessibilityLabel="Looking for people" /> : null}
      {problems.length > 0 ? (
        <View accessibilityLiveRegion="polite" style={{ gap: 4, alignItems: 'flex-start' }}>
          {problems.map((p) => <Text key={p} style={{ lineHeight: 24 }}>{p}</Text>)}
          <Button label="Try again" color={t.accent} background="transparent" style={{ paddingHorizontal: 0 }} onPress={() => void load()} />
        </View>
      ) : null}
      {pairing && pairing.pairs.length + pairing.unpaired.length === 0 && problems.length === 0 ? (
        <Text style={muted}>Nobody new to link. You can also link someone from their contact page.</Text>
      ) : null}
      {pairing && pairing.pairs.length > 0 ? <Text accessibilityRole="header" style={heading}>Same person?</Text> : null}
      {pairing?.pairs.map(({ profile, contact }) => (
        <Card key={profile.did} profile={profile}>
          <Text style={{ lineHeight: 24 }}>Matches the name of your contact {contact.displayName}{contact.company && contact.company !== contact.displayName ? `, ${contact.company}` : ''}.</Text>
          <View style={row}>
            <Button label="Yes, link" name={`Link ${contact.displayName} to ${profile.handle}`} {...yes} onPress={() => link(contact, profile)} />
            <Button label="No" name={`${profile.handle} is not ${contact.displayName}`} {...no} onPress={() => save(() => dismissAccount(profile.did))} />
          </View>
        </Card>
      ))}
      {pairing && pairing.unpaired.length > 0 ? (
        <View style={{ gap: 4 }}>
          <Text accessibilityRole="header" style={heading}>Who are they?</Text>
          <Text style={muted}>Bluesky matched them by phone number, but doesn't say which contact it is.</Text>
        </View>
      ) : null}
      {pairing?.unpaired.map((profile) => (
        <Card key={profile.did} profile={profile}>
          {choosing === profile.did ? (
            <View style={{ gap: 4 }}>
              <TextField label="Search your contacts" value={query} onChangeText={setQuery} background={t.background} autoFocus />
              {(query.trim() ? search(index, query).slice(0, CHOICES) : []).map((c) => (
                <Button key={c.id} label={[c.displayName, mainNumber(c.phones)].filter(Boolean).join(' · ')} name={`Link ${c.displayName} to ${profile.handle}`} color={t.accent} background="transparent" style={{ justifyContent: 'flex-start', paddingHorizontal: 4 }} onPress={() => link(c, profile)} />
              ))}
              <Button label="Cancel" {...no} style={{ alignSelf: 'flex-start', paddingHorizontal: 4 }} onPress={() => setChoosing(undefined)} />
            </View>
          ) : (
            <View style={row}>
              <Button label="Choose contact" name={`Choose the contact for ${profile.handle}`} {...yes} onPress={() => (setQuery(''), setChoosing(profile.did))} />
              <Button label="Skip" name={`Skip ${profile.handle}`} {...no} onPress={() => save(() => dismissAccount(profile.did))} />
            </View>
          )}
        </Card>
      ))}
    </>
  );
}

export default function AccountsScreen() {
  const insets = useSafeAreaInsets();
  const { account } = useAccount();
  return (
    <View style={{ flex: 1, paddingTop: insets.top }}>
      <Header />
      <ContactsGate>
        {(ready) => (
          <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 32, gap: 14 }}>
              <Text accessibilityRole="header" style={{ fontSize: 30, fontWeight: '700' }}>Bluesky</Text>
              {account.status === 'signed-out' ? <SignIn /> : <People {...ready} />}
            </ScrollView>
          </KeyboardAvoidingView>
        )}
      </ContactsGate>
    </View>
  );
}
