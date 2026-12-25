import { z } from 'zod';

/**
 * Plaintext of `app.kinship.vault.contact`: what Kinship itself knows about a
 * person. Always sealed before it leaves the device. The other fields let
 * Kinship find the person again among the phone's contacts, whose own ids
 * change when contacts merge, re-sync or move to a new phone.
 */
export const VaultContactSchema = z.object({
  /** Kinship's id, used by the Dunbar log. Never changes. */
  id: z.uuid(),
  nativeId: z.string().optional(),
  name: z.string(),
  phones: z.array(z.string()).default([]),
  emails: z.array(z.string()).default([]),
  /** A private note: what to ask about next time. */
  next: z.string().max(2000).optional(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
});
export type VaultContact = z.infer<typeof VaultContactSchema>;
