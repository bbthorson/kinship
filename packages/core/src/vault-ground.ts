import { z } from 'zod';

export const GROUND_NAME_MAX = 40;

/**
 * Plaintext of a ground: a private label for what a friendship runs on, such as
 * Rugby or Family (decision 0010). Written by the user, never worked out by
 * Kinship, and always sealed before it leaves the device.
 */
export const VaultGroundSchema = z.object({
  id: z.uuid(),
  name: z.string().trim().min(1).max(GROUND_NAME_MAX),
  /** The kind of flower its people have. Open, so one from a newer version survives. */
  flower: z.string().max(100),
  /** The usual number of days between talks. */
  rhythmDays: z.number().positive().optional(),
  /** Times when going quiet means nothing. */
  breaks: z.array(z.object({ from: z.number().int(), until: z.number().int() })).default([]),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
});
export type VaultGround = z.infer<typeof VaultGroundSchema>;
