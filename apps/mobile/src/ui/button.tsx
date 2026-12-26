import { Linking, Pressable, ToastAndroid, type ViewStyle } from 'react-native';
import { Icon, type IconName } from './icon';
import { Text } from './text';

/** False if no app could open it. */
export async function openUrl(url: string): Promise<boolean> {
  try {
    await Linking.openURL(url);
    return true;
  } catch {
    ToastAndroid.show('No app on this phone can open that', ToastAndroid.SHORT);
    return false;
  }
}

interface ButtonProps {
  label: string;
  /** What a screen reader says, such as "Call Nora". */
  name?: string;
  icon?: IconName;
  color: string;
  background: string;
  disabled?: boolean;
  /** Whether this is the chosen one of several. */
  selected?: boolean;
  style?: ViewStyle;
}

export function Button({ label, name, icon, color, background, disabled = false, selected, style, onPress }: ButtonProps & { onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole={selected === undefined ? 'button' : 'radio'}
      accessibilityState={selected === undefined ? { disabled } : { disabled, checked: selected }}
      accessibilityLabel={name ?? label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 48, paddingHorizontal: 18, borderRadius: 28, backgroundColor: background, opacity: disabled ? 0.5 : pressed ? 0.75 : 1 },
        style,
      ]}
    >
      {icon ? <Icon name={icon} color={color} size={19} /> : null}
      <Text style={{ color, fontSize: 16, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}

/** A pill that opens another app: the dialer, messages, email or maps. */
export function LinkButton({ url, ...props }: ButtonProps & { name: string; url: string }) {
  return <Button {...props} onPress={() => void openUrl(url)} />;
}
