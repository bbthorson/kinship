import { RINGS } from '@kinship/dunbar';
import { Link, useRouter } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, SectionList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { describePlant, plantOf } from '../garden/plant';
import { describeWhen, type Person } from '../journal/journal';
import { useJournal } from '../journal/provider';
import { RING_LABELS } from '../journal/setup';
import { Header } from '../ui/header';
import { PlantPicture } from '../ui/plant';
import { Text } from '../ui/text';
import { useTheme } from '../ui/theme';

function Row({ person, onOpen }: { person: Person; onOpen: (contactId: string) => void }) {
  const t = useTheme();
  const now = Date.now();
  const plant = plantOf(person, now);
  if (!plant) return null;
  const last = person.lastTalkedAt === undefined ? undefined : `Talked ${describeWhen(person.lastTalkedAt, now)}`;
  return (
    <Pressable accessibilityRole="button" accessibilityHint="Opens this contact" onPress={() => onOpen(person.contact.id)} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6, opacity: pressed ? 0.6 : 1 })}>
      <PlantPicture plant={plant} height={84} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text numberOfLines={1} style={{ fontSize: 18, fontWeight: '600' }}>{person.contact.displayName}</Text>
        {person.grounds.length > 0 ? <Text numberOfLines={1} style={{ fontSize: 15 }}>{person.grounds.map((g) => g.name).join(' · ')}</Text> : null}
        <Text style={{ color: t.muted, fontSize: 15 }}>{[describePlant(plant), last].filter(Boolean).join(' · ')}</Text>
      </View>
    </Pressable>
  );
}

/** Everyone in the rings, in words as well as plants. */
export default function GardenScreen() {
  const t = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { state } = useJournal();
  const people = state.status === 'ready' ? state.journal.people : undefined;
  const sections = useMemo((): { title: string; data: Person[] }[] => {
    const all = [...(people?.values() ?? [])].sort((a, b) => a.contact.displayName.localeCompare(b.contact.displayName));
    return RINGS.filter((r) => r !== 'dormant').flatMap((ring) => {
      const data = all.filter((p) => p.ring === ring);
      return data.length > 0 ? [{ title: RING_LABELS[ring], data }] : [];
    });
  }, [people]);
  return (
    <View style={{ flex: 1, paddingTop: insets.top }}>
      <Header>
        <Link href="/labels" asChild>
          <Pressable accessibilityRole="button" style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: 12 }}>
            <Text style={{ color: t.accent, fontSize: 16, fontWeight: '600' }}>Labels</Text>
          </Pressable>
        </Link>
      </Header>
      <SectionList
        sections={sections}
        keyExtractor={(p) => p.id}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 24 }}
        ListHeaderComponent={<Text accessibilityRole="header" style={{ fontSize: 30, fontWeight: '700' }}>Your garden</Text>}
        ListEmptyComponent={state.status === 'ready' ? <Text style={{ color: t.muted, lineHeight: 24, marginTop: 8 }}>Open a contact and choose how close you are to plant them here.</Text> : undefined}
        renderSectionHeader={({ section }) => <Text accessibilityRole="header" style={{ color: t.muted, fontSize: 16, fontWeight: '600', marginTop: 22 }}>{section.title}</Text>}
        renderItem={({ item }) => <Row person={item} onOpen={(id) => router.push({ pathname: '/contact/[id]', params: { id } })} />}
      />
    </View>
  );
}
