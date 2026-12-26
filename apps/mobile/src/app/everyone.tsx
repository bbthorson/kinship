import { useRouter } from 'expo-router';
import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Keyboard, KeyboardAvoidingView, Pressable, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ContactSummary } from '../contacts/model';
import { search } from '../contacts/search';
import { type ListRow, toRows, toSections } from '../contacts/sections';
import { Avatar } from '../ui/avatar';
import { Button } from '../ui/button';
import { ContactsGate } from '../ui/contacts-gate';
import { Icon } from '../ui/icon';
import { LetterStrip } from '../ui/letter-strip';
import { Text } from '../ui/text';
import { useTheme } from '../ui/theme';
import type { ShownContacts } from '../ui/use-shown';

const Row = memo(function Row({ contact, height, onOpen }: { contact: ContactSummary; height: number; onOpen: (id: string) => void }) {
  const t = useTheme();
  const company = contact.company !== contact.displayName ? contact.company : undefined;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={company ? `${contact.displayName}, ${company}` : contact.displayName}
      onPress={() => onOpen(contact.id)}
      android_ripple={{ color: t.line }}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 14, height, paddingLeft: 20, paddingRight: 48 }}
    >
      <Avatar name={contact.displayName} uri={contact.thumbnail} size={42} />
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={{ lineHeight: 22, fontWeight: '500' }}>{contact.displayName}</Text>
        {company ? <Text numberOfLines={1} style={{ color: t.muted, fontSize: 15, lineHeight: 20 }}>{company}</Text> : null}
      </View>
    </Pressable>
  );
});

function useKeyboardOpen(): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setOpen(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return open;
}

function Everyone({ index, unreadable, hidden }: ShownContacts) {
  const t = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const keyboardOpen = useKeyboardOpen();
  const { fontScale } = useWindowDimensions();
  const listRef = useRef<FlatList<ListRow>>(null);
  const [query, setQuery] = useState('');
  const deferred = useDeferredValue(query);
  const searching = deferred.trim() !== '';

  const { rows, starts } = useMemo(
    () => (searching ? { rows: search(index, deferred).map((contact): ListRow => ({ kind: 'contact', contact })), starts: [] } : toRows(toSections(index))),
    [index, searching, deferred],
  );

  // Every row's height is known, so a jump to Z doesn't have to draw thousands of rows on the way.
  const rowHeight = Math.max(60, Math.ceil(42 * fontScale) + 16);
  const letterHeight = Math.ceil(20 * fontScale) + 16;
  const offsets = useMemo(() => {
    let y = 0;
    return rows.map((r) => {
      const at = y;
      y += r.kind === 'letter' ? letterHeight : rowHeight;
      return at;
    });
  }, [rows, rowHeight, letterHeight]);

  // Names in other alphabets can add many letters. The strip keeps to A–Z then.
  const letters = useMemo(() => {
    const all = starts.map((s) => s.title);
    return all.length <= 28 ? all : all.filter((l) => /^[A-Z#]$/.test(l));
  }, [starts]);

  const jump = useCallback(
    (letter: string) => {
      const start = starts.find((s) => s.title === letter);
      if (start) listRef.current?.scrollToOffset({ offset: offsets[start.row] ?? 0, animated: false });
    },
    [starts, offsets],
  );
  const open = useCallback((id: string) => router.push({ pathname: '/contact/[id]', params: { id } }), [router]);

  const add = (typed: string) => router.push({ pathname: '/add', params: typed ? { typed } : {} });

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, paddingTop: insets.top }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, minHeight: 64 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="back" color={t.text} size={24} />
        </Pressable>
        <Text accessibilityRole="header" style={{ flex: 1, fontSize: 26, fontWeight: '700' }}>Everyone</Text>
        <Text style={{ color: t.muted, fontSize: 15 }}>{(searching ? rows.length : index.length).toLocaleString()}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Add a contact" onPress={() => add('')} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="add" color={t.text} size={24} />
        </Pressable>
      </View>
      <View style={{ flex: 1 }}>
        <FlatList
          ref={listRef}
          data={rows}
          keyExtractor={(r) => (r.kind === 'letter' ? `letter ${r.title}` : r.contact.id)}
          getItemLayout={(_, i) => ({ index: i, offset: offsets[i] ?? 0, length: rows[i]?.kind === 'letter' ? letterHeight : rowHeight })}
          renderItem={({ item }) =>
            item.kind === 'letter' ? (
              <View style={{ height: letterHeight, justifyContent: 'flex-end', paddingHorizontal: 20, paddingBottom: 4 }}>
                <Text accessibilityRole="header" style={{ color: t.accent, fontSize: 15, lineHeight: 20, fontWeight: '600' }}>{item.title}</Text>
              </View>
            ) : (
              <Row contact={item.contact} height={rowHeight} onOpen={open} />
            )
          }
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          initialNumToRender={14}
          ListEmptyComponent={
            <View style={{ padding: 20, gap: 16, alignItems: 'flex-start' }}>
              <Text style={{ color: t.muted }}>{searching ? `No contacts match "${deferred.trim()}".` : 'There are no contacts here yet.'}{hidden > 0 ? ' Accounts you hid aren\'t searched.' : ''}</Text>
              <Button label={searching ? `Add ${deferred.trim()}` : 'Add a contact'} icon="add" color={t.onAccent} background={t.accent} onPress={() => add(deferred.trim())} />
            </View>
          }
          ListFooterComponent={
            unreadable > 0 && !searching ? (
              <Text style={{ color: t.muted, fontSize: 14, padding: 20 }}>
                {unreadable === 1 ? "1 contact couldn't be read and isn't shown." : `${unreadable} contacts couldn't be read and aren't shown.`}
              </Text>
            ) : undefined
          }
        />
        {letters.length > 1 && !keyboardOpen ? <LetterStrip letters={letters} onPick={jump} /> : null}
      </View>
      <View style={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: keyboardOpen ? 12 : insets.bottom + 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 20, paddingRight: 6, borderRadius: 28, backgroundColor: t.surface }}>
          <Icon name="search" color={t.muted} />
          <TextInput
            value={query}
            onChangeText={(text) => {
              setQuery(text);
              listRef.current?.scrollToOffset({ offset: 0, animated: false });
            }}
            autoFocus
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

export default function EveryoneScreen() {
  return <ContactsGate>{(ready) => <Everyone {...ready} />}</ContactsGate>;
}
