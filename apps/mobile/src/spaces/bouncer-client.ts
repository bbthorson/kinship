import type { AccountAgent } from '@atproto/lex-client';
import {
  type AccountAgent as BouncerAccountAgent,
  BouncerClient,
  type BouncerClientOptions,
  BouncerError,
  type BouncerRequestInit,
  type BouncerTransport,
  createDirectBouncerTransport,
  createProxyBouncerTransport,
} from '@phonicfactory/bouncer-client';
import { resolveBouncerConfig } from './config';

export {
  BouncerClient,
  BouncerError,
  createDirectBouncerTransport,
  createProxyBouncerTransport,
  type BouncerClientOptions,
  type BouncerRequestInit,
  type BouncerTransport,
};

/**
 * Bridges `@atproto/lex-client`'s `AccountAgent` (required `init: RequestInit`)
 * to `@phonicfactory/bouncer-client`'s `AccountAgent` (optional `init?: RequestInit`).
 */
export function toBouncerAgent(agent: AccountAgent): BouncerAccountAgent {
  return {
    fetchHandler: (path, init) => agent.fetchHandler(path, init ?? {}),
  };
}

export interface CreateBouncerClientOptions {
  bouncerUrl?: string;
  bouncerServiceRef?: string;
  fetchFn?: typeof globalThis.fetch;
}

/**
 * Builds a `BouncerClient` using 1-hop PDS `atproto-proxy` for standard calls
 * and 2-hop direct `getServiceAuth` bearer auth for invite token calls.
 */
export function createBouncerClient(agent: AccountAgent, opts: CreateBouncerClientOptions = {}): BouncerClient {
  const defaults = resolveBouncerConfig();
  const url = opts.bouncerUrl ?? defaults.url;
  const serviceRef = opts.bouncerServiceRef ?? defaults.serviceRef;
  const bouncerAgent = toBouncerAgent(agent);
  return new BouncerClient({
    transport: createProxyBouncerTransport(bouncerAgent, serviceRef),
    directTransport: createDirectBouncerTransport(bouncerAgent, url, serviceRef, opts.fetchFn),
  });
}
