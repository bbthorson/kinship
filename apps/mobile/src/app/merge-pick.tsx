import { useLocalSearchParams, useRouter } from 'expo-router';
import { useDeferredValue, useMemo, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Pressable, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ContactSummary } from '../contacts/model';
import { search } from '../contacts/search';
import { Avatar } from '../ui/avatar';
import { Button } from '../ui/button';
import { ContactsGate } from '../ui/contacts-gate';
import { Header } from '../ui/header';
import { Icon } from '../ui/icon';
import { Text } from '../ui/text';
import { useTheme } from '../ui/theme';
import type { ShownContacts } from '../ui/use-shown';

function secondary(c: ContactSummary): string | undefined {
  const detail = c.company !== c.displayName ? c.company : undefined;
  return detail ?? (c.phones.find((p) => p.number)?.number !== c.displayName ? c.phones.find((p) => p.number)?.number : undefined) ?? (c.emails.find((e) => e.address)?.address !== c.displayName ? c.emails.find((e) => e.address)?.address : undefined);
}

function PickContacts({ index, initialWith }: ShownContacts & { initialWith?: string | undefined }) {
  const t = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [firstId, setFirstId] = useState<string | undefined>(initialWith);
  const [query, setQuery] = useState('');
  const deferred = useDeferredValue(query);

  const first = useMemo(() => (firstId ? index.find((i) => i.contact.id === firstId)?.contact : undefined), [index, firstId]);
  const list = useMemo(() => search(index, deferred).filter((c) => c.id !== firstId), [index, deferred, firstId]);

  const pick = (contact: ContactSummary) => {
    if (!firstId) {
      setFirstId(contact.id);
      setQuery('');
      return;
    }
    router.replace({ pathname: '/merge', params: { ids: `${firstId},${contact.id}`, ticked: '1', manual: '1' } });
  };

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, paddingTop: insets.top }}>
      <Header />
      <View style={{ paddingHorizontal: 20, gap: 6, marginBottom: 10 }}>
        <Text accessibilityRole="header" style={{ fontSize: 30, lineHeight: 36, fontWeight: '700' }}>
          {first ? `Merge ${first.displayName} with…` : 'Merge two contacts'}
        </Text>
        <Text style={{ color: t.muted, lineHeight: 24 }}>
          {first ? 'Choose the other contact for this person.' : 'Choose the first contact to merge.'}
        </Text>
        {!initialWith && first ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 18, backgroundColor: t.surface, paddingHorizontal: 14, paddingVertical: 8, marginTop: 4 }}>
            <Text numberOfLines={1} style={{ flex: 1, fontWeight: '600' }}>First: {first.displayName}</Text>
            <Button label="Change" color={t.accent} background="transparent" style={{ paddingHorizontal: 8 }} onPress={() => setFirstId(undefined)} />
          </View>
        ) : null}
      </View>
      <FlatList
        data={list}
        keyExtractor={(c) => c.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingBottom: 12 }}
        renderItem={({ item }) => {
          const detail = secondary(item);
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={detail ? `${item.displayName}, ${detail}` : item.displayName}
              onPress={() => pick(item)}
              android_ripple={{ color: t.line }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 60, paddingHorizontal: 20, paddingVertical: 8 }}
            >
              <Avatar name={item.displayName} uri={item.thumbnail} size={42} />
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={{ lineHeight: 22, fontWeight: '500' }}>{item.displayName}</Text>
                {detail ? <Text numberOfLines={1} style={{ color: t.muted, fontSize: 15, lineHeight: 20 }}>{detail}</Text> : null}
              </View>
            </Pressable>
          );
        }}
        ListEmptyComponent={
          <Text style={{ color: t.muted, paddingHorizontal: 20, paddingVertical: 16 }}>
            {deferred.trim() ? `No contacts match "${deferred.trim()}".` : 'There are no other contacts to merge with.'}
          </Text>
        }
      />
      <View style={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 20, paddingRight: 6, borderRadius: 28, backgroundColor: t.surface }}>
          <Icon name="search" color={t.muted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Name, company or number"
            placeholderTextColor={t.muted}
            accessibilityLabel="Search contacts"
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            style={{ flex: 1, minHeight: 56, color: t.text, fontFamily: 'Figtree', fontSize: 17 }}
          />
          {query ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => setQuery('')} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="close" color={t.muted} />
            </Pressable>
          ) : null}
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

export default function MergePickScreen() {
  const { with: withId } = useLocalSearchParams<{ with?: string }>();
  return <ContactsGate>{(ready) => <PickContacts {...ready} initialWith={withId} />}</ContactsGate>;
}
