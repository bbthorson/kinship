import { PutSpacePolicySchema, type PutSpacePolicy } from '@phonicfactory/bouncer-shared';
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

/** Bouncer `did_lists` namespace owned by Kinship (single-colon `<namespace>:<name>` keys). */
export const KINSHIP_LIST_NAMESPACE = 'kinship' as const;

export const RING_LIST_KEY: Record<AccessRing, string> = {
  support: `${KINSHIP_LIST_NAMESPACE}:support`,
  sympathy: `${KINSHIP_LIST_NAMESPACE}:sympathy`,
  affinity: `${KINSHIP_LIST_NAMESPACE}:affinity`,
  clan: `${KINSHIP_LIST_NAMESPACE}:clan`,
};

export function ringListKey(ring: AccessRing): string {
  return RING_LIST_KEY[ring];
}

/** Returns the Bouncer `did_lists` keys covering `maxRing` and every closer ring. */
export function listKeysForMaxRing(maxRing: AccessRing): string[] {
  return ACCESS_RINGS.filter((r) => RING_RANK[r] <= RING_RANK[maxRing]).map(ringListKey);
}

/** Kinship-level policy input that enforces vault-space exclusion before mapping to Bouncer. */
export const KinshipSpacePolicyInputSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('pair'),
    spaceRef: WatchableSpaceRefSchema,
    peerDid: DidSchema,
    allowWrite: z.boolean().default(false),
  }),
  z.object({
    kind: z.literal('ring'),
    spaceRef: WatchableSpaceRefSchema,
    maxRing: AccessRingSchema,
    allowWrite: z.boolean().default(false),
  }),
]);
export type KinshipSpacePolicyInput = z.input<typeof KinshipSpacePolicyInputSchema>;

/** Validates a Kinship policy (rejecting vault spaces) and maps `ring` to Bouncer `list` policy. */
export function toBouncerSpacePolicy(input: KinshipSpacePolicyInput): PutSpacePolicy {
  const parsed = KinshipSpacePolicyInputSchema.parse(input);
  if (parsed.kind === 'pair') {
    return PutSpacePolicySchema.parse(parsed);
  }
  return PutSpacePolicySchema.parse({
    kind: 'list',
    spaceRef: parsed.spaceRef,
    listKeys: listKeysForMaxRing(parsed.maxRing),
    allowWrite: parsed.allowWrite,
  });
}

export {
  AllowlistSpacePolicySchema,
  CheckListMembershipResponseSchema,
  CheckListMembershipSchema,
  DeleteListResponseSchema,
  DeleteListSchema,
  DeleteSpacePolicyResponseSchema,
  DeleteSpacePolicySchema,
  DidListSummarySchema,
  evaluateSpacePolicy,
  LIST_KEY_RE,
  ListDidListsQuerySchema,
  ListDidListsResponseSchema,
  ListKeySchema,
  ListSpacePoliciesResponseSchema,
  ListSpacePolicySchema,
  MAX_LIST_MEMBERS,
  MAX_POLICY_LISTS,
  NAMESPACE_RE,
  NamespaceSchema,
  PairSpacePolicySchema,
  parseListKey,
  PutSpacePolicyResponseSchema,
  PutSpacePolicySchema,
  SpacePolicySchema,
  StoredSpacePolicySchema,
  SyncListResponseSchema,
  SyncListSchema,
  type CheckListMembership,
  type CheckListMembershipResponse,
  type DeleteList,
  type DeleteListResponse,
  type DeleteSpacePolicy,
  type DeleteSpacePolicyResponse,
  type DidListSummary,
  type ListDidListsQuery,
  type ListDidListsResponse,
  type ListKey,
  type ListSpacePoliciesResponse,
  type ParsedListKey,
  type PutSpacePolicy,
  type PutSpacePolicyResponse,
  type SpacePolicy,
  type StoredSpacePolicy,
  type SyncList,
  type SyncListResponse,
} from '@phonicfactory/bouncer-shared';
