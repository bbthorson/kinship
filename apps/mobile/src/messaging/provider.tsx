import type { LinkedAccount } from '@kinship/core';
import { createContext, type ReactNode, useCallback, useContext, useMemo, useState } from 'react';
import { Linking, Modal, Pressable, ToastAndroid, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { isFollowing, lookUp } from '../accounts/api';
import { useAccount } from '../accounts/provider';
import { useNoteReachedOut } from '../follow-up/provider';
import type { Reachable } from '../journal/match';
import { useJournal } from '../journal/provider';
import { Text } from '../ui/text';
import { useTheme } from '../ui/theme';
import { type Channel, CHANNELS, international, type Recipient } from './channels';

/** Opens a conversation with someone, asking which app the first time. */
type Message = (contact: Reachable, number: string | undefined, options?: { choose?: boolean }) => Promise<void>;

const MessagingContext = createContext<Message | null>(null);

export function useMessage(): Message {
  const value = useContext(MessagingContext);
  if (!value) throw new Error('useMessage needs a MessagingProvider');
  return value;
}

const isInstalled = async (c: Channel): Promise<boolean> => !c.installedIf || (await Linking.canOpenURL(c.installedIf).catch(() => false));

const open = (url: string): Promise<boolean> =>
  Linking.openURL(url).then(
    () => true,
    () => {
      ToastAndroid.show("Couldn't open that app", ToastAndroid.SHORT);
      return false;
    },
  );

/** Adds what account-based channels need. Without a connection they're just not offered. */
async function withProfile(to: Recipient, account: LinkedAccount): Promise<Recipient> {
  try {
    const profile = await lookUp(account.did);
    const asksIfFollowing = profile?.associated?.germ?.showButtonTo === 'usersIFollow';
    return { ...to, profile, followsMe: asksIfFollowing && to.me ? await isFollowing(account.did, to.me) : false };
  } catch {
    return to;
  }
}

interface Option {
  channel: Channel;
  url: string;
  address: string | undefined;
}

const optionsFor = (channels: readonly Channel[], to: Recipient): Option[] =>
  channels.flatMap((channel) => {
    const url = channel.link(to);
    return url ? [{ channel, url, address: channel.address(to) }] : [];
  });

export function MessagingProvider({ children }: { children: ReactNode }) {
  const { state, setMessageWith } = useJournal();
  const { account: mine } = useAccount();
  const [asking, setAsking] = useState<{ contact: Reachable; options: Option[] }>();
  const note = useNoteReachedOut();
  const start = useCallback(async (contact: Reachable, url: string) => {
    if (await open(url)) note(contact.id, 'dm_thread');
  }, [note]);
  const people = state.status === 'ready' ? state.journal.people : undefined;
  const me = mine.status === 'signed-in' ? mine.did : undefined;

  const message = useCallback<Message>(
    async (contact, number, { choose = false } = {}) => {
      const person = people?.get(contact.id);
      const locale = Intl.DateTimeFormat().resolvedOptions().locale;
      const to: Recipient = { number, international: international(number, locale), account: person?.account, me };

      const usual = choose ? undefined : CHANNELS.find((c) => c.id === person?.messageWith);
      if (usual && (await isInstalled(usual))) {
        const url = usual.link(to) ?? (usual.usesAccount && to.account ? usual.link(await withProfile(to, to.account)) : undefined);
        if (url) return void start(contact, url);
      }

      const installed = await Promise.all(CHANNELS.map(async (c) => ((await isInstalled(c)) ? [c] : [])));
      const options = optionsFor(installed.flat(), to.account ? await withProfile(to, to.account) : to);
      const [first] = options;
      if (!first) return ToastAndroid.show('No app on this phone can message that number', ToastAndroid.SHORT);
      if (options.length === 1 && !choose) return void start(contact, first.url);
      setAsking({ contact, options });
    },
    [people, me, start],
  );

  const pick = ({ channel, url }: Option) => {
    if (!asking) return;
    setAsking(undefined);
    void start(asking.contact, url);
    if (people) setMessageWith(asking.contact, channel.id).catch(() => console.warn('could not remember the messaging app'));
  };

  return (
    <MessagingContext.Provider value={message}>
      {children}
      <Modal visible={asking !== undefined} transparent animationType="slide" onRequestClose={() => setAsking(undefined)}>
        {asking ? <Chooser name={asking.contact.displayName} options={asking.options} onPick={pick} onClose={() => setAsking(undefined)} /> : null}
      </Modal>
    </MessagingContext.Provider>
  );
}

function Chooser({ name, options, onPick, onClose }: { name: string; options: Option[]; onPick: (o: Option) => void; onClose: () => void }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, justifyContent: 'flex-end' }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={{ flex: 1, backgroundColor: '#00000080' }} />
      <View style={{ backgroundColor: t.background, borderTopLeftRadius: 28, borderTopRightRadius: 28, marginTop: -28, paddingTop: 24, paddingHorizontal: 20, paddingBottom: insets.bottom + 20, gap: 8 }}>
        <Text accessibilityRole="header" style={{ fontSize: 21, fontWeight: '700' }}>Message {name}</Text>
        <Text style={{ color: t.muted, fontSize: 15, lineHeight: 21, marginBottom: 6 }}>Kinship will use the app you pick next time too. You can change it on their page.</Text>
        {options.map((o) => (
          <Pressable
            key={o.channel.id}
            accessibilityRole="button"
            onPress={() => onPick(o)}
            style={({ pressed }) => ({ minHeight: 60, justifyContent: 'center', borderRadius: 20, backgroundColor: t.surface, paddingHorizontal: 18, paddingVertical: 8, opacity: pressed ? 0.75 : 1 })}
          >
            <Text style={{ fontWeight: '600' }}>{o.channel.label}</Text>
            {o.address ? <Text style={{ color: t.muted, fontSize: 15 }}>{o.address}</Text> : null}
          </Pressable>
        ))}
      </View>
    </View>
  );
}
