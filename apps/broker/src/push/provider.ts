import type { DevicePlatform, PushPayload } from '@kinship/core';

/**
 * Pluggable push-delivery port shaped like direct FCM/APNs so self-hosters
 * can swap in their own FCM/APNs adapter without changing the broker API or DB.
 */
export interface PushMessage {
  to: {
    deviceId: string;
    platform: DevicePlatform;
    pushToken: string;
  };
  delivery: 'background' | 'alert';
  notification?: {
    title: string;
    body: string;
  };
  data: PushPayload;
  collapseKey?: string;
}

export interface PushSendResult {
  /** Tokens reported permanently invalid (e.g. DeviceNotRegistered) for pruning. */
  invalidTokens: string[];
}

export interface PushProvider {
  send(messages: readonly PushMessage[]): Promise<PushSendResult>;
}
