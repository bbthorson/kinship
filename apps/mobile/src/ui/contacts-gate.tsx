import type { ReactNode } from 'react';
import { ActivityIndicator, Linking } from 'react-native';
import { useContacts } from '../contacts/provider';
import { Message } from './message';
import { useTheme } from './theme';
import { type ShownContacts, useShown } from './use-shown';

/** Shows its children once contacts are loaded, and says what to do until then. */
export function ContactsGate({ children }: { children: (ready: ShownContacts) => ReactNode }) {
  const t = useTheme();
  const { state, requestPermission, reload } = useContacts();
  const shown = useShown();
  if (shown) return children(shown);
  if (state.status === 'loading' || state.status === 'ready') return <ActivityIndicator style={{ flex: 1 }} color={t.accent} accessibilityLabel="Loading contacts" />;
  if (state.status === 'error') {
    return <Message title="Couldn't load your contacts" body="Android didn't return them. They're still on your phone." action={{ label: 'Try again', onPress: () => void reload() }} />;
  }
  return state.canAsk ? (
    <Message
      title="See your contacts here"
      body="Kinship works with the contacts already on this phone. It only changes them when you save an edit or tap Merge, and it never uploads them."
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
