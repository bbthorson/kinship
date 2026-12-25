import { Pressable, View } from 'react-native';
import { Text } from './text';
import { useTheme } from './theme';

/** A full-screen explanation with at most one thing to do about it. */
export function Message({ title, body, action }: { title: string; body: string; action?: { label: string; onPress: () => void } }) {
  const t = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: t.background, justifyContent: 'center', padding: 32, gap: 12 }}>
      <Text accessibilityRole="header" style={{ color: t.text, fontSize: 22, fontWeight: '600' }}>{title}</Text>
      <Text style={{ color: t.muted, fontSize: 16, lineHeight: 24 }}>{body}</Text>
      {action ? (
        <Pressable
          accessibilityRole="button"
          onPress={action.onPress}
          style={{ backgroundColor: t.accent, borderRadius: 12, paddingVertical: 14, paddingHorizontal: 20, alignSelf: 'flex-start', marginTop: 12 }}
        >
          <Text style={{ color: t.onAccent, fontSize: 16, fontWeight: '600' }}>{action.label}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
