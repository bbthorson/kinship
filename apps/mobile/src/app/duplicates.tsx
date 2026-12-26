import { useRouter } from 'expo-router';
import { ActivityIndicator, FlatList, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Duplicates } from '../contacts/merge';
import { useContacts } from '../contacts/provider';
import { Avatar } from '../ui/avatar';
import { Button } from '../ui/button';
import { ContactsGate } from '../ui/contacts-gate';
import { Header } from '../ui/header';
import { Message } from '../ui/message';
import { Text } from '../ui/text';
import { useTheme } from '../ui/theme';
import { useDuplicates } from '../ui/use-duplicates';

function Group({ group }: { group: Duplicates }) {
  const t = useTheme();
  const router = useRouter();
  const { contacts, because, sameName } = group;
  const names = [...new Set(contacts.map((c) => c.displayName))].join(', ');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${names}. ${because}, ${contacts.length} contacts`}
      onPress={() => router.push({ pathname: '/merge', params: { ids: contacts.map((c) => c.id).join(','), ticked: sameName ? '1' : '0' } })}
      android_ripple={{ color: t.line }}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 14, borderRadius: 22, backgroundColor: t.surface, padding: 16, overflow: 'hidden' }}
    >
      <Avatar name={contacts[0]?.displayName ?? ''} uri={contacts.find((c) => c.thumbnail)?.thumbnail} size={48} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text numberOfLines={2} style={{ fontWeight: '600', lineHeight: 23 }}>{names}</Text>
        <Text style={{ color: t.muted, fontSize: 15 }}>{because} on {contacts.length} contacts</Text>
      </View>
    </Pressable>
  );
}

function List() {
  const t = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { state: contactsState } = useContacts();
  const found = useDuplicates();
  const canPick = contactsState.status === 'ready' && contactsState.index.length > 1;
  const sure = found?.filter((g) => g.sameName) ?? [];
  const unsure = found?.filter((g) => !g.sameName) ?? [];
  const rows: (Duplicates | string)[] = [...sure, ...(unsure.length > 0 ? ['Different names, so maybe different people', ...unsure] : [])];
  return (
    <View style={{ flex: 1, paddingTop: insets.top }}>
      <Header />
      {found === undefined ? (
        <ActivityIndicator style={{ flex: 1 }} color={t.accent} accessibilityLabel="Looking for duplicates" />
      ) : found.length === 0 ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: insets.bottom + 24 }}>
          <Message title="No duplicates" body="Nobody seems to be saved more than once." />
          {canPick ? (
            <Button label="Choose two contacts to merge" color={t.accent} background={t.surface} onPress={() => router.push('/merge-pick')} />
          ) : null}
        </View>
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(r) => (typeof r === 'string' ? r : r.contacts.map((c) => c.id).join())}
          contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 24, gap: 10 }}
          ListHeaderComponent={
            <View style={{ gap: 6, marginBottom: 8 }}>
              <Text accessibilityRole="header" style={{ fontSize: 30, lineHeight: 36, fontWeight: '700' }}>Duplicates</Text>
              <Text style={{ color: t.muted, lineHeight: 24 }}>These may be the same person. You'll see the result before anything is merged.</Text>
              {canPick ? (
                <Button label="Choose two contacts to merge" color={t.accent} background="transparent" style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }} onPress={() => router.push('/merge-pick')} />
              ) : null}
            </View>
          }
          renderItem={({ item }) => (typeof item === 'string' ? <Text accessibilityRole="header" style={{ fontWeight: '600', marginTop: 14 }}>{item}</Text> : <Group group={item} />)}
        />
      )}
    </View>
  );
}

export default function DuplicatesScreen() {
  return <ContactsGate>{() => <List />}</ContactsGate>;
}
