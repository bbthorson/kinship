import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { Icon } from './icon';
import { useTheme } from './theme';

/** The row with the back arrow, and anything that belongs opposite it. */
export function Header({ children }: { children?: ReactNode }) {
  const t = useTheme();
  const router = useRouter();
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 8, minHeight: 56 }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="back" color={t.text} size={24} />
      </Pressable>
      {children}
    </View>
  );
}
