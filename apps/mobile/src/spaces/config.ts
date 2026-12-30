import { BOUNCER_SERVICE_ID } from '@phonicfactory/bouncer-shared';

/**
 * Shared Bouncer endpoints (https://bouncer.bbthorson.workers.dev).
 * Override at build time via `EXPO_PUBLIC_BOUNCER_URL`,
 * `EXPO_PUBLIC_BOUNCER_DID`, and `EXPO_PUBLIC_BOUNCER_SERVICE_ID`.
 *
 * Future OAuth scopes required in `apps/site/src/oauth-client-metadata.json` once
 * the site deploys coordinated with the mobile release (ADR 0007 — do NOT mutate
 * metadata prematurely):
 * - Spaces read/write for `app.kinship.space.channel` and `app.kinship.space.context`
 * - `rpc:com.phonicfactory.bouncer.createInvite?aud=did:web:bouncer.bbthorson.workers.dev%23bouncer`
 * - `rpc:com.phonicfactory.bouncer.redeemInvite?aud=did:web:bouncer.bbthorson.workers.dev%23bouncer`
 * - `rpc:com.phonicfactory.bouncer.listRequests?aud=did:web:bouncer.bbthorson.workers.dev%23bouncer`
 * - `rpc:com.phonicfactory.bouncer.decideRequest?aud=did:web:bouncer.bbthorson.workers.dev%23bouncer`
 * - `rpc:com.phonicfactory.bouncer.revoke?aud=did:web:bouncer.bbthorson.workers.dev%23bouncer`
 * - `rpc:com.phonicfactory.bouncer.listAllowlist?aud=did:web:bouncer.bbthorson.workers.dev%23bouncer`
 * - `rpc:com.phonicfactory.bouncer.watchSpaces?aud=did:web:bouncer.bbthorson.workers.dev%23bouncer`
 * - `rpc:com.phonicfactory.bouncer.unwatchSpaces?aud=did:web:bouncer.bbthorson.workers.dev%23bouncer`
 * - `rpc:com.phonicfactory.bouncer.listChanges?aud=did:web:bouncer.bbthorson.workers.dev%23bouncer`
 * - `rpc:com.phonicfactory.bouncer.ackChanges?aud=did:web:bouncer.bbthorson.workers.dev%23bouncer`
 * - `rpc:com.phonicfactory.bouncer.registerDevice?aud=did:web:bouncer.bbthorson.workers.dev%23bouncer`
 * - `rpc:com.phonicfactory.bouncer.unregisterDevice?aud=did:web:bouncer.bbthorson.workers.dev%23bouncer`
 * - `rpc:com.phonicfactory.bouncer.putSpacePolicy?aud=did:web:bouncer.bbthorson.workers.dev%23bouncer`
 * - `rpc:com.phonicfactory.bouncer.deleteSpacePolicy?aud=did:web:bouncer.bbthorson.workers.dev%23bouncer`
 * - `rpc:com.phonicfactory.bouncer.listSpacePolicies?aud=did:web:bouncer.bbthorson.workers.dev%23bouncer`
 * - `rpc:com.phonicfactory.bouncer.syncList?aud=did:web:bouncer.bbthorson.workers.dev%23bouncer`
 * - `rpc:com.phonicfactory.bouncer.deleteList?aud=did:web:bouncer.bbthorson.workers.dev%23bouncer`
 * - `rpc:com.phonicfactory.bouncer.listDidLists?aud=did:web:bouncer.bbthorson.workers.dev%23bouncer`
 */
export const DEFAULT_BOUNCER_DID = 'did:web:bouncer.bbthorson.workers.dev';
export const DEFAULT_BOUNCER_SERVICE_ID = BOUNCER_SERVICE_ID;
export const DEFAULT_BOUNCER_SERVICE_REF = `${DEFAULT_BOUNCER_DID}#${DEFAULT_BOUNCER_SERVICE_ID}`;
export const DEFAULT_BOUNCER_URL = 'https://bouncer.bbthorson.workers.dev';

export interface BouncerConfig {
  url: string;
  did: string;
  serviceId: string;
  serviceRef: string;
}

function nonEmpty(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

/** Resolves Bouncer endpoint configuration from `EXPO_PUBLIC_BOUNCER_*` env vars or defaults. */
export function resolveBouncerConfig(env: Record<string, string | undefined> = process.env): BouncerConfig {
  const url = (nonEmpty(env.EXPO_PUBLIC_BOUNCER_URL) ?? DEFAULT_BOUNCER_URL).replace(/\/+$/, '');
  const did = nonEmpty(env.EXPO_PUBLIC_BOUNCER_DID) ?? DEFAULT_BOUNCER_DID;
  const serviceId = nonEmpty(env.EXPO_PUBLIC_BOUNCER_SERVICE_ID) ?? DEFAULT_BOUNCER_SERVICE_ID;
  return {
    url,
    did,
    serviceId,
    serviceRef: `${did}#${serviceId}`,
  };
}
