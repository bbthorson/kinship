import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ContactsProvider } from '../contacts/provider';
import { useTheme } from '../ui/theme';

export default function Layout() {
  const t = useTheme();
  return (
    <ContactsProvider>
      <StatusBar style="auto" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.background } }} />
    </ContactsProvider>
  );
}
