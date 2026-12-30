import type { AccountAgent } from '@atproto/lex-client';
import { BOUNCER_METHOD } from '@phonicfactory/bouncer-shared';
import { describe, expect, it } from 'vitest';
import { BouncerError, createBouncerClient } from './bouncer-client';
import { DEFAULT_BOUNCER_SERVICE_REF, DEFAULT_BOUNCER_URL } from './config';

const ALICE = 'did:plc:alice';
const BOB = 'did:plc:bob';
const CELL = `at:space/${ALICE}/app.kinship.space.channel/3kcell`;
const CONV = `at:space/${ALICE}/dev.antiphony.space.conversation/pair1`;
const PHONE = '6f1c3a52-6b1e-4a53-9a0e-0d5c5a2f7b11';

interface RecordedCall {
  channel: 'proxy' | 'serviceAuth' | 'direct';
  method: string;
  url: string;
  headers: Record<string, string>;
  body: unknown;
}

function makeHarness(opts: {
  serviceAuthStatus?: number;
  serviceAuthBody?: unknown;
  responder?: (lxm: string, call: RecordedCall) => { status: number; body: unknown };
} = {}) {
  const calls: RecordedCall[] = [];

  const respond = (lxm: string, call: RecordedCall): Response => {
    const custom = opts.responder?.(lxm, call);
    if (custom) {
      return new Response(JSON.stringify(custom.body), {
        status: custom.status,
        headers: { 'content-type': 'application/json' },
      });
    }
    switch (lxm) {
      case BOUNCER_METHOD.createInvite:
        return json({ token: 'inv-tok', url: `${DEFAULT_BOUNCER_URL}/i/inv-tok`, expiresAt: 1_900_000_000_000 });
      case BOUNCER_METHOD.redeemInvite:
        return json({ status: 'granted', issuerDid: ALICE, spaceRefs: [CELL] });
      case BOUNCER_METHOD.listRequests:
        return json({ items: [], nextCursor: null });
      case BOUNCER_METHOD.decideRequest:
        return json({ id: 'req-1', status: 'approved' });
      case BOUNCER_METHOD.revoke:
        return json({ revoked: [CELL] });
      case BOUNCER_METHOD.listAllowlist:
        return json({ items: [{ spaceRef: CELL, did: BOB, grantedAt: 100 }], nextCursor: null });
      case BOUNCER_METHOD.watchSpaces:
        return json({ endpoint: DEFAULT_BOUNCER_URL, items: [{ spaceRef: CELL, token: 'w-tok' }] });
      case BOUNCER_METHOD.unwatchSpaces:
        return json({ unwatched: [CONV] });
      case BOUNCER_METHOD.listChanges:
        return json({ items: [] });
      case BOUNCER_METHOD.ackChanges:
        return json({ acked: 1 });
      case BOUNCER_METHOD.registerDevice:
        return json({ registered: true });
      case BOUNCER_METHOD.unregisterDevice:
        return json({ unregistered: true });
      case BOUNCER_METHOD.putSpacePolicy:
        return json({
          policy: { kind: 'pair', spaceRef: CONV, peerDid: BOB, allowWrite: true, ownerDid: ALICE, updatedAt: 100 },
        });
      case BOUNCER_METHOD.deleteSpacePolicy:
        return json({ deleted: true });
      case BOUNCER_METHOD.listSpacePolicies:
        return json({ items: [] });
      case BOUNCER_METHOD.syncList:
        return json({ ownerDid: ALICE, listKey: 'kinship:support', count: 1 });
      case BOUNCER_METHOD.deleteList:
        return json({ deleted: true });
      case BOUNCER_METHOD.listDidLists:
        return json({ ownerDid: ALICE, items: [{ listKey: 'kinship:support', memberCount: 1, updatedAt: 100 }] });
      default:
        return json({ error: 'NotFound', message: `unhandled ${lxm}` }, 404);
    }
  };

  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

  const parseBody = (raw: BodyInit | null | undefined): unknown =>
    typeof raw === 'string' && raw.length > 0 ? JSON.parse(raw) : undefined;

  const agent: AccountAgent = {
    did: ALICE,
    fetchHandler: async (path, init) => {
      const url = new URL(path, 'https://pds.test');
      const headers = Object.fromEntries(new Headers(init.headers).entries());
      if (url.pathname === '/xrpc/com.atproto.server.getServiceAuth') {
        const call: RecordedCall = {
          channel: 'serviceAuth',
          method: init.method ?? 'GET',
          url: `${url.pathname}${url.search}`,
          headers,
          body: undefined,
        };
        calls.push(call);
        if (opts.serviceAuthStatus && opts.serviceAuthStatus >= 400) {
          return json(opts.serviceAuthBody ?? { error: 'InvalidRequest', message: 'bad aud' }, opts.serviceAuthStatus);
        }
        return json({ token: `jwt-${url.searchParams.get('lxm') ?? ''}` });
      }
      const lxm = url.pathname.replace(/^\/xrpc\//, '');
      const call: RecordedCall = {
        channel: 'proxy',
        method: init.method ?? 'GET',
        url: `${url.pathname}${url.search}`,
        headers,
        body: parseBody(init.body),
      };
      calls.push(call);
      return respond(lxm, call);
    },
  };

  const fetchFn: typeof globalThis.fetch = async (input, init) => {
    const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const url = new URL(urlStr);
    const lxm = url.pathname.replace(/^\/xrpc\//, '');
    const call: RecordedCall = {
      channel: 'direct',
      method: init?.method ?? 'GET',
      url: urlStr,
      headers: Object.fromEntries(new Headers(init?.headers).entries()),
      body: parseBody(init?.body),
    };
    calls.push(call);
    return respond(lxm, call);
  };

  return { calls, agent, fetchFn };
}

describe('createBouncerClient', () => {
  it('routes invite bearer calls directly via getServiceAuth and all other calls via atproto-proxy', async () => {
    const { calls, agent, fetchFn } = makeHarness();
    const client = createBouncerClient(agent, { fetchFn });

    const invite = await client.createInvite({
      bundleId: 'friends',
      spaceRefs: [CELL],
      maxUses: 1,
      ttlSeconds: 3600,
      approvalMode: 'auto',
      allowVcfFallback: false,
    });
    expect(invite.token).toBe('inv-tok');

    const redeemed = await client.redeemInvite({ token: invite.token });
    expect(redeemed).toEqual({ status: 'granted', issuerDid: ALICE, spaceRefs: [CELL] });

    // Confirm invite calls used 2-hop getServiceAuth -> direct Bouncer URL with com.phonicfactory.bouncer.*
    expect(calls.slice(0, 4).map((c) => [c.channel, c.url])).toEqual([
      [
        'serviceAuth',
        `/xrpc/com.atproto.server.getServiceAuth?aud=${encodeURIComponent(DEFAULT_BOUNCER_SERVICE_REF)}&lxm=${BOUNCER_METHOD.createInvite}`,
      ],
      ['direct', `${DEFAULT_BOUNCER_URL}/xrpc/${BOUNCER_METHOD.createInvite}`],
      [
        'serviceAuth',
        `/xrpc/com.atproto.server.getServiceAuth?aud=${encodeURIComponent(DEFAULT_BOUNCER_SERVICE_REF)}&lxm=${BOUNCER_METHOD.redeemInvite}`,
      ],
      ['direct', `${DEFAULT_BOUNCER_URL}/xrpc/${BOUNCER_METHOD.redeemInvite}`],
    ]);
    expect(calls[1]?.headers.authorization).toBe(`Bearer jwt-${BOUNCER_METHOD.createInvite}`);
    expect(calls[3]?.headers.authorization).toBe(`Bearer jwt-${BOUNCER_METHOD.redeemInvite}`);

    await client.listRequests();
    await client.decideRequest({ id: 'req-1', decision: 'approve' });
    await client.revoke({ did: BOB, spaceRefs: [CELL] });
    await client.listAllowlist({ space: CELL });
    await client.watchSpaces({ deviceId: PHONE, spaceRefs: [CELL] });
    await client.unwatchSpaces({ deviceId: PHONE, spaceRefs: [CONV] });
    await client.listChanges(PHONE);
    await client.ackChanges({ deviceId: PHONE, changes: [{ spaceRef: CELL, changedAt: 10 }] });
    await client.registerDevice({ deviceId: PHONE, platform: 'android', pushToken: 'ExponentPushToken[1]' });
    await client.unregisterDevice({ deviceId: PHONE });
    await client.putSpacePolicy({ kind: 'pair', spaceRef: CONV, peerDid: BOB, allowWrite: true });
    await client.deleteSpacePolicy({ spaceRef: CONV });
    await client.listSpacePolicies();
    await client.syncList({ listKey: 'kinship:support', memberDids: [BOB] });
    await client.deleteList({ listKey: 'kinship:support' });
    await client.listDidLists({ namespace: 'kinship' });

    const proxyCalls = calls.slice(4);
    expect(proxyCalls).toHaveLength(16);
    for (const call of proxyCalls) {
      expect(call.channel).toBe('proxy');
      expect(call.headers['atproto-proxy']).toBe(DEFAULT_BOUNCER_SERVICE_REF);
      expect(call.url).toMatch(/^\/xrpc\/com\.phonicfactory\.bouncer\./);
    }
  });

  it('surfaces BouncerError for proxy XRPC errors and getServiceAuth failures', async () => {
    const proxyErr = makeHarness({
      responder: () => ({ status: 403, body: { error: 'NotAllowed', message: 'revoked' } }),
    });
    const c1 = createBouncerClient(proxyErr.agent, { fetchFn: proxyErr.fetchFn });
    await expect(c1.watchSpaces({ deviceId: PHONE, spaceRefs: [CELL] })).rejects.toMatchObject({
      name: 'BouncerError',
      status: 403,
      code: 'NotAllowed',
      message: 'revoked',
    });

    const authErr = makeHarness({
      serviceAuthStatus: 400,
      serviceAuthBody: { error: 'InvalidRequest', message: 'unexpected aud' },
    });
    const c2 = createBouncerClient(authErr.agent, { fetchFn: authErr.fetchFn });
    await expect(c2.redeemInvite({ token: 'abc' })).rejects.toBeInstanceOf(BouncerError);
  });
});
