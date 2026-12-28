import {
  MemoryReplayGuard,
  resetDidKeyCache,
  seedDidKeyCache,
  verifyServiceAuth,
  type AuthStore,
  type ReplayGuard,
  type ServiceAuthFailure,
} from '@bbthorson/atproto-cf-auth/service-auth';
import type { DidResolver } from './did-resolver';

/**
 * Thin Kinship broker adapter over `@bbthorson/atproto-cf-auth/service-auth`.
 *
 * Imports strictly from the `/service-auth` subpath (never the root or
 * `/server`) so OAuth dependencies stay out of the Worker bundle.
 */

export const MAX_TOKEN_LIFETIME_S = 60 * 60;

export { MemoryReplayGuard, resetDidKeyCache, seedDidKeyCache };
export type { ReplayGuard };

export type AuthFailure = 'missing' | ServiceAuthFailure;

export type AuthResult = { ok: true; did: string } | { ok: false; reason: AuthFailure };

export interface ServiceAuthOptions {
  /** The broker's own DID, e.g. did:web:broker.example. */
  audience: string;
  /** The broker's service id in its DID doc; `${audience}#${serviceId}` is also accepted as aud. */
  serviceId: string;
  replay: ReplayGuard;
  store?: AuthStore;
  /** Optional custom DID resolver (e.g. for local HTTP PLC harnesses like `tools/spaces-bench`). */
  resolver?: DidResolver;
  fetchImpl?: typeof fetch;
  plcDirectoryUrl?: string;
  maxLifetimeSec?: number;
  now?: () => number;
}

export function createServiceAuthVerifier(opts: ServiceAuthOptions) {
  const expectedAudience = opts.audience
    ? ([opts.audience, `${opts.audience}#${opts.serviceId}`] as const)
    : undefined;
  const maxLifetimeSec = opts.maxLifetimeSec ?? MAX_TOKEN_LIFETIME_S;
  const resolveDidKey = opts.resolver
    ? (iss: string) => opts.resolver!.signingKey(iss)
    : undefined;

  return async function verify(authorization: string | undefined | null, lxm: string): Promise<AuthResult> {
    if (!authorization?.startsWith('Bearer ')) return { ok: false, reason: 'missing' };
    const token = authorization.slice(7).trim();

    const result = await verifyServiceAuth(token, {
      expectedAudience,
      expectedLxm: lxm,
      replayGuard: opts.replay,
      requireJti: true,
      maxLifetimeSec,
      ...(opts.store !== undefined ? { store: opts.store } : {}),
      ...(resolveDidKey !== undefined ? { resolveDidKey } : {}),
      ...(opts.fetchImpl !== undefined ? { fetchImpl: opts.fetchImpl } : {}),
      ...(opts.plcDirectoryUrl !== undefined ? { plcDirectoryUrl: opts.plcDirectoryUrl } : {}),
      ...(opts.now !== undefined ? { nowSec: Math.floor(opts.now() / 1000) } : {}),
    });

    if (!result.ok) return result;
    return { ok: true, did: result.iss };
  };
}
