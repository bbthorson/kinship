import { Link } from 'expo-router';
import { Pressable, ScrollView, Switch, ToastAndroid, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { accountKey } from '../contacts/sources';
import { useContacts } from '../contacts/provider';
import { useJournal } from '../journal/provider';
import type { Prefs } from '../journal/store';
import { Header } from '../ui/header';
import { Text } from '../ui/text';
import { useTheme } from '../ui/theme';

const SWITCHES: readonly { key: keyof Prefs; title: string; note: string }[] = [
  { key: 'askIfTalked', title: 'Ask if you talked', note: 'After a call or message you start here, for people in your rings.' },
  { key: 'showPosts', title: 'Recent Bluesky posts', note: 'On the page of anyone with a linked account. Opening their page asks Bluesky for their public posts.' },
];

export default function SettingsScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { state: contacts } = useContacts();
  const { state: journal, setPrefs } = useJournal();
  const members = contacts.status === 'ready' ? contacts.members : [];
  const off = journal.status === 'ready' ? members.filter((m) => journal.hiddenAccounts.includes(accountKey(m))).length : 0;
  const card = { borderRadius: 22, backgroundColor: t.surface, padding: 16, gap: 2 } as const;
  return (
    <View style={{ flex: 1, paddingTop: insets.top }}>
      <Header />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 24, gap: 10 }}>
        <Text accessibilityRole="header" style={{ fontSize: 30, lineHeight: 36, fontWeight: '700', marginBottom: 6 }}>Settings</Text>
        {journal.status === 'error' ? <Text style={{ color: t.muted, lineHeight: 24 }}>Kinship can't open what it saved, so these can't be changed. Open Backup to see why.</Text> : null}
        {members.length > 1 ? (
          <Link href="/sources" asChild>
            <Pressable accessibilityRole="button" style={card}>
              <Text style={{ fontWeight: '600', lineHeight: 23 }}>Accounts on this phone</Text>
              <Text style={{ color: t.muted, fontSize: 15 }}>{off === 0 ? `Showing contacts from all ${members.length}` : `Showing ${members.length - off} of ${members.length}`}</Text>
            </Pressable>
          </Link>
        ) : null}
        {journal.status === 'ready'
          ? SWITCHES.map(({ key, title, note }) => (
              <View key={key} style={{ ...card, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ fontWeight: '600', lineHeight: 23 }}>{title}</Text>
                  <Text style={{ color: t.muted, fontSize: 15, lineHeight: 21 }}>{note}</Text>
                </View>
                <Switch
                  accessibilityLabel={title}
                  value={journal.prefs[key]}
                  onValueChange={(on) => void setPrefs({ [key]: on }).catch(() => ToastAndroid.show("Couldn't save that", ToastAndroid.SHORT))}
                  trackColor={{ true: t.accent, false: t.line }}
                  thumbColor={journal.prefs[key] ? t.onAccent : t.muted}
                />
              </View>
            ))
          : null}
      </ScrollView>
    </View>
  );
}
