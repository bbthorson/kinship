import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { P256Keypair } from '@atproto/crypto';
import type { AccountAgent } from '@atproto/lex-client';
import { l } from '@atproto/lex-schema';
import { managedspace, Spaces } from '@atproto/lex-space';
import { MAC_COVERED_HEADER, RECORD_MAC_PROFILE } from '@atproto/space';
import { BROKER_METHOD, NSID } from '../../../packages/core/src/nsid.ts';
import { startBrokerServer, type RunningBroker } from './broker-server.ts';
import { startLocalPlc } from './local-plc.ts';
import {
  type Actor,
  authorizeSpaceSync,
  countRegistrations,
  createAccount,
  createManagedSpace,
  forceLapseRegistration,
  getDelegationToken,
  getServiceAuth,
  putSpaceRecord,
  readSpaceRecordVerified,
  startLocalPds,
} from './pds-helper.ts';

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx]!;
}

function fmt(n: number): string {
  return n.toFixed(1);
}

async function mapLimit<T, R>(items: readonly T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  async function worker() {
    while (true) {
      const i = next++;
      if (i >= items.length) return;
      results[i] = await fn(items[i]!, i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
  return results;
}

async function brokerAuthed<T>(
  broker: RunningBroker,
  actor: Actor,
  lxm: string,
  method: 'GET' | 'POST',
  paramsOrBody?: Record<string, string> | unknown,
): Promise<{ status: number; body: T }> {
  const jwt = await getServiceAuth(actor, broker.did, lxm);
  const query =
    method === 'GET' && paramsOrBody && typeof paramsOrBody === 'object'
      ? `?${new URLSearchParams(paramsOrBody as Record<string, string>).toString()}`
      : '';
  const body = method === 'POST' ? paramsOrBody : undefined;
  const res = await fetch(`${broker.url}/xrpc/${lxm}${query}`, {
    method,
    headers: {
      authorization: `Bearer ${jwt}`,
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = (await res.json()) as T;
  return { status: res.status, body: json };
}

async function brokerProxied<T>(
  broker: RunningBroker,
  actor: Actor,
  lxm: string,
  method: 'GET' | 'POST',
  paramsOrBody?: Record<string, string> | unknown,
): Promise<{ status: number; body: T }> {
  const query =
    method === 'GET' && paramsOrBody && typeof paramsOrBody === 'object'
      ? `?${new URLSearchParams(paramsOrBody as Record<string, string>).toString()}`
      : '';
  const body = method === 'POST' ? paramsOrBody : undefined;
  const res = await fetch(`${actor.pdsUrl}/xrpc/${lxm}${query}`, {
    method,
    headers: {
      authorization: `Bearer ${actor.accessJwt}`,
      'atproto-proxy': broker.serviceRef,
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = (await res.json()) as T;
  return { status: res.status, body: json };
}

async function fetchWatchesBatched(
  broker: RunningBroker,
  recipient: Actor,
  deviceId: string,
  spaceRefs: string[],
): Promise<Map<string, { endpoint: string; token: string }>> {
  const out = new Map<string, { endpoint: string; token: string }>();
  for (let i = 0; i < spaceRefs.length; i += 32) {
    const batch = spaceRefs.slice(i, i + 32);
    const res = await brokerAuthed<{ endpoint: string; items: { spaceRef: string; token: string }[] }>(
      broker,
      recipient,
      BROKER_METHOD.watchSpaces,
      'POST',
      { deviceId, spaceRefs: batch },
    );
    assert.equal(res.status, 200, `watchSpaces failed: ${res.status} ${JSON.stringify(res.body)}`);
    for (const item of res.body.items) {
      out.set(item.spaceRef, { endpoint: res.body.endpoint, token: item.token });
    }
  }
  return out;
}

async function clearRegistrations(actor: Actor, space: string): Promise<void> {
  await actor.pds.ctx.actorStore.transact(actor.did, async (txn) => {
    const db = (txn.space as unknown as { db: { db: { deleteFrom: (t: string) => any } } }).db.db;
    await db.deleteFrom('space_notify_registration').where('space', '=', space).execute();
  });
}

async function main() {
  const plc = await startLocalPlc();
  const broker = await startBrokerServer(plc);
  const pds1 = await startLocalPds(plc, 'pds1');
  const pds2 = await startLocalPds(plc, 'pds2');

  try {
    console.log(`Local PLC:    ${plc.url}`);
    console.log(`Broker:       ${broker.url} (${broker.serviceRef})`);
    console.log(`PDS1 (issuer): ${pds1.url}`);
    console.log(`PDS2 (recip):  ${pds2.url}\n`);

    const alice = await createAccount(pds1, 'alice');
    const bob = await createAccount(pds2, 'bob');
    const credKeypair = await P256Keypair.create();

    // =========================================================================
    // SUITE 1: 1-on-1 end-to-end (0002, 0003, open-questions.md)
    // =========================================================================
    console.log('=== Suite 1: 1-on-1 End-to-End ===');
    const spaceSpecs: { spaceType: string; collection: string; record: Record<string, unknown> }[] = [
      { spaceType: NSID.spaceChannel, collection: NSID.cardChannel, record: { $type: NSID.cardChannel, label: 'Cell', value: { $type: `${NSID.cardChannel}#phone`, e164: '+15550000001', kind: 'mobile' } } },
      { spaceType: NSID.spaceChannel, collection: NSID.cardChannel, record: { $type: NSID.cardChannel, label: 'Work email', value: { $type: `${NSID.cardChannel}#email`, address: 'alice@work.test' } } },
      { spaceType: NSID.spaceChannel, collection: NSID.cardChannel, record: { $type: NSID.cardChannel, label: 'Birthday', value: { $type: `${NSID.cardChannel}#birthday`, month: 5, day: 14 } } },
      { spaceType: NSID.spaceContext, collection: NSID.cardContext, record: { $type: NSID.cardContext, name: 'Rugby', nickname: 'Ace' } },
      { spaceType: NSID.spaceContext, collection: NSID.cardContext, record: { $type: NSID.cardContext, name: 'Work', role: 'Engineer' } },
    ];
    const aliceSpaces: { ref: string; collection: string }[] = [];
    for (const spec of spaceSpecs) {
      const ref = await createManagedSpace(alice, spec.spaceType, broker.serviceRef);
      await putSpaceRecord(alice, ref, spec.collection, 'self', spec.record);
      aliceSpaces.push({ ref, collection: spec.collection });
    }
    const aliceRefs = aliceSpaces.map((s) => s.ref);
    const phoneSpace = aliceSpaces[0]!;

    // Verify getServiceAuth with custom lxm = app.kinship.broker.createInvite works end-to-end
    const inviteRes = await brokerAuthed<{ token: string; url: string; expiresAt: number }>(
      broker,
      alice,
      BROKER_METHOD.createInvite,
      'POST',
      {
        bundleId: 'rugby-plus-work',
        spaceRefs: aliceRefs,
        maxUses: 2,
        ttlSeconds: 3600,
        approvalMode: 'auto',
        allowVcfFallback: false,
      },
    );
    assert.equal(inviteRes.status, 200, `createInvite failed: ${inviteRes.status} ${JSON.stringify(inviteRes.body)}`);
    const inviteToken = inviteRes.body.token;

    const redeemRes = await brokerAuthed<{ status: string; issuerDid: string; spaceRefs: string[] }>(
      broker,
      bob,
      BROKER_METHOD.redeemInvite,
      'POST',
      { token: inviteToken },
    );
    assert.equal(redeemRes.status, 200, `redeemInvite failed: ${redeemRes.status} ${JSON.stringify(redeemRes.body)}`);
    assert.equal(redeemRes.body.status, 'granted');
    console.log(`PASS: getServiceAuth(app.kinship.broker.*) + XRPC auto invite/redeem accepted for 5 spaces`);

    // Verify real @atproto/pds@0.7.3 atproto-proxy for GET and POST XRPC calls
    const proxyDevId = randomUUID();
    const regProxy = await brokerProxied<{ registered: boolean }>(
      broker,
      bob,
      BROKER_METHOD.registerDevice,
      'POST',
      { deviceId: proxyDevId, platform: 'android', pushToken: 'ExponentPushToken[bench]' },
    );
    assert.equal(regProxy.status, 200, `proxied registerDevice failed: ${regProxy.status} ${JSON.stringify(regProxy.body)}`);
    assert.equal(regProxy.body.registered, true);
    const allowlistProxy = await brokerProxied<{ items: { spaceRef: string; did: string; grantedAt: number }[]; nextCursor: string | null }>(
      broker,
      alice,
      BROKER_METHOD.listAllowlist,
      'GET',
      { space: phoneSpace.ref },
    );
    assert.equal(allowlistProxy.status, 200, `proxied listAllowlist failed: ${allowlistProxy.status} ${JSON.stringify(allowlistProxy.body)}`);
    assert.equal(allowlistProxy.body.items.length, 1);
    assert.equal(allowlistProxy.body.items[0]!.did, bob.did);
    const watchProxy = await brokerProxied<{ endpoint: string; items: { spaceRef: string; token: string }[] }>(
      broker,
      bob,
      BROKER_METHOD.watchSpaces,
      'POST',
      { deviceId: proxyDevId, spaceRefs: [phoneSpace.ref] },
    );
    assert.equal(watchProxy.status, 200, `proxied watchSpaces failed: ${watchProxy.status} ${JSON.stringify(watchProxy.body)}`);
    const unregProxy = await brokerProxied<{ unregistered: boolean }>(
      broker,
      bob,
      BROKER_METHOD.unregisterDevice,
      'POST',
      { deviceId: proxyDevId },
    );
    assert.equal(unregProxy.status, 200);
    assert.equal(unregProxy.body.unregistered, true);
    console.log(`PASS: PDS atproto-proxy (${broker.serviceRef}) GET listAllowlist + POST registerDevice/watchSpaces/unregisterDevice`);

    // Measure 2-bundle (5-space) first-subscribe latency: sequential
    broker.metrics.reset();
    const devSeq = randomUUID();
    const seqWatches = await fetchWatchesBatched(broker, bob, devSeq, aliceRefs);
    const tSeq0 = performance.now();
    for (const s of aliceSpaces) {
      const del = await getDelegationToken(bob, s.ref);
      const auth = await authorizeSpaceSync(alice.pdsUrl, s.ref, credKeypair.did(), del, seqWatches.get(s.ref));
      assert.equal(auth.status, 200, `authorizeSpaceSync failed: ${JSON.stringify(auth)}`);
      const rec = await readSpaceRecordVerified(plc, alice, s.ref, s.collection, 'self', auth.credential!, credKeypair);
      assert.ok(rec.value, 'record value missing');
    }
    const seqMs = performance.now() - tSeq0;
    assert.equal(broker.metrics.checkAccessStatuses[200], 5);
    assert.equal(broker.metrics.confirmRegStatuses[200], 5);
    console.log(`PASS: 2-bundle (5-space) first-subscribe sequential: ${fmt(seqMs)} ms (checkAccess 200x5, confirmReg 200x5, MAC verified)`);

    // Measure 2-bundle (5-space) first-subscribe latency: concurrent (C = 5)
    broker.metrics.reset();
    const devConc = randomUUID();
    const concWatches = await fetchWatchesBatched(broker, bob, devConc, aliceRefs);
    const tConc0 = performance.now();
    await Promise.all(
      aliceSpaces.map(async (s) => {
        const del = await getDelegationToken(bob, s.ref);
        const auth = await authorizeSpaceSync(alice.pdsUrl, s.ref, credKeypair.did(), del, concWatches.get(s.ref));
        assert.equal(auth.status, 200);
        await readSpaceRecordVerified(plc, alice, s.ref, s.collection, 'self', auth.credential!, credKeypair);
      }),
    );
    const concMs = performance.now() - tConc0;
    assert.equal(broker.metrics.checkAccessStatuses[200], 5);
    assert.equal(broker.metrics.confirmRegStatuses[200], 5);
    console.log(`PASS: 2-bundle (5-space) first-subscribe concurrent (C=5): ${fmt(concMs)} ms (vs 1500 ms target)`);

    // Verify @atproto/lex-space@0.2.0 Spaces client end-to-end against real PDS + broker
    const makeActorAgent = (actor: Actor): AccountAgent => ({
      did: actor.did,
      fetchHandler: (path, init) =>
        fetch(`${actor.pdsUrl}${path}`, {
          ...init,
          headers: { ...Object.fromEntries(new Headers(init.headers).entries()), authorization: `Bearer ${actor.accessJwt}` },
        }),
    });
    const lexSpaces = new Spaces({
      safeFetch: globalThis.fetch,
      didResolver: {
        async resolve(did) {
          const res = await fetch(`${plc.url}/${encodeURIComponent(did)}`);
          if (!res.ok) throw new Error(`PLC resolve failed for ${did}: ${res.status}`);
          return (await res.json()) as Awaited<ReturnType<NonNullable<ConstructorParameters<typeof Spaces>[0]>['didResolver'] extends { resolve(d: any): infer R } ? () => R : never>>;
        },
      },
    });
    const channelLex = l.space('tid', NSID.spaceChannel, [l.record('literal:self', NSID.cardChannel, l.lexMap())]);
    const aliceLexSpace = await lexSpaces.createSpace(makeActorAgent(alice), channelLex, {
      policy: managedspace.policy.$build({ managingApp: broker.serviceRef }),
    });
    await aliceLexSpace.putRecord(
      { $type: NSID.cardChannel, label: 'LexCell', value: { $type: `${NSID.cardChannel}#phone`, e164: '+15559990001', kind: 'mobile' } },
      'self',
      { validate: false },
    );
    await broker.store.allow(alice.did, [aliceLexSpace.uri], bob.did, Date.now());
    const lexDevId = randomUUID();
    const lexWatches = await fetchWatchesBatched(broker, bob, lexDevId, [aliceLexSpace.uri]);
    const bobLexSpace = lexSpaces.openSpace(channelLex, aliceLexSpace.uri, {
      agent: makeActorAgent(bob),
      notifyRegistrationProvider: async (space) => {
        const w = lexWatches.get(space.toString());
        return w ? { endpoint: w.endpoint as `${string}:${string}`, token: w.token } : undefined;
      },
    });
    const lexRead = await bobLexSpace.getRecord(NSID.cardChannel, 'self', { repo: alice.did });
    assert.equal((lexRead.body.value.value as { e164: string }).e164, '+15559990001');
    console.log(`PASS: @atproto/lex-space@0.2.0 createSpace + putRecord + notifyRegistrationProvider + MAC-verified getRecord`);

    // Live update relay (repoWrite)
    broker.metrics.reset();
    await putSpaceRecord(alice, phoneSpace.ref, NSID.cardChannel, 'self', {
      $type: NSID.cardChannel,
      label: 'Cell',
      value: { $type: `${NSID.cardChannel}#phone`, e164: '+15550000002', kind: 'mobile' },
    });
    await pds1.pds.ctx.backgroundQueue.processAll();
    const repoWriteEvents = broker.metrics.notifyEvents.filter(
      (e) => e.space === phoneSpace.ref && e.updateType === 'com.atproto.space.defs#repoWrite' && e.status === 200,
    );
    assert.ok(repoWriteEvents.length >= 2, `expected >=2 repoWrite notices, got ${JSON.stringify(broker.metrics.notifyEvents)}`);

    const changes1 = await brokerAuthed<{ items: { spaceRef: string; changedAt: number }[] }>(
      broker,
      bob,
      BROKER_METHOD.listChanges,
      'GET',
      { deviceId: devConc },
    );
    assert.equal(changes1.status, 200);
    assert.equal(changes1.body.items.length, 1);
    assert.equal(changes1.body.items[0]!.spaceRef, phoneSpace.ref);

    // Re-read updated phone number
    const delUpd = await getDelegationToken(bob, phoneSpace.ref);
    const authUpd = await authorizeSpaceSync(alice.pdsUrl, phoneSpace.ref, credKeypair.did(), delUpd, concWatches.get(phoneSpace.ref));
    assert.equal(authUpd.status, 200);
    const updatedRec = await readSpaceRecordVerified(plc, alice, phoneSpace.ref, NSID.cardChannel, 'self', authUpd.credential!, credKeypair);
    assert.equal((updatedRec.value.value as { e164: string }).e164, '+15550000002');

    const ack1 = await brokerProxied<{ acked: number }>(
      broker,
      bob,
      BROKER_METHOD.ackChanges,
      'POST',
      { deviceId: devConc, changes: changes1.body.items },
    );
    assert.equal(ack1.status, 200);
    const changesAfterAck = await brokerAuthed<{ items: { spaceRef: string; changedAt: number }[] }>(
      broker,
      bob,
      BROKER_METHOD.listChanges,
      'GET',
      { deviceId: devConc },
    );
    assert.equal(changesAfterAck.body.items.length, 0);
    console.log(`PASS: live repoWrite notifySpaceUpdate -> listChanges -> MAC-verified read -> proxied ackChanges`);

    // Lapsed registration -> registrationExpired notice (0002 gate #2)
    broker.metrics.reset();
    const lapsedCount = await forceLapseRegistration(pds1.pds, alice.did, phoneSpace.ref, broker.url);
    assert.equal(lapsedCount, 2);
    await putSpaceRecord(alice, phoneSpace.ref, NSID.cardChannel, 'self', {
      $type: NSID.cardChannel,
      label: 'Cell',
      value: { $type: `${NSID.cardChannel}#phone`, e164: '+15550000003', kind: 'mobile' },
    });
    await pds1.pds.ctx.backgroundQueue.processAll();
    const expiredEvents = broker.metrics.notifyEvents.filter(
      (e) => e.space === phoneSpace.ref && e.updateType === 'com.atproto.space.notifySpaceUpdate#registrationExpired' && e.status === 200,
    );
    assert.equal(expiredEvents.length, 2, `expected 2 registrationExpired notices, got ${JSON.stringify(broker.metrics.notifyEvents)}`);
    const changesExp = await brokerAuthed<{ items: { spaceRef: string; changedAt: number }[] }>(
      broker,
      bob,
      BROKER_METHOD.listChanges,
      'GET',
      { deviceId: devConc },
    );
    assert.equal(changesExp.body.items.length, 1);
    // Re-subscribe clears expiry state
    const delResub = await getDelegationToken(bob, phoneSpace.ref);
    const authResub = await authorizeSpaceSync(alice.pdsUrl, phoneSpace.ref, credKeypair.did(), delResub, concWatches.get(phoneSpace.ref));
    assert.equal(authResub.status, 200);
    await brokerAuthed(broker, bob, BROKER_METHOD.ackChanges, 'POST', {
      deviceId: devConc,
      changes: changesExp.body.items,
    });
    console.log(`PASS: lapsed registration -> registrationExpired notice -> listChanges -> re-subscribe`);

    // Revocation -> SpaceNotFound drops devConc, and broker 400 on registrationExpired drops lapsed devSeq (0003)
    const delSeqResub = await getDelegationToken(bob, phoneSpace.ref);
    const authSeqResub = await authorizeSpaceSync(alice.pdsUrl, phoneSpace.ref, credKeypair.did(), delSeqResub, seqWatches.get(phoneSpace.ref));
    assert.equal(authSeqResub.status, 200);
    const regsBeforeRevoke = await countRegistrations(pds1.pds, alice.did, phoneSpace.ref);
    assert.equal(regsBeforeRevoke, 2);
    const revRes = await brokerAuthed<{ revoked: string[] }>(
      broker,
      alice,
      BROKER_METHOD.revoke,
      'POST',
      { did: bob.did, spaceRefs: [phoneSpace.ref] },
    );
    assert.equal(revRes.status, 200);

    const delDenied = await getDelegationToken(bob, phoneSpace.ref);
    const authDenied = await authorizeSpaceSync(alice.pdsUrl, phoneSpace.ref, credKeypair.did(), delDenied, concWatches.get(phoneSpace.ref));
    assert.equal(authDenied.status, 400);
    assert.equal(authDenied.error, 'SpaceNotFound');
    assert.equal(await countRegistrations(pds1.pds, alice.did, phoneSpace.ref), 1);

    // Remaining registration (devSeq) lapses -> next update sends registrationExpired -> broker 400 -> PDS unregisters it
    await forceLapseRegistration(pds1.pds, alice.did, phoneSpace.ref, broker.url);
    broker.metrics.reset();
    await putSpaceRecord(alice, phoneSpace.ref, NSID.cardChannel, 'self', {
      $type: NSID.cardChannel,
      label: 'Cell',
      value: { $type: `${NSID.cardChannel}#phone`, e164: '+15550000004', kind: 'mobile' },
    });
    await pds1.pds.ctx.backgroundQueue.processAll();
    assert.equal(broker.metrics.notifyStatuses[400], 1, `expected broker 400 on revoked watch, got ${JSON.stringify(broker.metrics.notifyEvents)}`);
    const regsAfterRevoke = await countRegistrations(pds1.pds, alice.did, phoneSpace.ref);
    assert.equal(regsAfterRevoke, 0, `expected PDS to drop revoked registrations, still has ${regsAfterRevoke}`);
    console.log(`PASS: revocation -> SpaceNotFound drops active (2->1) + broker 400 drops lapsed (1->0)`);

    // =========================================================================
    // SUITE 4 (run early on fresh Alice context space): CORS + exposed MAC headers
    // =========================================================================
    console.log('\n=== Suite 4: PDS CORS Preflight & Exposed MAC Headers ===');
    const corsSpace = aliceSpaces[3]!;
    const reqHeaders = 'authorization, atproto-space-audience, signature, signature-input, accept-signature';
    const localOpt = await fetch(`${alice.pdsUrl}/xrpc/com.atproto.space.getRecord`, {
      method: 'OPTIONS',
      headers: {
        origin: 'https://groups.example.com',
        'access-control-request-method': 'GET',
        'access-control-request-headers': reqHeaders,
      },
    });
    assert.equal(localOpt.status, 204);
    assert.equal(localOpt.headers.get('access-control-allow-origin'), '*');
    const allowHdrs = (localOpt.headers.get('access-control-allow-headers') ?? '').toLowerCase();
    for (const h of ['authorization', 'atproto-space-audience', 'signature', 'signature-input', 'accept-signature']) {
      assert.ok(allowHdrs.includes(h), `missing CORS allow header: ${h} in "${allowHdrs}"`);
    }
    const delCors = await getDelegationToken(bob, corsSpace.ref);
    const authCors = await authorizeSpaceSync(alice.pdsUrl, corsSpace.ref, credKeypair.did(), delCors);
    assert.equal(authCors.status, 200);
    const recCors = await readSpaceRecordVerified(plc, alice, corsSpace.ref, corsSpace.collection, 'self', authCors.credential!, credKeypair, {
      origin: 'https://groups.example.com',
    });
    assert.equal(recCors.headers.get('access-control-allow-origin'), '*');
    const exposed = (recCors.headers.get('access-control-expose-headers') ?? '').toLowerCase();
    for (const h of [MAC_COVERED_HEADER[RECORD_MAC_PROFILE], 'signature-input', 'signature']) {
      assert.ok(exposed.includes(h), `missing CORS expose header: ${h} in "${exposed}"`);
    }
    console.log(`PASS: local PDS OPTIONS 204 + allow-origin: * + expose-headers: ${exposed}`);

    try {
      const liveOpt = await fetch('https://morel.us-east.host.bsky.network/xrpc/com.atproto.space.getRecord', {
        method: 'OPTIONS',
        headers: {
          origin: 'https://groups.example.com',
          'access-control-request-method': 'GET',
          'access-control-request-headers': reqHeaders,
        },
        signal: AbortSignal.timeout(5000),
      });
      console.log(
        `LIVE: morel.us-east.host.bsky.network OPTIONS -> ${liveOpt.status}, allow-origin=${liveOpt.headers.get('access-control-allow-origin')}, allow-headers=${liveOpt.headers.get('access-control-allow-headers')}`,
      );
    } catch (err) {
      console.log(`LIVE: morel.us-east.host.bsky.network check skipped (${err instanceof Error ? err.message : String(err)})`);
    }

    // =========================================================================
    // SUITE 3: Per-space watch registration scaling (50 / 100 / 250 / 500)
    // =========================================================================
    console.log('\n=== Suite 3: Per-Space Watch Registration Scaling ===');
    const watchSpace = await createManagedSpace(alice, NSID.spaceChannel, broker.serviceRef);
    await putSpaceRecord(alice, watchSpace, NSID.cardChannel, 'self', {
      $type: NSID.cardChannel,
      label: 'Club phone',
      value: { $type: `${NSID.cardChannel}#phone`, e164: '+15551110000', kind: 'mobile' },
    });
    await broker.store.allow(alice.did, [watchSpace], bob.did, Date.now());

    const watchMilestones = [50, 100, 250, 500];
    let registeredSoFar = 0;
    const tRegStart = performance.now();
    for (const target of watchMilestones) {
      const count = target - registeredSoFar;
      const ids = Array.from({ length: count }, () => randomUUID());
      await mapLimit(ids, 20, async (deviceId) => {
        const w = await fetchWatchesBatched(broker, bob, deviceId, [watchSpace]);
        const del = await getDelegationToken(bob, watchSpace);
        const auth = await authorizeSpaceSync(alice.pdsUrl, watchSpace, credKeypair.did(), del, w.get(watchSpace));
        assert.equal(auth.status, 200, `watch registration failed at N=${target}: ${JSON.stringify(auth)}`);
      });
      registeredSoFar = target;
      const stored = await countRegistrations(pds1.pds, alice.did, watchSpace);
      assert.equal(stored, target, `expected ${target} regs stored, got ${stored}`);
      console.log(`PASS: N=${target} watches registered (cumulative ${fmt(performance.now() - tRegStart)} ms)`);
    }

    broker.metrics.reset();
    await putSpaceRecord(alice, watchSpace, NSID.cardChannel, 'self', {
      $type: NSID.cardChannel,
      label: 'Club phone',
      value: { $type: `${NSID.cardChannel}#phone`, e164: '+15551110001', kind: 'mobile' },
    });
    const tActiveFanout = performance.now();
    await pds1.pds.ctx.backgroundQueue.processAll();
    const activeFanoutMs = performance.now() - tActiveFanout;
    const active200 = broker.metrics.notifyEvents.filter((e) => e.space === watchSpace && e.updateType === 'com.atproto.space.defs#repoWrite' && e.status === 200).length;
    assert.equal(active200, 500, `expected 500 active repoWrite notices, got ${active200}`);
    console.log(
      `PASS: N=500 active notifySpaceUpdate fan-out: ${fmt(activeFanoutMs)} ms (broker p50=${fmt(percentile(broker.metrics.notifyMs, 50))} ms, p95=${fmt(percentile(broker.metrics.notifyMs, 95))} ms)`,
    );

    broker.metrics.reset();
    const lapsedAll = await forceLapseRegistration(pds1.pds, alice.did, watchSpace, broker.url);
    assert.equal(lapsedAll, 500);
    await putSpaceRecord(alice, watchSpace, NSID.cardChannel, 'self', {
      $type: NSID.cardChannel,
      label: 'Club phone',
      value: { $type: `${NSID.cardChannel}#phone`, e164: '+15551110002', kind: 'mobile' },
    });
    const tLapsedFanout = performance.now();
    await pds1.pds.ctx.backgroundQueue.processAll();
    const lapsedFanoutMs = performance.now() - tLapsedFanout;
    const lapsed200 = broker.metrics.notifyEvents.filter(
      (e) => e.space === watchSpace && e.updateType === 'com.atproto.space.notifySpaceUpdate#registrationExpired' && e.status === 200,
    ).length;
    assert.equal(lapsed200, 500, `expected 500 registrationExpired notices, got ${lapsed200}`);
    console.log(
      `PASS: N=500 lapsed registrationExpired fan-out: ${fmt(lapsedFanoutMs)} ms (broker p50=${fmt(percentile(broker.metrics.notifyMs, 50))} ms, p95=${fmt(percentile(broker.metrics.notifyMs, 95))} ms)`,
    );

    // =========================================================================
    // SUITE 2: Model B+ M x K cold-join fan-out (M = 25, 50, 100, 250; K = 3)
    // =========================================================================
    console.log('\n=== Suite 2: Model B+ M x K Cold-Join Fan-Out (K=3) ===');
    const MAX_M = 250;
    const K = 3;
    console.log(`Seeding ${MAX_M} members x ${K} spaces (${MAX_M * K} total spaces) across PDS1 & PDS2...`);
    const tSeed = performance.now();
    const members: { actor: Actor; spaces: string[] }[] = [];
    const memberIndices = Array.from({ length: MAX_M }, (_, i) => i);
    await mapLimit(memberIndices, 10, async (i) => {
      const targetPds = i % 2 === 0 ? pds1 : pds2;
      const actor = await createAccount(targetPds, `mem${String(i).padStart(3, '0')}`);
      const spaces: string[] = [];
      for (let k = 0; k < K; k++) {
        const ref = await createManagedSpace(actor, NSID.spaceChannel, broker.serviceRef);
        await putSpaceRecord(actor, ref, NSID.cardChannel, 'self', {
          $type: NSID.cardChannel,
          label: `Channel ${k}`,
          value: { $type: `${NSID.cardChannel}#phone`, e164: `+1555${String(i).padStart(3, '0')}${String(k).padStart(4, '0')}`, kind: 'mobile' },
        });
        spaces.push(ref);
      }
      await broker.store.allow(actor.did, spaces, bob.did, Date.now());
      members[i] = { actor, spaces };
    });
    console.log(`Seeded ${MAX_M * K} spaces in ${fmt(performance.now() - tSeed)} ms.\n`);

    type BenchRun = { m: number; concurrency: number };
    const runs: BenchRun[] = [
      { m: 25, concurrency: 10 },
      { m: 50, concurrency: 10 },
      { m: 100, concurrency: 1 },
      { m: 100, concurrency: 10 },
      { m: 100, concurrency: 25 },
      { m: 250, concurrency: 10 },
    ];

    console.log('M   | C  | Spaces | Total ms | 1st-10 ms | Space p50 | Space p95 | checkAccess p50/p95 | Err | WAN 60ms | LTE 100ms');
    console.log('----|----|--------|----------|-----------|-----------|-----------|---------------------|-----|----------|----------');

    for (const run of runs) {
      const slice = members.slice(0, run.m);
      const tasks = slice.flatMap((m, memberIdx) => m.spaces.map((space) => ({ actor: m.actor, space, memberIdx })));
      const allRefs = tasks.map((t) => t.space);

      // Clean any prior registrations on these spaces so every run measures a true cold join.
      await mapLimit(tasks, 25, (t) => clearRegistrations(t.actor, t.space));
      broker.metrics.reset();

      const devId = randomUUID();
      const watches = await fetchWatchesBatched(broker, bob, devId, allRefs);

      const spaceTimes: number[] = [];
      const memberDone = new Array<number>(run.m).fill(0);
      let completedMembers = 0;
      let first10Ms = 0;
      let errors = 0;

      const t0 = performance.now();
      await mapLimit(tasks, run.concurrency, async (task) => {
        const ts0 = performance.now();
        try {
          const del = await getDelegationToken(bob, task.space);
          const auth = await authorizeSpaceSync(task.actor.pdsUrl, task.space, credKeypair.did(), del, watches.get(task.space));
          assert.equal(auth.status, 200, `status ${auth.status} ${auth.error}`);
          await readSpaceRecordVerified(plc, task.actor, task.space, NSID.cardChannel, 'self', auth.credential!, credKeypair);
          spaceTimes.push(performance.now() - ts0);
          memberDone[task.memberIdx] = (memberDone[task.memberIdx] ?? 0) + 1;
          if (memberDone[task.memberIdx] === K) {
            completedMembers++;
            if (completedMembers === 10 && first10Ms === 0) {
              first10Ms = performance.now() - t0;
            }
          }
        } catch (err) {
          errors++;
          console.error(`ERROR m=${run.m} c=${run.concurrency} space=${task.space}:`, err);
        }
      });
      const totalMs = performance.now() - t0;
      assert.equal(errors, 0, `encountered ${errors} errors for M=${run.m}, C=${run.concurrency}`);

      // Each space performs 3 sequential client-to-PDS round-trips (getDelegationToken, authorizeSpaceSync, getRecord),
      // plus authorizeSpaceSync internally performs 2 server-to-server broker round-trips on first subscribe.
      // Conservative projection: (spaces / C) * (3 * clientRtt + 2 * serverRtt_est=20ms).
      const waves = Math.ceil(tasks.length / run.concurrency);
      const wan60s = (waves * (3 * 60 + 2 * 20)) / 1000;
      const lte100s = (waves * (3 * 100 + 2 * 20)) / 1000;

      console.log(
        `${String(run.m).padEnd(3)} | ${String(run.concurrency).padEnd(2)} | ${String(tasks.length).padEnd(6)} | ${fmt(totalMs).padStart(8)} | ${fmt(first10Ms).padStart(9)} | ${fmt(percentile(spaceTimes, 50)).padStart(9)} | ${fmt(percentile(spaceTimes, 95)).padStart(9)} | ${`${fmt(percentile(broker.metrics.checkAccessMs, 50))}/${fmt(percentile(broker.metrics.checkAccessMs, 95))} ms`.padStart(19)} | ${String(errors).padStart(3)} | ${`${wan60s.toFixed(1)}s`.padStart(8)} | ${`${lte100s.toFixed(1)}s`.padStart(9)}`,
      );
    }

    console.log('\nAll 4 benchmark suites PASSED.');
  } finally {
    await Promise.allSettled([pds1.close(), pds2.close(), broker.close(), plc.close()]);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
