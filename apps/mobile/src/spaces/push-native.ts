import type { AccountAgent } from '@atproto/lex-client';
import { DeviceIdSchema, LinkedAccountSchema } from '@kinship/core';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';
import { z } from 'zod';
import { restoreAgent } from '../accounts/oauth';
import {
  BACKGROUND_PUSH_TASK,
  createChangeSyncRunner,
  handleBackgroundPush,
  shouldPresentNotification,
} from './background-wake';
import { createBouncerClient, type BouncerClient } from './bouncer-client';
import { resolveBouncerConfig } from './config';
import {
  createExpoPushTokenSource,
  type PushRegistrationRecord,
  PushRegistrationRecordSchema,
  type PushRegistrationStore,
  type PushTokenSource,
} from './push';
import { type RingSyncState, RingSyncStateSchema, type RingSyncStore } from './ring-sync';
import { createSpaceSync, type PullPendingChangesResult } from './sync-engine';

const DEVICE_ID_KEY = 'kinship-device-id';
const PUSH_REG_KEY = 'kinship-push-registration';
const RING_SYNC_KEY = 'kinship-ring-sync-state';
// Matches apps/mobile/src/accounts/provider.tsx.
const ACCOUNT_KEY = 'account';

const ProjectIdSchema = z.string().min(1);
const EasExtraSchema = z.object({
  eas: z.object({ projectId: ProjectIdSchema }).optional(),
});

/** Mirrors the SQLCipher-stored install UUID into SecureStore for headless background wakes. */
export async function mirrorDeviceId(deviceId: string): Promise<void> {
  await SecureStore.setItemAsync(DEVICE_ID_KEY, DeviceIdSchema.parse(deviceId));
}

export async function readMirroredDeviceId(): Promise<string | null> {
  try {
    const raw = await SecureStore.getItemAsync(DEVICE_ID_KEY);
    const parsed = DeviceIdSchema.safeParse(raw);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function createSecurePushRegistrationStore(): PushRegistrationStore {
  return {
    async read(): Promise<PushRegistrationRecord | null> {
      try {
        const raw = await SecureStore.getItemAsync(PUSH_REG_KEY);
        if (!raw) return null;
        const parsed = PushRegistrationRecordSchema.safeParse(JSON.parse(raw));
        return parsed.success ? parsed.data : null;
      } catch {
        return null;
      }
    },
    async write(record: PushRegistrationRecord): Promise<void> {
      await SecureStore.setItemAsync(PUSH_REG_KEY, JSON.stringify(PushRegistrationRecordSchema.parse(record)));
    },
    async clear(): Promise<void> {
      await SecureStore.deleteItemAsync(PUSH_REG_KEY);
    },
  };
}

export function createSecureRingSyncStore(): RingSyncStore {
  return {
    async read(): Promise<RingSyncState | null> {
      try {
        const raw = await SecureStore.getItemAsync(RING_SYNC_KEY);
        if (!raw) return null;
        const parsed = RingSyncStateSchema.safeParse(JSON.parse(raw));
        return parsed.success ? parsed.data : null;
      } catch {
        return null;
      }
    },
    async write(state: RingSyncState): Promise<void> {
      await SecureStore.setItemAsync(RING_SYNC_KEY, JSON.stringify(RingSyncStateSchema.parse(state)));
    },
    async clear(): Promise<void> {
      await SecureStore.deleteItemAsync(RING_SYNC_KEY);
    },
  };
}

export function resolveEasProjectId(): string | undefined {
  const fromEasConfig = ProjectIdSchema.safeParse(Constants.easConfig?.projectId);
  if (fromEasConfig.success) return fromEasConfig.data;
  const fromExtra = EasExtraSchema.safeParse(Constants.expoConfig?.extra);
  return fromExtra.success ? fromExtra.data.eas?.projectId : undefined;
}

export function createNativeExpoPushTokenSource(opts?: {
  requestPermission?: boolean;
  mode?: 'expo' | 'device';
  devicePushToken?: Notifications.DevicePushToken;
}): PushTokenSource {
  return createExpoPushTokenSource(
    {
      platform: Platform.OS,
      getPermissionsAsync: () => Notifications.getPermissionsAsync(),
      requestPermissionsAsync: () => Notifications.requestPermissionsAsync(),
      setNotificationChannelAsync: (name, channel) => Notifications.setNotificationChannelAsync(name, channel),
      getExpoPushTokenAsync: (options) =>
        Notifications.getExpoPushTokenAsync({
          projectId: options.projectId,
          ...(opts?.devicePushToken ? { devicePushToken: opts.devicePushToken } : {}),
        }),
      getDevicePushTokenAsync: () => Notifications.getDevicePushTokenAsync(),
    },
    {
      projectId: resolveEasProjectId(),
      mode: opts?.mode ?? 'expo',
      requestPermission: opts?.requestPermission ?? true,
      androidImportance: Notifications.AndroidImportance.DEFAULT,
      onError: (err) => console.warn('could not fetch push token', err instanceof Error ? err.message : 'unknown'),
    },
  );
}

export function createDefaultBouncerClient(agent: AccountAgent): BouncerClient {
  return createBouncerClient(agent);
}

export function createDefaultSpaceSync() {
  return createSpaceSync({ bouncerServiceRef: resolveBouncerConfig().serviceRef });
}

async function loadHeadlessSession(): Promise<{ did: string; agent: AccountAgent; deviceId: string } | null> {
  try {
    const [rawAccount, deviceId] = await Promise.all([
      SecureStore.getItemAsync(ACCOUNT_KEY),
      readMirroredDeviceId(),
    ]);
    if (!rawAccount || !deviceId) return null;
    const saved = LinkedAccountSchema.safeParse(JSON.parse(rawAccount));
    if (!saved.success) return null;
    const agent = await restoreAgent(saved.data.did);
    return { did: saved.data.did, agent, deviceId };
  } catch (err) {
    console.warn('could not restore session for background push', err instanceof Error ? err.name : 'unknown');
    return null;
  }
}

export function configureNotificationHandler(): void {
  Notifications.setNotificationHandler({
    handleNotification: async (notification) => {
      const show = shouldPresentNotification(notification);
      return {
        shouldShowBanner: show,
        shouldShowList: show,
        shouldPlaySound: show,
        shouldSetBadge: false,
      };
    },
  });
}

const defaultSpaceSync = createDefaultSpaceSync();
let latestBackgroundSync: (() => Promise<PullPendingChangesResult>) | null = null;
const backgroundSyncRunner = createChangeSyncRunner(() => {
  const work = latestBackgroundSync;
  if (!work) return Promise.resolve({ updated: [], vitality: [], revoked: [], failed: [] });
  return work();
});

// Defined at module scope so Android headless JS wakes can execute the task
// before React mounts any components.
if (!TaskManager.isTaskDefined(BACKGROUND_PUSH_TASK)) {
  TaskManager.defineTask(BACKGROUND_PUSH_TASK, async ({ data, error }) => {
    try {
      const outcome = await handleBackgroundPush(
        { data, error },
        {
          getSession: loadHeadlessSession,
          createBouncer: createDefaultBouncerClient,
          pullPendingChanges: (agent, broker, deviceId, opts) => {
            latestBackgroundSync = () => defaultSpaceSync.pullPendingChanges(agent, broker, deviceId, opts);
            return backgroundSyncRunner.trigger();
          },
        },
      );
      if (outcome.status === 'error') {
        console.warn('background push task error', outcome.error);
        return Notifications.BackgroundNotificationTaskResult.Failed;
      }
      if (outcome.status === 'synced') {
        const hasData =
          outcome.result.updated.length > 0 ||
          outcome.result.vitality.length > 0 ||
          outcome.result.revoked.length > 0;
        return hasData
          ? Notifications.BackgroundNotificationTaskResult.NewData
          : Notifications.BackgroundNotificationTaskResult.NoData;
      }
      return Notifications.BackgroundNotificationTaskResult.NoData;
    } catch (err) {
      console.warn('background push sync failed', err instanceof Error ? err.message : 'unknown');
      return Notifications.BackgroundNotificationTaskResult.Failed;
    }
  });
}

export async function registerBackgroundPushTask(): Promise<void> {
  try {
    const already = await TaskManager.isTaskRegisteredAsync(BACKGROUND_PUSH_TASK);
    if (already) return;
    await Notifications.registerTaskAsync(BACKGROUND_PUSH_TASK);
  } catch (err) {
    console.warn('could not register background push task', err instanceof Error ? err.message : 'unknown');
  }
}
