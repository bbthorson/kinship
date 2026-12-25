import type { ReactNode } from 'react';
import { ActivityIndicator, Linking } from 'react-native';
import { type ReadyContacts, useContacts } from '../contacts/provider';
import { Message } from './message';
import { useTheme } from './theme';

/** Shows its children once contacts are loaded, and says what to do until then. */
export function ContactsGate({ children }: { children: (ready: ReadyContacts) => ReactNode }) {
  const t = useTheme();
  const { state, requestPermission, reload } = useContacts();
  if (state.status === 'ready') return children(state);
  if (state.status === 'loading') return <ActivityIndicator style={{ flex: 1 }} color={t.accent} accessibilityLabel="Loading contacts" />;
  if (state.status === 'error') {
    return <Message title="Couldn't load your contacts" body="Android didn't return them. They're still on your phone." action={{ label: 'Try again', onPress: () => void reload() }} />;
  }
  return state.canAsk ? (
    <Message
      title="See your contacts here"
      body="Kinship shows the contacts already on this phone. This version can only read them. It can't change or delete anything, and they stay on your phone."
      action={{ label: 'Allow contacts', onPress: () => void requestPermission() }}
    />
  ) : (
    <Message
      title="Contacts access is off"
      body="To turn it on, open Settings, then Permissions, then Contacts."
      action={{ label: 'Open settings', onPress: () => void Linking.openSettings() }}
    />
  );
}
