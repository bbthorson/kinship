import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ContactsProvider } from '../contacts/provider';
import { useTheme } from '../ui/theme';

export default function Layout() {
  const t = useTheme();
  return (
    <ContactsProvider>
      <StatusBar style="auto" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: t.background },
          headerTintColor: t.text,
          headerShadowVisible: false,
          contentStyle: { backgroundColor: t.background },
        }}
      >
        <Stack.Screen name="index" options={{ title: 'Contacts' }} />
        <Stack.Screen name="contact/[id]" options={{ title: '' }} />
      </Stack>
    </ContactsProvider>
  );
}
