import type { AccountAgent } from '@atproto/lex-client';
import {
  type AllowlistPage,
  AllowlistPageSchema,
  BROKER_METHOD,
  type CreateInvite,
  type DecideRequest,
  type DevicePlatform,
  DidSchema,
  ListSpacePoliciesResponseSchema,
  type PutSpacePolicy,
  type RedeemInvite,
  type RingMember,
  ShareableSpaceRefSchema,
  type SpaceChange,
  SpaceChangeSchema,
  type StoredSpacePolicy,
  StoredSpacePolicySchema,
  WatchableSpaceRefSchema,
} from '@kinship/core';
import { z } from 'zod';

export class BrokerError extends Error {
  override name = 'BrokerError';
  constructor(
    readonly status: number,
    readonly error: string,
    override readonly message: string,
  ) {
    super(message || `${status} ${error}`);
  }
}

export interface BrokerRequestInit {
  method: 'GET' | 'POST';
  params?: Record<string, string>;
  body?: unknown;
}

export type BrokerTransport = (lxm: string, init: BrokerRequestInit) => Promise<Response>;

const XrpcErrorSchema = z.object({
  error: z.string(),
  message: z.string().optional(),
});

const CreateInviteResponseSchema = z.object({
  token: z.string(),
  url: z.string(),
  expiresAt: z.number().int(),
});
export type CreateInviteResponse = z.infer<typeof CreateInviteResponseSchema>;

const RedeemInviteResponseSchema = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('granted'),
    issuerDid: DidSchema,
    spaceRefs: z.array(ShareableSpaceRefSchema),
  }),
  z.object({
    status: z.literal('pending'),
    requestId: z.string(),
  }),
]);
export type RedeemInviteResponse = z.infer<typeof RedeemInviteResponseSchema>;

const PendingRequestSchema = z.object({
  id: z.string(),
  issuerDid: DidSchema,
  requesterDid: DidSchema,
  bundleId: z.string(),
  spaceRefs: z.array(ShareableSpaceRefSchema),
  createdAt: z.number().int(),
  status: z.enum(['pending', 'approved', 'denied']),
});
export type BrokerPendingRequest = z.infer<typeof PendingRequestSchema>;

const ListRequestsResponseSchema = z.object({
  items: z.array(PendingRequestSchema),
  nextCursor: z.string().nullable(),
});

const DecideRequestResponseSchema = z.object({
  id: z.string(),
  status: z.enum(['approved', 'denied']),
});

const RevokeResponseSchema = z.object({
  revoked: z.array(ShareableSpaceRefSchema),
});

const UriStringSchema = z.string().refine((v): v is `${string}:${string}` => /^[a-z][a-z0-9+.-]*:/.test(v), 'not a URI');

const WatchSpacesResponseSchema = z.object({
  endpoint: UriStringSchema,
  items: z.array(z.object({ spaceRef: WatchableSpaceRefSchema, token: z.string() })),
});
export type WatchSpacesResponse = z.infer<typeof WatchSpacesResponseSchema>;

const UnwatchSpacesResponseSchema = z.object({
  unwatched: z.array(WatchableSpaceRefSchema),
});

const PutSpacePolicyResponseSchema = z.object({
  policy: StoredSpacePolicySchema,
});

const DeleteSpacePolicyResponseSchema = z.object({
  deleted: z.boolean(),
});

const SyncRingMembersResponseSchema = z.object({
  count: z.number().int().nonnegative(),
});

const ListChangesResponseSchema = z.object({
  items: z.array(SpaceChangeSchema),
});

const AckChangesResponseSchema = z.object({
  acked: z.number().int().nonnegative(),
});

const RegisterDeviceResponseSchema = z.object({
  registered: z.literal(true),
});

const UnregisterDeviceResponseSchema = z.object({
  unregistered: z.literal(true),
});

const ServiceAuthResponseSchema = z.object({
  token: z.string(),
});

function buildPath(lxm: string, params?: Record<string, string>): `/${string}` {
  const qs = params && Object.keys(params).length > 0 ? `?${new URLSearchParams(params).toString()}` : '';
  return `/xrpc/${lxm}${qs}`;
}

/**
 * 1-hop broker transport via the user's PDS `atproto-proxy` header.
 * The PDS verifies OAuth `rpc:` scope, mints the service-auth JWT, and forwards
 * `/xrpc/<lxm>` directly to `<brokerDid>#kinship_broker`.
 */
export function createProxyBrokerTransport(agent: AccountAgent, brokerServiceRef: string): BrokerTransport {
  return (lxm, init) => {
    const headers: Record<string, string> = {
      'atproto-proxy': brokerServiceRef,
      ...(init.body !== undefined ? { 'content-type': 'application/json' } : {}),
    };
    return agent.fetchHandler(buildPath(lxm, init.params), {
      method: init.method,
      headers,
      ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
    });
  };
}

/**
 * 2-hop direct broker transport via `com.atproto.server.getServiceAuth`.
 * Useful for bearer-token calls (`createInvite`, `redeemInvite`) so invite
 * tokens never traverse PDS proxy logs.
 */
export function createDirectBrokerTransport(
  agent: AccountAgent,
  brokerUrl: string,
  brokerServiceRef: string,
  fetchFn: typeof globalThis.fetch = globalThis.fetch,
): BrokerTransport {
  const base = brokerUrl.replace(/\/+$/, '');
  return async (lxm, init) => {
    const authRes = await agent.fetchHandler(
      buildPath('com.atproto.server.getServiceAuth', { aud: brokerServiceRef, lxm }),
      { method: 'GET' },
    );
    const authBody: unknown = await authRes.json().catch(() => undefined);
    if (!authRes.ok) {
      const err = XrpcErrorSchema.safeParse(authBody);
      throw new BrokerError(authRes.status, err.data?.error ?? 'ServiceAuthError', err.data?.message ?? 'failed to get service auth token');
    }
    const { token } = ServiceAuthResponseSchema.parse(authBody);
    const headers: Record<string, string> = {
      authorization: `Bearer ${token}`,
      ...(init.body !== undefined ? { 'content-type': 'application/json' } : {}),
    };
    return fetchFn(`${base}${buildPath(lxm, init.params)}`, {
      method: init.method,
      headers,
      ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
    });
  };
}

export interface KinshipBrokerClientOptions {
  /** Default transport (typically 1-hop PDS `atproto-proxy`). */
  transport: BrokerTransport;
  /** Optional direct transport for invite bearer-token calls (`createInvite`, `redeemInvite`). */
  directTransport?: BrokerTransport;
}

export class KinshipBrokerClient {
  private readonly transport: BrokerTransport;
  private readonly directTransport: BrokerTransport;

  constructor(opts: KinshipBrokerClientOptions) {
    this.transport = opts.transport;
    this.directTransport = opts.directTransport ?? opts.transport;
  }

  private async call<T>(
    transport: BrokerTransport,
    lxm: string,
    init: BrokerRequestInit,
    schema: z.ZodType<T>,
  ): Promise<T> {
    const res = await transport(lxm, init);
    const body: unknown = await res.json().catch(() => undefined);
    if (!res.ok) {
      const err = XrpcErrorSchema.safeParse(body);
      throw new BrokerError(res.status, err.data?.error ?? 'BrokerError', err.data?.message ?? `HTTP ${res.status}`);
    }
    return schema.parse(body);
  }

  createInvite(input: CreateInvite): Promise<CreateInviteResponse> {
    return this.call(this.directTransport, BROKER_METHOD.createInvite, { method: 'POST', body: input }, CreateInviteResponseSchema);
  }

  redeemInvite(input: RedeemInvite): Promise<RedeemInviteResponse> {
    return this.call(this.directTransport, BROKER_METHOD.redeemInvite, { method: 'POST', body: input }, RedeemInviteResponseSchema);
  }

  listRequests(): Promise<{ items: BrokerPendingRequest[]; nextCursor: string | null }> {
    return this.call(this.transport, BROKER_METHOD.listRequests, { method: 'GET' }, ListRequestsResponseSchema);
  }

  decideRequest(input: DecideRequest): Promise<{ id: string; status: 'approved' | 'denied' }> {
    return this.call(this.transport, BROKER_METHOD.decideRequest, { method: 'POST', body: input }, DecideRequestResponseSchema);
  }

  revoke(input: { did: string; spaceRefs: string[] }): Promise<{ revoked: string[] }> {
    return this.call(this.transport, BROKER_METHOD.revoke, { method: 'POST', body: input }, RevokeResponseSchema);
  }

  listAllowlist(query: { space?: string; did?: string; limit?: number; cursor?: string } = {}): Promise<AllowlistPage> {
    const params: Record<string, string> = {};
    if (query.space) params.space = query.space;
    if (query.did) params.did = query.did;
    if (query.limit !== undefined) params.limit = String(query.limit);
    if (query.cursor) params.cursor = query.cursor;
    return this.call(this.transport, BROKER_METHOD.listAllowlist, { method: 'GET', params }, AllowlistPageSchema);
  }

  watchSpaces(input: { deviceId: string; spaceRefs: string[] }): Promise<WatchSpacesResponse> {
    return this.call(this.transport, BROKER_METHOD.watchSpaces, { method: 'POST', body: input }, WatchSpacesResponseSchema);
  }

  unwatchSpaces(input: { deviceId: string; spaceRefs: string[] }): Promise<{ unwatched: string[] }> {
    return this.call(this.transport, BROKER_METHOD.unwatchSpaces, { method: 'POST', body: input }, UnwatchSpacesResponseSchema);
  }

  listChanges(deviceId: string): Promise<{ items: SpaceChange[] }> {
    return this.call(this.transport, BROKER_METHOD.listChanges, { method: 'GET', params: { deviceId } }, ListChangesResponseSchema);
  }

  ackChanges(input: { deviceId: string; changes: SpaceChange[] }): Promise<{ acked: number }> {
    return this.call(this.transport, BROKER_METHOD.ackChanges, { method: 'POST', body: input }, AckChangesResponseSchema);
  }

  registerDevice(input: { deviceId: string; platform: DevicePlatform; pushToken: string }): Promise<{ registered: true }> {
    return this.call(this.transport, BROKER_METHOD.registerDevice, { method: 'POST', body: input }, RegisterDeviceResponseSchema);
  }

  unregisterDevice(input: { deviceId: string }): Promise<{ unregistered: true }> {
    return this.call(this.transport, BROKER_METHOD.unregisterDevice, { method: 'POST', body: input }, UnregisterDeviceResponseSchema);
  }

  putSpacePolicy(input: PutSpacePolicy): Promise<{ policy: StoredSpacePolicy }> {
    return this.call(this.transport, BROKER_METHOD.putSpacePolicy, { method: 'POST', body: input }, PutSpacePolicyResponseSchema);
  }

  deleteSpacePolicy(input: { spaceRef: string }): Promise<{ deleted: boolean }> {
    return this.call(this.transport, BROKER_METHOD.deleteSpacePolicy, { method: 'POST', body: input }, DeleteSpacePolicyResponseSchema);
  }

  listSpacePolicies(): Promise<{ items: StoredSpacePolicy[] }> {
    return this.call(this.transport, BROKER_METHOD.listSpacePolicies, { method: 'GET' }, ListSpacePoliciesResponseSchema);
  }

  syncRingMembers(input: { members: RingMember[] }): Promise<{ count: number }> {
    return this.call(this.transport, BROKER_METHOD.syncRingMembers, { method: 'POST', body: input }, SyncRingMembersResponseSchema);
  }
}
