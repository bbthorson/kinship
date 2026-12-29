import { z } from 'zod';
import { WatchableSpaceRefSchema } from './space-ref';

/**
 * Space watches (decision 0002). A recipient's device asks the broker for a
 * notify token per space, then registers the broker's endpoint with the
 * issuer's PDS itself. The broker hears that a space changed, never what changed.
 */
export const DeviceIdSchema = z.uuid();

export const MAX_WATCHES_PER_DEVICE = 512;

export const CreateWatchesSchema = z.object({
  /** Random, generated on install. Each device registers separately. */
  deviceId: DeviceIdSchema,
  spaceRefs: z.array(WatchableSpaceRefSchema).min(1).max(32).transform((r) => [...new Set(r)]),
});

export const UnwatchSpacesSchema = z.object({
  deviceId: DeviceIdSchema,
  spaceRefs: z.array(WatchableSpaceRefSchema).min(1).max(32).transform((r) => [...new Set(r)]),
});
export type UnwatchSpaces = z.infer<typeof UnwatchSpacesSchema>;

export const MAX_CHANGES = 100;

export const SpaceChangeSchema = z.object({ spaceRef: WatchableSpaceRefSchema, changedAt: z.number().int() });
export type SpaceChange = z.infer<typeof SpaceChangeSchema>;

/** Sent once the device has pulled. A change newer than `changedAt` stays pending. */
export const AckChangesSchema = z.object({
  deviceId: DeviceIdSchema,
  changes: z.array(SpaceChangeSchema).min(1).max(MAX_CHANGES),
});
