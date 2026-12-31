import { BOUNCER_SERVICE_ID } from '@phonicfactory/bouncer-shared';

/**
 * Live sharing is unfinished, so nothing in `spaces/` runs unless a build sets
 * `EXPO_PUBLIC_SPACES=1`. Expo replaces the variable at build time, which only
 * works when it's written out in full like this.
 */
export const SPACES_ENABLED = process.env.EXPO_PUBLIC_SPACES === '1';

/**
 * Shared Bouncer endpoints (https://bouncer.phonicfactory.com).
 * Override at build time via `EXPO_PUBLIC_BOUNCER_URL`,
 * `EXPO_PUBLIC_BOUNCER_DID`, and `EXPO_PUBLIC_BOUNCER_SERVICE_ID`.
 *
 * Future OAuth scopes required in `apps/site/src/oauth-client-metadata.json` once
 * the site deploys coordinated with the mobile release (ADR 0007 — do NOT mutate
 * metadata prematurely):
 * - Spaces read/write for `app.kinship.space.channel` and `app.kinship.space.context`
 * - `rpc:com.phonicfactory.bouncer.createInvite?aud=did:web:bouncer.phonicfactory.com%23bouncer`
 * - `rpc:com.phonicfactory.bouncer.redeemInvite?aud=did:web:bouncer.phonicfactory.com%23bouncer`
 * - `rpc:com.phonicfactory.bouncer.listRequests?aud=did:web:bouncer.phonicfactory.com%23bouncer`
 * - `rpc:com.phonicfactory.bouncer.decideRequest?aud=did:web:bouncer.phonicfactory.com%23bouncer`
 * - `rpc:com.phonicfactory.bouncer.revoke?aud=did:web:bouncer.phonicfactory.com%23bouncer`
 * - `rpc:com.phonicfactory.bouncer.listAllowlist?aud=did:web:bouncer.phonicfactory.com%23bouncer`
 * - `rpc:com.phonicfactory.bouncer.watchSpaces?aud=did:web:bouncer.phonicfactory.com%23bouncer`
 * - `rpc:com.phonicfactory.bouncer.unwatchSpaces?aud=did:web:bouncer.phonicfactory.com%23bouncer`
 * - `rpc:com.phonicfactory.bouncer.listChanges?aud=did:web:bouncer.phonicfactory.com%23bouncer`
 * - `rpc:com.phonicfactory.bouncer.ackChanges?aud=did:web:bouncer.phonicfactory.com%23bouncer`
 * - `rpc:com.phonicfactory.bouncer.registerDevice?aud=did:web:bouncer.phonicfactory.com%23bouncer`
 * - `rpc:com.phonicfactory.bouncer.unregisterDevice?aud=did:web:bouncer.phonicfactory.com%23bouncer`
 * - `rpc:com.phonicfactory.bouncer.putSpacePolicy?aud=did:web:bouncer.phonicfactory.com%23bouncer`
 * - `rpc:com.phonicfactory.bouncer.deleteSpacePolicy?aud=did:web:bouncer.phonicfactory.com%23bouncer`
 * - `rpc:com.phonicfactory.bouncer.listSpacePolicies?aud=did:web:bouncer.phonicfactory.com%23bouncer`
 */
export const DEFAULT_BOUNCER_DID = 'did:web:bouncer.phonicfactory.com';
export const DEFAULT_BOUNCER_SERVICE_ID = BOUNCER_SERVICE_ID;
export const DEFAULT_BOUNCER_SERVICE_REF = `${DEFAULT_BOUNCER_DID}#${DEFAULT_BOUNCER_SERVICE_ID}`;
export const DEFAULT_BOUNCER_URL = 'https://bouncer.phonicfactory.com';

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

// Written out in full so Expo can replace them. It can't when `process.env` is passed around whole.
const BUILD_ENV = {
  EXPO_PUBLIC_BOUNCER_URL: process.env.EXPO_PUBLIC_BOUNCER_URL,
  EXPO_PUBLIC_BOUNCER_DID: process.env.EXPO_PUBLIC_BOUNCER_DID,
  EXPO_PUBLIC_BOUNCER_SERVICE_ID: process.env.EXPO_PUBLIC_BOUNCER_SERVICE_ID,
};

/** Resolves Bouncer endpoint configuration from `EXPO_PUBLIC_BOUNCER_*` env vars or defaults. */
export function resolveBouncerConfig(env: Record<string, string | undefined> = BUILD_ENV): BouncerConfig {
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
