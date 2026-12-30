import * as Notifications from 'expo-notifications';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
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
  createSecureRingSyncStore,
  registerBackgroundPushTask,
} from './push-native';
import { computeRingLists, createRingSyncManager, createRingSyncRunner } from './ring-sync';
import type { PullPendingChangesResult } from './sync-engine';

interface SpacesPushValue {
  syncNow: () => Promise<PullPendingChangesResult | null>;
  lastResult: PullPendingChangesResult | null;
  pushToken: string | null;
}

const SpacesPushContext = createContext<SpacesPushValue | null>(null);

export function useSpacesPush(): SpacesPushValue {
  const value = useContext(SpacesPushContext);
  if (!value) throw new Error('useSpacesPush needs a SpacesPushProvider');
  return value;
}

/**
 * Wires device push token registration (`registerDevice`/`unregisterDevice`),
 * token rotation, foreground notification wakes, AppState `'active'` sync
 * (`listChanges` → pull → `ackChanges`), and incremental Dunbar ring sync
 * (`syncList` under `kinship:*`). All failures are non-blocking so push or
 * Bouncer issues never break the rest of the app.
 */
export function SpacesPushProvider({ children }: { children: ReactNode }) {
  const { account, asAgent, registerBeforeSignOut } = useAccount();
  const { state: journal } = useJournal();
  const [lastResult, setLastResult] = useState<PullPendingChangesResult | null>(null);
  const [pushToken, setPushToken] = useState<string | null>(null);

  const storeRef = useRef(createSecurePushRegistrationStore());
  const ringSyncStoreRef = useRef(createSecureRingSyncStore());
  const spaceSyncRef = useRef(createDefaultSpaceSync());

  const asAgentRef = useRef(asAgent);
  asAgentRef.current = asAgent;

  const deviceId = journal.status === 'ready' ? journal.deviceId : undefined;
  const did = account.status === 'signed-in' ? account.did : undefined;

  const deviceIdRef = useRef(deviceId);
  deviceIdRef.current = deviceId;

  const didRef = useRef(did);
  didRef.current = did;

  const latestRingListsRef = useRef<ReturnType<typeof computeRingLists> | null>(null);
  if (journal.status === 'ready') {
    latestRingListsRef.current = computeRingLists(journal.journal, journal.people);
  } else {
    latestRingListsRef.current = null;
  }

  const syncRunnerRef = useRef(
    createChangeSyncRunner(async () => {
      const currentDeviceId = deviceIdRef.current;
      if (!currentDeviceId) return { updated: [], vitality: [], revoked: [], failed: [] };
      return asAgentRef.current((agent) =>
        spaceSyncRef.current.pullPendingChanges(agent, createDefaultBouncerClient(agent), currentDeviceId),
      );
    }),
  );

  const ringSyncRunnerRef = useRef(
    createRingSyncRunner(async () => {
      const currentDid = didRef.current;
      const lists = latestRingListsRef.current;
      if (!currentDid || !lists) return { syncedRings: [], skippedRings: [] };
      const manager = createRingSyncManager({ store: ringSyncStoreRef.current });
      return asAgentRef.current((agent) => manager.sync(createDefaultBouncerClient(agent), currentDid, lists));
    }),
  );

  const syncNow = useCallback(async (): Promise<PullPendingChangesResult | null> => {
    if (!did || !deviceIdRef.current) return null;
    try {
      const result = await syncRunnerRef.current.trigger();
      setLastResult(result);
      return result;
    } catch (err) {
      console.warn('space change sync failed', err instanceof Error ? err.message : 'unknown');
      return null;
    }
  }, [did]);

  useEffect(() => {
    configureNotificationHandler();
    void registerBackgroundPushTask();
  }, []);

  useEffect(() => {
    if (account.status === 'signed-out') {
      setPushToken(null);
      setLastResult(null);
      void storeRef.current.clear().catch(() => undefined);
      void ringSyncStoreRef.current.clear().catch(() => undefined);
    }
  }, [account.status]);

  useEffect(() => {
    if (!did || journal.status !== 'ready') return;
    void ringSyncRunnerRef.current.trigger().catch((err) => {
      console.warn('could not sync Dunbar rings to Bouncer', err instanceof Error ? err.message : 'unknown');
    });
  }, [did, journal.status, journal.status === 'ready' ? journal.journal : undefined, journal.status === 'ready' ? journal.people : undefined]);

  useEffect(() => {
    if (!did || !deviceId) return;
    let active = true;

    const registerWith = async (sourceOpts?: { requestPermission?: boolean; devicePushToken?: Notifications.DevicePushToken }) => {
      const manager = createPushRegistrationManager({
        store: storeRef.current,
        source: createNativeExpoPushTokenSource(sourceOpts),
      });
      try {
        const record = await asAgentRef.current((agent) =>
          manager.register(createDefaultBouncerClient(agent), did, deviceId),
        );
        if (active && record) setPushToken(record.pushToken);
      } catch (err) {
        console.warn('could not register push token', err instanceof Error ? err.message : 'unknown');
      }
    };

    void registerWith();
    void syncNow();

    const unsubscribeSignOut = registerBeforeSignOut(async () => {
      const manager = createPushRegistrationManager({
        store: storeRef.current,
        source: async () => null,
      });
      await ringSyncStoreRef.current.clear().catch(() => undefined);
      await asAgentRef.current((agent) =>
        manager.unregister(createDefaultBouncerClient(agent), deviceId, { bestEffort: true }),
      ).catch(() => manager.clearLocal());
    });

    const tokenSub = Notifications.addPushTokenListener((devicePushToken) => {
      void registerWith({ requestPermission: false, devicePushToken });
    });

    const notifSub = Notifications.addNotificationReceivedListener((notification) => {
      const payload = extractPushPayload(notification);
      if (payload?.kind === 'change') {
        void syncNow();
      }
    });

    const appSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void syncNow();
    });

    return () => {
      active = false;
      unsubscribeSignOut();
      tokenSub.remove();
      notifSub.remove();
      appSub.remove();
    };
  }, [did, deviceId, registerBeforeSignOut, syncNow]);

  const value = useMemo(
    (): SpacesPushValue => ({ syncNow, lastResult, pushToken }),
    [syncNow, lastResult, pushToken],
  );

  return <SpacesPushContext.Provider value={value}>{children}</SpacesPushContext.Provider>;
}
