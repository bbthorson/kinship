import { View } from 'react-native';
import { Button } from './button';
import { Text } from './text';
import { useTheme } from './theme';

/** A full-screen explanation with at most one thing to do about it. */
export function Message({ title, body, action }: { title: string; body: string; action?: { label: string; onPress: () => void } }) {
  const t = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: t.background, justifyContent: 'center', padding: 24, gap: 12 }}>
      <Text accessibilityRole="header" style={{ color: t.text, fontSize: 28, lineHeight: 33, fontWeight: '700' }}>{title}</Text>
      <Text style={{ color: t.muted, fontSize: 17, lineHeight: 25 }}>{body}</Text>
      {action ? (
        <Button label={action.label} color={t.onAccent} background={t.accent} style={{ alignSelf: 'flex-start', marginTop: 12, minHeight: 56, paddingHorizontal: 24 }} onPress={action.onPress} />
      ) : null}
    </View>
  );
}
