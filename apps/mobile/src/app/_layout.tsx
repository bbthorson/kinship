import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { AccountProvider } from '../accounts/provider';
import { ContactsProvider } from '../contacts/provider';
import { JournalProvider } from '../journal/provider';
import { MessagingProvider } from '../messaging/provider';
import { useTheme } from '../ui/theme';

export default function Layout() {
  const t = useTheme();
  return (
    <ContactsProvider>
      <JournalProvider>
        <AccountProvider>
          <MessagingProvider>
            <StatusBar style="auto" />
            <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.background } }} />
          </MessagingProvider>
        </AccountProvider>
      </JournalProvider>
    </ContactsProvider>
  );
}
