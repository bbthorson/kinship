import type { AccountAgent } from '@atproto/lex-client';
import { BROKER_METHOD, NSID } from '@kinship/core';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../../broker/src/app';
import { MemoryStore } from '../../../broker/src/store';
import {
  BrokerError,
  createDirectBrokerTransport,
  createProxyBrokerTransport,
  KinshipBrokerClient,
} from './broker-client';

const ALICE = 'did:plc:alice';
const BOB = 'did:plc:bob';
const BROKER_DID = 'did:web:kinship.test';
const BROKER_REF = `${BROKER_DID}#kinship_broker`;
const BROKER_URL = 'https://kinship.test';
const CELL = `at:space/${ALICE}/app.kinship.space.channel/3kcell`;
const PHONE = '6f1c3a52-6b1e-4a53-9a0e-0d5c5a2f7b11';

function makeBrokerHarness() {
  const store = new MemoryStore();
  const app = createApp({
    store,
    brokerDid: BROKER_DID,
    publicBaseUrl: BROKER_URL,
    verifyCaller: async (req, lxm) => {
      const auth = req.headers.get('authorization');
      if (!auth?.startsWith('Bearer fake|')) return null;
      const [, did, tokenLxm] = auth.slice('Bearer '.length).split('|');
      if (tokenLxm !== lxm) return null;
      return did ?? null;
    },
  });

  const makeAgent = (did: `did:${string}:${string}`): AccountAgent => ({
    did,
    fetchHandler: async (path, init) => {
      const url = new URL(path, 'https://pds.test');
      const headers = new Headers(init.headers);
      if (url.pathname === '/xrpc/com.atproto.server.getServiceAuth') {
        const lxm = url.searchParams.get('lxm') ?? '';
        const aud = url.searchParams.get('aud') ?? '';
        if (aud !== BROKER_REF) {
          return new Response(JSON.stringify({ error: 'InvalidRequest', message: 'unexpected aud' }), { status: 400 });
        }
        return new Response(JSON.stringify({ token: `fake|${did}|${lxm}` }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (headers.get('atproto-proxy') === BROKER_REF) {
        const lxm = url.pathname.replace(/^\/xrpc\//, '');
        const proxiedHeaders = new Headers(headers);
        proxiedHeaders.set('authorization', `Bearer fake|${did}|${lxm}`);
        return app.request(`${url.pathname}${url.search}`, {
          method: init.method,
          headers: proxiedHeaders,
          body: init.body,
        });
      }
      return new Response(JSON.stringify({ error: 'InvalidRequest', message: 'unexpected path' }), { status: 400 });
    },
  });

  const directFetch: typeof globalThis.fetch = async (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url);
    return app.request(`${url.pathname}${url.search}`, {
      method: init?.method,
      headers: init?.headers,
      body: init?.body,
    });
  };

  return { store, makeAgent, directFetch };
}

describe('KinshipBrokerClient', () => {
  it('runs the full 1-on-1 XRPC flow over 1-hop proxy and optional 2-hop direct transport', async () => {
    const { makeAgent, directFetch } = makeBrokerHarness();
    const aliceAgent = makeAgent(ALICE);
    const bobAgent = makeAgent(BOB);
    const directPaths: string[] = [];

    const trackedDirectFetch: typeof globalThis.fetch = async (input, init) => {
      directPaths.push(new URL(typeof input === 'string' ? input : String(input)).pathname);
      return directFetch(input, init);
    };

    const alice = new KinshipBrokerClient({
      transport: createProxyBrokerTransport(aliceAgent, BROKER_REF),
      directTransport: createDirectBrokerTransport(aliceAgent, BROKER_URL, BROKER_REF, trackedDirectFetch),
    });
    const bob = new KinshipBrokerClient({
      transport: createProxyBrokerTransport(bobAgent, BROKER_REF),
      directTransport: createDirectBrokerTransport(bobAgent, BROKER_URL, BROKER_REF, trackedDirectFetch),
    });

    const invite = await alice.createInvite({
      bundleId: 'friends',
      spaceRefs: [CELL],
      maxUses: 1,
      ttlSeconds: 3600,
      approvalMode: 'auto',
      allowVcfFallback: false,
    });
    const redeemed = await bob.redeemInvite({ token: invite.token });
    expect(redeemed).toEqual({ status: 'granted', issuerDid: ALICE, spaceRefs: [CELL] });
    // Invite bearer token calls used direct transport rather than PDS proxy.
    expect(directPaths).toEqual([`/xrpc/${BROKER_METHOD.createInvite}`, `/xrpc/${BROKER_METHOD.redeemInvite}`]);

    const allowlist = await alice.listAllowlist({ space: CELL });
    expect(allowlist.items).toHaveLength(1);
    expect(allowlist.items[0]?.did).toBe(BOB);

    expect(await bob.registerDevice({ deviceId: PHONE, platform: 'android', pushToken: 'ExponentPushToken[1]' })).toEqual({
      registered: true,
    });
    const watches = await bob.watchSpaces({ deviceId: PHONE, spaceRefs: [CELL] });
    expect(watches.endpoint).toBe(BROKER_URL);
    expect(watches.items[0]?.spaceRef).toBe(CELL);

    expect(await bob.listChanges(PHONE)).toEqual({ items: [] });
    expect(await bob.unregisterDevice({ deviceId: PHONE })).toEqual({ unregistered: true });

    const revoked = await alice.revoke({ did: BOB, spaceRefs: [CELL] });
    expect(revoked).toEqual({ revoked: [CELL] });

    await expect(bob.watchSpaces({ deviceId: PHONE, spaceRefs: [CELL] })).rejects.toMatchObject({
      name: 'BrokerError',
      status: 403,
      error: 'NotAllowed',
    });
  });

  it('surfaces BrokerError on manual request conflicts and direct getServiceAuth failure', async () => {
    const { makeAgent, directFetch } = makeBrokerHarness();
    const alice = new KinshipBrokerClient({ transport: createProxyBrokerTransport(makeAgent(ALICE), BROKER_REF) });
    const bob = new KinshipBrokerClient({ transport: createProxyBrokerTransport(makeAgent(BOB), BROKER_REF) });

    const invite = await alice.createInvite({
      bundleId: 'work',
      spaceRefs: [CELL],
      maxUses: 1,
      ttlSeconds: 3600,
      approvalMode: 'manual',
      allowVcfFallback: false,
    });
    const pending = await bob.redeemInvite({ token: invite.token });
    expect(pending.status).toBe('pending');
    if (pending.status !== 'pending') return;

    const list = await alice.listRequests();
    expect(list.items).toHaveLength(1);
    expect(await alice.decideRequest({ id: pending.requestId, decision: 'approve' })).toEqual({
      id: pending.requestId,
      status: 'approved',
    });
    await expect(alice.decideRequest({ id: pending.requestId, decision: 'deny' })).rejects.toBeInstanceOf(BrokerError);

    // Direct transport fails cleanly if aud mismatch makes getServiceAuth return 400
    const badDirect = new KinshipBrokerClient({
      transport: createDirectBrokerTransport(makeAgent(ALICE), BROKER_URL, 'did:web:wrong#id', directFetch),
    });
    await expect(badDirect.listRequests()).rejects.toMatchObject({
      status: 400,
      error: 'InvalidRequest',
    });
    expect(NSID.spaceChannel).toBe('app.kinship.space.channel');
  });

  it('calls unwatchSpaces, space policy CRUD, and syncRingMembers over proxy transport', async () => {
    const { makeAgent } = makeBrokerHarness();
    const alice = new KinshipBrokerClient({ transport: createProxyBrokerTransport(makeAgent(ALICE), BROKER_REF) });
    const bob = new KinshipBrokerClient({ transport: createProxyBrokerTransport(makeAgent(BOB), BROKER_REF) });
    const conv = `at:space/${ALICE}/dev.antiphony.space.conversation/pair1`;

    const watched = await bob.watchSpaces({ deviceId: PHONE, spaceRefs: [conv] });
    expect(watched.items[0]?.spaceRef).toBe(conv);
    expect(await bob.unwatchSpaces({ deviceId: PHONE, spaceRefs: [conv] })).toEqual({ unwatched: [conv] });

    const { policy } = await alice.putSpacePolicy({ kind: 'pair', spaceRef: conv, peerDid: BOB, allowWrite: true });
    expect(policy.ownerDid).toBe(ALICE);
    expect(policy.allowWrite).toBe(true);
    expect((await alice.listSpacePolicies()).items).toHaveLength(1);
    expect(await alice.syncRingMembers({ members: [{ did: BOB, ring: 'support' }] })).toEqual({ count: 1 });
    expect(await alice.deleteSpacePolicy({ spaceRef: conv })).toEqual({ deleted: true });
  });
});
