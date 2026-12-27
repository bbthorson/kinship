import type { DevicePlatform } from '@kinship/core';
import type { KinshipBrokerClient } from './broker-client';

/**
 * Pluggable token source so `expo-notifications` can be wired once EAS/FCM
 * credentials exist without requiring native push config during Milestone 0.
 */
export type PushTokenSource = () => Promise<{ platform: DevicePlatform; pushToken: string } | null>;

/**
 * Registers the device push token with the broker when available and changed.
 * Returns the token currently registered (or `lastRegisteredToken` if unchanged,
 * or `null` if no token is available).
 */
export async function syncDevicePushToken(
  broker: KinshipBrokerClient,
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
export async function clearDevicePushToken(broker: KinshipBrokerClient, deviceId: string): Promise<void> {
  await broker.unregisterDevice({ deviceId });
}
