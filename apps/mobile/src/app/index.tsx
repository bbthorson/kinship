import { useRouter } from 'expo-router';
import { memo, useCallback, useDeferredValue, useMemo, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, SectionList, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ContactSummary } from '../contacts/model';
import { useContacts } from '../contacts/provider';
import { search } from '../contacts/search';
import { toSections } from '../contacts/sections';
import { Avatar } from '../ui/avatar';
import { Message } from '../ui/message';
import { useTheme } from '../ui/theme';

const Row = memo(function Row({ contact, onOpen }: { contact: ContactSummary; onOpen: (id: string) => void }) {
  const t = useTheme();
  const company = contact.company !== contact.displayName ? contact.company : undefined;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={company ? `${contact.displayName}, ${company}` : contact.displayName}
      onPress={() => onOpen(contact.id)}
      android_ripple={{ color: t.line }}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 16, paddingVertical: 8, minHeight: 60 }}
    >
      <Avatar name={contact.displayName} uri={contact.thumbnail} size={44} />
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={{ color: t.text, fontSize: 17 }}>{contact.displayName}</Text>
        {company ? <Text numberOfLines={1} style={{ color: t.muted, fontSize: 14 }}>{company}</Text> : null}
      </View>
    </Pressable>
  );
});

export default function ContactList() {
  const t = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { state, requestPermission, reload } = useContacts();
  const [query, setQuery] = useState('');
  const deferred = useDeferredValue(query);
  const searching = deferred.trim() !== '';

  const index = state.status === 'ready' ? state.index : null;
  const sections = useMemo(() => {
    if (!index) return [];
    if (!searching) return toSections(index);
    const data = search(index, deferred);
    return data.length > 0 ? [{ title: '', data }] : [];
  }, [index, searching, deferred]);

  const open = useCallback((id: string) => router.push({ pathname: '/contact/[id]', params: { id } }), [router]);

  if (state.status === 'loading') return <ActivityIndicator style={{ flex: 1 }} color={t.accent} accessibilityLabel="Loading contacts" />;
  if (state.status === 'error') {
    return <Message title="Couldn't load your contacts" body="Android didn't return them. They're still on your phone." action={{ label: 'Try again', onPress: () => void reload() }} />;
  }
  if (state.status === 'needs-permission') {
    return state.canAsk ? (
      <Message
        title="See your contacts here"
        body="Kinship shows the contacts already on this phone. This version can only read them. It can't change or delete anything, and they stay on your phone."
        action={{ label: 'Allow contacts', onPress: () => void requestPermission() }}
      />
    ) : (
      <Message
        title="Contacts access is off"
        body="To turn it on, open Settings, then Permissions, then Contacts."
        action={{ label: 'Open settings', onPress: () => void Linking.openSettings() }}
      />
    );
  }

  const total = state.index.length;
  return (
    <View style={{ flex: 1 }}>
      <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={`Search ${total} ${total === 1 ? 'contact' : 'contacts'}`}
          placeholderTextColor={t.muted}
          accessibilityLabel="Search contacts"
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
          style={{ backgroundColor: t.surface, color: t.text, borderRadius: 24, paddingHorizontal: 20, minHeight: 48, fontSize: 16 }}
        />
      </View>
      <SectionList
        sections={sections}
        // A favourite is also listed under its letter.
        keyExtractor={(c) => c.id}
        renderItem={({ item }) => <Row contact={item} onOpen={open} />}
        renderSectionHeader={({ section }) =>
          section.title ? (
            <Text accessibilityRole="header" style={{ color: t.accent, backgroundColor: t.background, fontSize: 14, fontWeight: '600', paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4 }}>
              {section.title}
            </Text>
          ) : null
        }
        stickySectionHeadersEnabled
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        initialNumToRender={14}
        contentContainerStyle={{ paddingBottom: insets.bottom + 16 }}
        ListEmptyComponent={
          <Text style={{ color: t.muted, fontSize: 16, padding: 24 }}>
            {searching ? `No contacts match "${deferred.trim()}".` : 'There are no contacts on this phone yet.'}
          </Text>
        }
        ListFooterComponent={
          state.unreadable > 0 && !searching ? (
            <Text style={{ color: t.muted, fontSize: 14, padding: 16 }}>
              {state.unreadable === 1 ? "1 contact couldn't be read and isn't shown." : `${state.unreadable} contacts couldn't be read and aren't shown.`}
            </Text>
          ) : undefined
        }
      />
    </View>
  );
}
