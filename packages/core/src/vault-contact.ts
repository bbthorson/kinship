import { z } from 'zod';
import { DidSchema } from './invite';

/** Someone's AT Protocol account. The DID is permanent; the handle can change and is for display. */
export const LinkedAccountSchema = z.object({ did: DidSchema, handle: z.string().max(253) });
export type LinkedAccount = z.infer<typeof LinkedAccountSchema>;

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
  /** Confirmed by the user, never by Kinship on its own. */
  account: LinkedAccountSchema.optional(),
  /** The messaging app to use for them, by its id. */
  messageWith: z.string().max(100).optional(),
  /** What this friendship runs on: ids of grounds, the main one first. An id that's gone is ignored. */
  grounds: z.array(z.string()).optional(),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
});
export type VaultContact = z.infer<typeof VaultContactSchema>;
