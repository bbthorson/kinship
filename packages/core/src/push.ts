import { z } from 'zod';
import { DidSchema } from './invite';
import { ShareableSpaceRefSchema } from './space-ref';
import { DeviceIdSchema } from './watch';

/**
 * Push device registration and notification payload schemas.
 * Tokens accept Expo push tokens or raw FCM/APNs tokens so self-hosters can
 * swap the broker's PushProvider without changing the API or database schema.
 * No contact PII ever appears in a push payload.
 */
export const DevicePlatformSchema = z.enum(['android', 'ios']);
export type DevicePlatform = z.infer<typeof DevicePlatformSchema>;

export const PushTokenSchema = z.string().min(1).max(512);

export const RegisterDeviceSchema = z.object({
  deviceId: DeviceIdSchema,
  platform: DevicePlatformSchema,
  pushToken: PushTokenSchema,
});
export type RegisterDevice = z.infer<typeof RegisterDeviceSchema>;

export const UnregisterDeviceSchema = z.object({
  deviceId: DeviceIdSchema,
});
export type UnregisterDevice = z.infer<typeof UnregisterDeviceSchema>;

export const PushDeviceSchema = z.object({
  did: DidSchema,
  deviceId: DeviceIdSchema,
  platform: DevicePlatformSchema,
  pushToken: PushTokenSchema,
  updatedAt: z.number().int().nonnegative(),
});
export type PushDevice = z.infer<typeof PushDeviceSchema>;

export const PushPayloadSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('change'),
    spaceRef: ShareableSpaceRefSchema,
  }),
  z.object({
    kind: z.literal('redeemed'),
    requesterDid: DidSchema,
    bundleId: z.string().min(1).max(64),
  }),
  z.object({
    kind: z.literal('pending'),
    requesterDid: DidSchema,
    bundleId: z.string().min(1).max(64),
  }),
]);
export type PushPayload = z.infer<typeof PushPayloadSchema>;
