import { Text as NativeText, type TextProps } from 'react-native';
import { useTheme } from './theme';

/** Text in Kinship's typeface and color, which React Native has no global setting for. */
export function Text({ style, ...props }: TextProps) {
  const t = useTheme();
  return <NativeText {...props} style={[{ fontFamily: 'Figtree', color: t.text, fontSize: 17 }, style]} />;
}
