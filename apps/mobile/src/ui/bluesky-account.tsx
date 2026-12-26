import { useState } from 'react';
import { ToastAndroid, View } from 'react-native';
import { lookUp, normalizeHandle, type Profile } from '../accounts/api';
import type { Reachable } from '../journal/match';
import { useJournal } from '../journal/provider';
import { Avatar } from './avatar';
import { Button, LinkButton } from './button';
import { TextField } from './field';
import { RecentPosts } from './recent-posts';
import { Text } from './text';
import { useTheme } from './theme';

/** The Bluesky account linked to a contact, or a way to link one. Needs no sign-in. */
export function BlueskyAccount({ contact }: { contact: Reachable }) {
  const t = useTheme();
  const { state, setAccount } = useJournal();
  const [typed, setTyped] = useState<string>();
  const [found, setFound] = useState<Profile>();
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);
  if (state.status !== 'ready') return null;
  const linked = state.journal.people.get(contact.id)?.account;

  const close = () => {
    setTyped(undefined);
    setFound(undefined);
    setProblem(undefined);
  };
  const run = async (work: () => Promise<void>, failed: string) => {
    setBusy(true);
    setProblem(undefined);
    try {
      await work();
    } catch {
      setProblem(failed);
    } finally {
      setBusy(false);
    }
  };
  const find = () =>
    void run(async () => {
      const handle = normalizeHandle(typed ?? '');
      const profile = handle ? await lookUp(handle) : undefined;
      if (profile) setFound(profile);
      else setProblem('No account has that handle.');
    }, "Couldn't reach Bluesky. Try again when you're online.");

  const quiet = { color: t.muted, background: 'transparent' };
  const main = { color: t.onAccent, background: t.accent, disabled: busy };
  const row = { flexDirection: 'row', flexWrap: 'wrap', gap: 8 } as const;
  return (
    <View style={{ borderRadius: 22, backgroundColor: t.surface, padding: 16, gap: 12, marginTop: 10 }}>
      <Text style={{ fontWeight: '600' }}>Bluesky</Text>
      {linked ? (
        <>
          <Text selectable>@{linked.handle}</Text>
          <RecentPosts did={linked.did} name={contact.displayName} />
          <View style={row}>
            <LinkButton label="Open profile" name={`Open ${contact.displayName} on Bluesky`} url={`https://bsky.app/profile/${linked.did}`} color={t.text} background={t.background} />
            <Button
              label="Unlink"
              {...quiet}
              disabled={busy}
              onPress={() => void setAccount(contact, undefined).catch(() => ToastAndroid.show("Couldn't save that", ToastAndroid.SHORT))}
            />
          </View>
        </>
      ) : typed === undefined ? (
        <Button label="Link their account" color={t.accent} background="transparent" style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }} onPress={() => setTyped('')} />
      ) : found ? (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <Avatar name={found.displayName || found.handle} uri={found.avatar} size={48} />
            <View style={{ flex: 1 }}>
              {found.displayName ? <Text style={{ fontWeight: '500' }}>{found.displayName}</Text> : null}
              <Text style={{ color: t.muted, fontSize: 15 }}>@{found.handle}</Text>
            </View>
          </View>
          <View style={row}>
            <Button label="That's them" {...main} onPress={() => void run(async () => (await setAccount(contact, { did: found.did, handle: found.handle }), close()), "Couldn't save that.")} />
            <Button label="Not them" {...quiet} onPress={() => setFound(undefined)} />
          </View>
        </>
      ) : (
        <>
          <TextField label="Their handle, like name.bsky.social" value={typed} onChangeText={setTyped} background={t.background} autoFocus returnKeyType="search" onSubmitEditing={find} />
          <View style={row}>
            <Button label="Find" {...main} disabled={busy || !typed.trim()} onPress={find} />
            <Button label="Cancel" {...quiet} onPress={close} />
          </View>
        </>
      )}
      {problem ? <Text accessibilityLiveRegion="polite" style={{ lineHeight: 24 }}>{problem}</Text> : null}
    </View>
  );
}
