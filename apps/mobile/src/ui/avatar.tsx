import { Image, View } from 'react-native';
import { initials } from '../contacts/format';
import { Text } from './text';
import { useTheme } from './theme';

const DISCS = ['#8CB8C9', '#D9B95E', '#A9BF8A', '#E9A7A0', '#B9A3D6'];
/** The same person always gets the same color. */
const disc = (name: string) => DISCS[[...name].reduce((n, c) => n + (c.codePointAt(0) ?? 0), 0) % DISCS.length];

export function Avatar({ name, uri, size }: { name: string; uri: string | undefined; size: number }) {
  const t = useTheme();
  const shape = { width: size, height: size, borderRadius: size / 2 };
  // The name is always beside it, so a screen reader can skip it.
  if (uri) return <Image source={{ uri }} style={[shape, { backgroundColor: t.surface }]} accessible={false} />;
  return (
    <View style={[shape, { backgroundColor: disc(name), alignItems: 'center', justifyContent: 'center' }]} importantForAccessibility="no-hide-descendants">
      <Text allowFontScaling={false} style={{ color: '#1B1C18', fontSize: size * 0.36, fontWeight: '600' }}>{initials(name)}</Text>
    </View>
  );
}
