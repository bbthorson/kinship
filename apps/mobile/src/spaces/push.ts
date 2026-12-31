import { DidSchema } from '@kinship/core';
import { type DevicePlatform, DeviceIdSchema, DevicePlatformSchema, PushTokenSchema } from '@phonicfactory/bouncer-shared';
import { z } from 'zod';
import type { BouncerClient } from './bouncer-client';

/**
 * Pluggable token source so `expo-notifications` can be wired with EAS/FCM
 * credentials while keeping unit tests free of native modules.
 */
export type PushTokenSource = () => Promise<{ platform: DevicePlatform; pushToken: string } | null>;

export const PushRegistrationRecordSchema = z.object({
  did: DidSchema,
  deviceId: DeviceIdSchema,
  platform: DevicePlatformSchema,
  pushToken: PushTokenSchema,
});
export type PushRegistrationRecord = z.infer<typeof PushRegistrationRecordSchema>;

export interface PushRegistrationStore {
  read(): Promise<PushRegistrationRecord | null>;
  write(record: PushRegistrationRecord): Promise<void>;
  clear(): Promise<void>;
}

export interface ExpoNotificationsAdapter {
  platform: string;
  getPermissionsAsync(): Promise<{ status: string }>;
  requestPermissionsAsync(): Promise<{ status: string }>;
  setNotificationChannelAsync?(name: string, channel: { name: string; importance: number }): Promise<unknown>;
  getExpoPushTokenAsync(options: { projectId: string; devicePushToken?: { type: string; data: unknown } }): Promise<{ data: string }>;
  getDevicePushTokenAsync?(): Promise<{ data: unknown }>;
}

export interface ExpoPushTokenSourceOptions {
  /** Required when `mode` is `'expo'` (the default). */
  projectId?: string;
  /** `'expo'` matches broker `ExpoPushProvider`; `'device'` supports raw FCM/APNs self-hosters. */
  mode?: 'expo' | 'device';
  /** Whether to prompt for notification permission when not already granted. */
  requestPermission?: boolean;
  channelId?: string;
  channelName?: string;
  /** Numeric `AndroidImportance` value; defaults to `5` (`AndroidImportance.DEFAULT`). */
  androidImportance?: number;
  onError?: (err: unknown) => void;
}

const DEFAULT_CHANNEL_ID = 'default';
const DEFAULT_CHANNEL_NAME = 'Kinship';
const DEFAULT_ANDROID_IMPORTANCE = 5;

/**
 * Builds a pure `PushTokenSource` around an injected `expo-notifications`-shaped adapter.
 * Errors are caught and reported via `onError` so push issues never break the app.
 */
export function createExpoPushTokenSource(
  adapter: ExpoNotificationsAdapter,
  options: ExpoPushTokenSourceOptions = {},
): PushTokenSource {
  const mode = options.mode ?? 'expo';
  const requestPermission = options.requestPermission ?? true;
  const channelId = options.channelId ?? DEFAULT_CHANNEL_ID;
  const channelName = options.channelName ?? DEFAULT_CHANNEL_NAME;
  const androidImportance = options.androidImportance ?? DEFAULT_ANDROID_IMPORTANCE;

  return async () => {
    try {
      const platformParsed = DevicePlatformSchema.safeParse(adapter.platform);
      if (!platformParsed.success) return null;
      const platform = platformParsed.data;

      if (platform === 'android' && adapter.setNotificationChannelAsync) {
        await adapter.setNotificationChannelAsync(channelId, {
          name: channelName,
          importance: androidImportance,
        });
      }

      let permission = await adapter.getPermissionsAsync();
      if (permission.status !== 'granted') {
        if (!requestPermission) return null;
        permission = await adapter.requestPermissionsAsync();
        if (permission.status !== 'granted') return null;
      }

      if (mode === 'device') {
        if (!adapter.getDevicePushTokenAsync) return null;
        const deviceToken = await adapter.getDevicePushTokenAsync();
        const parsed = PushTokenSchema.safeParse(deviceToken.data);
        if (!parsed.success) return null;
        return { platform, pushToken: parsed.data };
      }

      const projectId = options.projectId?.trim();
      if (!projectId) return null;
      const expoToken = await adapter.getExpoPushTokenAsync({ projectId });
      const parsed = PushTokenSchema.safeParse(expoToken.data);
      if (!parsed.success) return null;
      return { platform, pushToken: parsed.data };
    } catch (err) {
      options.onError?.(err);
      return null;
    }
  };
}

/**
 * Registers the device push token with the broker when available and changed.
 * Returns the token currently registered (or `lastRegisteredToken` if unchanged,
 * or `null` if no token is available).
 */
export async function syncDevicePushToken(
  broker: BouncerClient,
  deviceId: string,
  source: PushTokenSource,
  lastRegisteredToken?: string | null,
): Promise<string | null> {
  const current = await source();
  if (!current) return null;
  if (current.pushToken === lastRegisteredToken) return current.pushToken;
  await broker.registerDevice({
    deviceId,
    platform: current.platform,
    pushToken: current.pushToken,
  });
  return current.pushToken;
}

/** Removes this device's push token from the broker (e.g. on sign-out). */
export async function clearDevicePushToken(broker: BouncerClient, deviceId: string): Promise<void> {
  await broker.unregisterDevice({ deviceId });
}

export interface PushRegistrationManagerDeps {
  store: PushRegistrationStore;
  source: PushTokenSource;
}

/**
 * Manages persisted push registration state per `(did, deviceId)` so the app
 * skips redundant `registerDevice` calls and re-registers on token rotation or account switch.
 */
export function createPushRegistrationManager(deps: PushRegistrationManagerDeps) {
  return {
    async register(
      broker: BouncerClient,
      did: string,
      deviceId: string,
    ): Promise<PushRegistrationRecord | null> {
      const validDid = DidSchema.parse(did);
      const validDeviceId = DeviceIdSchema.parse(deviceId);
      const existing = await deps.store.read();
      const sameBinding =
        existing !== null && existing.did === validDid && existing.deviceId === validDeviceId;
      const lastToken = sameBinding ? existing.pushToken : null;

      let fetched: { platform: DevicePlatform; pushToken: string } | null = null;
      const cachedSource: PushTokenSource = async () => {
        fetched = await deps.source();
        return fetched;
      };

      const registeredToken = await syncDevicePushToken(broker, validDeviceId, cachedSource, lastToken);
      if (!registeredToken || !fetched) return null;

      const { platform, pushToken } = fetched;
      if (sameBinding && existing.pushToken === pushToken && existing.platform === platform) {
        return existing;
      }

      const record: PushRegistrationRecord = PushRegistrationRecordSchema.parse({
        did: validDid,
        deviceId: validDeviceId,
        platform,
        pushToken,
      });
      await deps.store.write(record);
      return record;
    },

    async unregister(
      broker: BouncerClient,
      deviceId: string,
      opts: { bestEffort?: boolean } = {},
    ): Promise<boolean> {
      const validDeviceId = DeviceIdSchema.parse(deviceId);
      try {
        await clearDevicePushToken(broker, validDeviceId);
        return true;
      } catch (err) {
        if (opts.bestEffort) return false;
        throw err;
      } finally {
        await deps.store.clear();
      }
    },

    clearLocal(): Promise<void> {
      return deps.store.clear();
    },
  };
}
