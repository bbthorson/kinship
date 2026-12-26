import { useState } from 'react';
import { Pressable, ScrollView, ToastAndroid, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { accountKey } from '../contacts/sources';
import { describeCopy } from '../contacts/stored';
import { useJournal } from '../journal/provider';
import { ContactsGate } from '../ui/contacts-gate';
import { Header } from '../ui/header';
import { Icon } from '../ui/icon';
import { Text } from '../ui/text';
import { useTheme } from '../ui/theme';
import type { ShownContacts } from '../ui/use-shown';

function Sources({ members, hidden }: ShownContacts) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { state: journal, setAccountHidden } = useJournal();
  const [busy, setBusy] = useState(false);
  const off = journal.status === 'ready' ? journal.hiddenAccounts : [];
  const shown = members.filter((m) => !off.includes(accountKey(m)));

  const toggle = async (key: string, hide: boolean) => {
    setBusy(true);
    await setAccountHidden(key, hide).catch(() => ToastAndroid.show("Couldn't save that. Try again.", ToastAndroid.SHORT));
    setBusy(false);
  };
  return (
    <View style={{ flex: 1, paddingTop: insets.top }}>
      <Header />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 24, gap: 10 }}>
        <Text accessibilityRole="header" style={{ fontSize: 30, lineHeight: 36, fontWeight: '700' }}>Accounts on this phone</Text>
        <Text style={{ color: t.muted, lineHeight: 24, marginBottom: 6 }}>Untick an account to leave its contacts out of Kinship. They stay on your phone.</Text>
        {[...members].sort((a, b) => b.contacts.length - a.contacts.length).map((m) => {
          const key = accountKey(m);
          const on = shown.includes(m);
          const name = describeCopy({ accountType: m.type, accountName: m.name, label: m.label });
          const last = on && shown.length === 1;
          const count = `${m.contacts.length.toLocaleString()} ${m.contacts.length === 1 ? 'contact' : 'contacts'}`;
          return (
            <Pressable
              key={key}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on, disabled: busy || last || journal.status !== 'ready' }}
              accessibilityLabel={`${name}, ${count}`}
              disabled={busy || last || journal.status !== 'ready'}
              onPress={() => void toggle(key, on)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 14, borderRadius: 22, backgroundColor: t.surface, padding: 16 }}
            >
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '600', lineHeight: 23 }}>{name}</Text>
                <Text style={{ color: t.muted, fontSize: 15 }}>{count}{last ? '. One account has to stay.' : ''}</Text>
              </View>
              <View style={{ width: 28, height: 28, borderRadius: 10, alignItems: 'center', justifyContent: 'center', borderWidth: on ? 0 : 2, borderColor: t.muted, backgroundColor: on ? t.accent : 'transparent', opacity: last ? 0.5 : 1 }}>
                {on ? <Icon name="check" color={t.onAccent} size={18} /> : null}
              </View>
            </Pressable>
          );
        })}
        <Text accessibilityLiveRegion="polite" style={{ color: t.muted, fontSize: 15, lineHeight: 22, paddingHorizontal: 4 }}>
          {hidden > 0 ? `${hidden.toLocaleString()} ${hidden === 1 ? 'contact is' : 'contacts are'} hidden. ` : ''}People in your rings always stay, and so does anyone who is also in an account you show.
        </Text>
      </ScrollView>
    </View>
  );
}

export default function SourcesScreen() {
  return <ContactsGate>{(ready) => <Sources {...ready} />}</ContactsGate>;
}
