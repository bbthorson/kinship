import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { AccountProvider } from '../accounts/provider';
import { ContactsProvider, useContacts } from '../contacts/provider';
import { FollowUpProvider } from '../follow-up/provider';
import { JournalProvider, useJournal } from '../journal/provider';
import { MessagingProvider } from '../messaging/provider';
import '../spaces/push-native';
import { SpacesPushProvider } from '../spaces/provider';
import { useTheme } from '../ui/theme';

const SPLASH_MAX_MS = 3000;
void SplashScreen.preventAutoHideAsync().catch(() => undefined);

/** Keeps the splash up until there's something to show, so the app doesn't open on a spinner. */
function HideSplash() {
  const { state: contacts } = useContacts();
  const { state: journal } = useJournal();
  const ready = contacts.status !== 'loading' && journal.status !== 'loading';
  useEffect(() => {
    const timer = setTimeout(() => void SplashScreen.hideAsync().catch(() => undefined), ready ? 0 : SPLASH_MAX_MS);
    return () => clearTimeout(timer);
  }, [ready]);
  return null;
}

export default function Layout() {
  const t = useTheme();
  return (
    <ContactsProvider>
      <JournalProvider>
        <AccountProvider>
          <SpacesPushProvider>
            <FollowUpProvider>
              <MessagingProvider>
                <HideSplash />
                <StatusBar style="auto" />
                <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.background } }} />
              </MessagingProvider>
            </FollowUpProvider>
          </SpacesPushProvider>
        </AccountProvider>
      </JournalProvider>
    </ContactsProvider>
  );
}
