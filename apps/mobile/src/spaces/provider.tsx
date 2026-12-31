import * as Notifications from 'expo-notifications';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { useAccount } from '../accounts/provider';
import { useJournal } from '../journal/provider';
import { createChangeSyncRunner, extractPushPayload } from './background-wake';
import { createPushRegistrationManager } from './push';
import {
  configureNotificationHandler,
  createDefaultBouncerClient,
  createDefaultSpaceSync,
  createNativeExpoPushTokenSource,
  createSecurePushRegistrationStore,
  mirrorDeviceId,
  registerBackgroundPushTask,
} from './push-native';
import { receivedCards, saveReceived } from './received-native';

const store = createSecurePushRegistrationStore();
const spaceSync = createDefaultSpaceSync();

const warn = (what: string) => (err: unknown) => console.warn(what, err instanceof Error ? err.message : 'unknown');

/**
 * Keeps received cards current while signed in: on open, on return to the app and on
 * a push. Only rendered when `SPACES_ENABLED`. Failures never reach the rest of the app.
 *
 * It never asks for notification permission. Whoever starts sharing should be asked then,
 * when there's a reason to say yes.
 */
export function SpacesSync() {
  const { account, asAgent, registerBeforeSignOut } = useAccount();
  const { state: journal } = useJournal();
  const deviceId = journal.status === 'ready' ? journal.deviceId : undefined;
  const did = account.status === 'signed-in' ? account.did : undefined;
  const asAgentRef = useRef(asAgent);
  asAgentRef.current = asAgent;

  useEffect(() => {
    configureNotificationHandler();
    void registerBackgroundPushTask();
  }, []);

  useEffect(() => {
    if (deviceId) mirrorDeviceId(deviceId).catch(warn('could not save the device id for background updates'));
  }, [deviceId]);

  useEffect(() => {
    if (account.status === 'signed-out') void store.clear().catch(() => undefined);
  }, [account.status]);

  useEffect(() => {
    if (!did || !deviceId) return;
    const runner = createChangeSyncRunner(() =>
      asAgentRef.current((agent) => spaceSync.pullPendingChanges(agent, createDefaultBouncerClient(agent), deviceId, { save: saveReceived(did) })),
    );
    const syncNow = () => void runner.trigger().catch(warn('space change sync failed'));

    const register = (devicePushToken?: Notifications.DevicePushToken) => {
      const source = createNativeExpoPushTokenSource({ requestPermission: false, ...(devicePushToken ? { devicePushToken } : {}) });
      const manager = createPushRegistrationManager({ store, source });
      asAgentRef.current((agent) => manager.register(createDefaultBouncerClient(agent), did, deviceId)).catch(warn('could not register push token'));
    };

    register();
    syncNow();

    const unsubscribeSignOut = registerBeforeSignOut(async () => {
      const manager = createPushRegistrationManager({ store, source: async () => null });
      await receivedCards().then((cards) => cards.clear(did)).catch(warn('could not clear received cards'));
      await asAgentRef
        .current((agent) => manager.unregister(createDefaultBouncerClient(agent), deviceId, { bestEffort: true }))
        .catch(() => manager.clearLocal());
    });
    const tokenSub = Notifications.addPushTokenListener(register);
    const notifSub = Notifications.addNotificationReceivedListener((notification) => {
      if (extractPushPayload(notification)?.kind === 'change') syncNow();
    });
    const appSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') syncNow();
    });

    return () => {
      unsubscribeSignOut();
      tokenSub.remove();
      notifSub.remove();
      appSub.remove();
    };
  }, [did, deviceId, registerBeforeSignOut]);

  return null;
}
