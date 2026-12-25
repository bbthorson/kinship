import { Image, Text, View } from 'react-native';
import { initials } from '../contacts/format';
import { useTheme } from './theme';

export function Avatar({ name, uri, size }: { name: string; uri: string | undefined; size: number }) {
  const t = useTheme();
  const shape = { width: size, height: size, borderRadius: size / 2 };
  // The name is always beside it, so a screen reader can skip it.
  if (uri) return <Image source={{ uri }} style={[shape, { backgroundColor: t.surface }]} accessible={false} />;
  return (
    <View style={[shape, { backgroundColor: t.surface, alignItems: 'center', justifyContent: 'center' }]} importantForAccessibility="no-hide-descendants">
      <Text allowFontScaling={false} style={{ color: t.accent, fontSize: size * 0.38, fontWeight: '600' }}>{initials(name)}</Text>
    </View>
  );
}
