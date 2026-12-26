import { useRouter } from 'expo-router';
import { type ReactNode, useEffect } from 'react';
import { BackHandler, Pressable, View } from 'react-native';
import { Icon } from './icon';
import { useTheme } from './theme';

/**
 * The row with the back arrow, and anything that belongs opposite it. `onBack`
 * takes over going back, for both the arrow and the phone's own back button.
 */
export function Header({ children, onBack }: { children?: ReactNode; onBack?: (() => void) | undefined }) {
  const t = useTheme();
  const router = useRouter();
  useEffect(() => {
    if (!onBack) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => back.remove();
  }, [onBack]);
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 8, minHeight: 56 }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onBack ?? (() => router.back())} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="back" color={t.text} size={24} />
      </Pressable>
      {children}
    </View>
  );
}
