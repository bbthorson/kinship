import { Linking, Pressable, ToastAndroid, type ViewStyle } from 'react-native';
import { Icon, type IconName } from './icon';
import { Text } from './text';

async function openUrl(url: string) {
  try {
    await Linking.openURL(url);
  } catch {
    ToastAndroid.show('No app on this phone can open that', ToastAndroid.SHORT);
  }
}

/** A pill that opens another app: the dialer, messages, email or maps. */
export function LinkButton({ label, name, icon, url, color, background, style }: {
  label: string;
  /** What a screen reader says, such as "Call Nora". */
  name: string;
  icon?: IconName;
  url: string;
  color: string;
  background: string;
  style?: ViewStyle;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name}
      onPress={() => void openUrl(url)}
      style={({ pressed }) => [
        { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 48, paddingHorizontal: 18, borderRadius: 28, backgroundColor: background, opacity: pressed ? 0.75 : 1 },
        style,
      ]}
    >
      {icon ? <Icon name={icon} color={color} size={19} /> : null}
      <Text style={{ color, fontSize: 16, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}
