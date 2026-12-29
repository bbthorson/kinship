import { z } from 'zod';
import { DidSchema } from './invite';
import { WatchableSpaceRefSchema } from './space-ref';

/**
 * Rings eligible for composable managed-space access policies.
 * `dormant` is intentionally excluded: dormant contacts never receive ring-backed access.
 */
export const ACCESS_RINGS = ['support', 'sympathy', 'affinity', 'clan'] as const;
export const AccessRingSchema = z.enum(ACCESS_RINGS);
export type AccessRing = (typeof ACCESS_RINGS)[number];

/** Numeric closeness order; lower ranks are closer and satisfy wider `maxRing` policies. */
export const RING_RANK: Record<AccessRing, number> = {
  support: 0,
  sympathy: 1,
  affinity: 2,
  clan: 3,
};

export const PairSpacePolicySchema = z.object({
  kind: z.literal('pair'),
  spaceRef: WatchableSpaceRefSchema,
  peerDid: DidSchema,
  allowWrite: z.boolean().default(false),
});

export const RingSpacePolicySchema = z.object({
  kind: z.literal('ring'),
  spaceRef: WatchableSpaceRefSchema,
  maxRing: AccessRingSchema,
  allowWrite: z.boolean().default(false),
});

export const SpacePolicySchema = z.discriminatedUnion('kind', [PairSpacePolicySchema, RingSpacePolicySchema]);
export type SpacePolicy = z.infer<typeof SpacePolicySchema>;

export const StoredSpacePolicySchema = z.discriminatedUnion('kind', [
  PairSpacePolicySchema.extend({ ownerDid: DidSchema, updatedAt: z.number().int().nonnegative() }),
  RingSpacePolicySchema.extend({ ownerDid: DidSchema, updatedAt: z.number().int().nonnegative() }),
]);
export type StoredSpacePolicy = z.infer<typeof StoredSpacePolicySchema>;

export const PutSpacePolicySchema = SpacePolicySchema;
export type PutSpacePolicy = z.infer<typeof PutSpacePolicySchema>;

export const DeleteSpacePolicySchema = z.object({
  spaceRef: WatchableSpaceRefSchema,
});
export type DeleteSpacePolicy = z.infer<typeof DeleteSpacePolicySchema>;

export const ListSpacePoliciesResponseSchema = z.object({
  items: z.array(StoredSpacePolicySchema),
});
export type ListSpacePoliciesResponse = z.infer<typeof ListSpacePoliciesResponseSchema>;

export const MAX_RING_MEMBERS = 500;

export const RingMemberSchema = z.object({
  did: DidSchema,
  ring: AccessRingSchema,
});
export type RingMember = z.infer<typeof RingMemberSchema>;

export const SyncRingMembersSchema = z.object({
  members: z
    .array(RingMemberSchema)
    .max(MAX_RING_MEMBERS)
    .refine((members) => new Set(members.map((m) => m.did)).size === members.length, 'duplicate member DID'),
});
export type SyncRingMembers = z.infer<typeof SyncRingMembersSchema>;

/**
 * Pure policy evaluator for `com.atproto.managedspace.checkAccess`.
 * Kept self-contained so it can move cleanly into a shared worker/service later.
 */
export function evaluateSpacePolicy(
  policy: SpacePolicy,
  requesterDid: string,
  memberRing?: AccessRing | null,
): { read: boolean; write: boolean } {
  if (policy.kind === 'pair') {
    return requesterDid === policy.peerDid
      ? { read: true, write: policy.allowWrite }
      : { read: false, write: false };
  }
  if (memberRing != null && RING_RANK[memberRing] <= RING_RANK[policy.maxRing]) {
    return { read: true, write: policy.allowWrite };
  }
  return { read: false, write: false };
}
