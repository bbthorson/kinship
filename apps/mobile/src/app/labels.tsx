import { useRouter } from 'expo-router';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { flowerOf } from '../garden/flowers';
import { describeGround, peopleWith } from '../garden/labels';
import { useJournal } from '../journal/provider';
import { Header } from '../ui/header';
import { FlowerPicture } from '../ui/plant';
import { Text } from '../ui/text';
import { useTheme } from '../ui/theme';

export default function LabelsScreen() {
  const t = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { state } = useJournal();
  const now = Date.now();
  return (
    <View style={{ flex: 1, paddingTop: insets.top }}>
      <Header />
      {state.status === 'ready' ? (
        <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 24, gap: 10 }}>
          <View style={{ gap: 6, marginBottom: 10 }}>
            <Text accessibilityRole="header" style={{ fontSize: 30, fontWeight: '700' }}>What you share</Text>
            <Text style={{ color: t.muted, lineHeight: 24 }}>
              {state.grounds.length > 0 ? 'Each label has its own flower. Only you see them.' : "You haven't added any labels yet. Open a contact and tap Add a label."}
            </Text>
          </View>
          {state.grounds.map((g) => (
            <Pressable
              key={g.id}
              accessibilityRole="button"
              onPress={() => router.push({ pathname: '/label/[id]', params: { id: g.id } })}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, borderRadius: 22, backgroundColor: t.surface, padding: 14, opacity: pressed ? 0.6 : 1 })}
            >
              <FlowerPicture flower={flowerOf(g.flower)} size={52} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ fontSize: 18, fontWeight: '600' }}>{g.name}</Text>
                <Text style={{ color: t.muted, fontSize: 15 }}>{describeGround(g, peopleWith(state.journal, g.id).length, now)}</Text>
              </View>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}
