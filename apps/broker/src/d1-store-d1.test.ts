import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { AllowlistPageSchema, BROKER_METHOD, type SpaceChange } from '@kinship/core';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createApp } from './app';
import { D1ReplayGuard } from '@bbthorson/atproto-cf-auth/service-auth';
import { D1Store } from './d1-store';
import { createPushDispatcher } from './push/dispatcher';
import type { PushMessage, PushProvider } from './push/provider';

const here = dirname(fileURLToPath(import.meta.url));
const migrationsDir = join(here, '../migrations');

const ALICE = 'did:plc:alice';
const BOB = 'did:plc:bob';
const CAROL = 'did:plc:carol';
const DAVE = 'did:plc:dave';
const CELL = `at:space/${ALICE}/app.kinship.space.channel/3kcell`;
const RUGBY = `at:space/${ALICE}/app.kinship.space.context/3krugby`;
const WORK = `at:space/${ALICE}/app.kinship.space.context/3kwork`;
const CAROL_SPACE = `at:space/${CAROL}/app.kinship.space.channel/3kcarol`;
const PHONE = '6f1c3a52-6b1e-4a53-9a0e-0d5c5a2f7b11';
const TABLET = '0b8f5f0e-52f4-4f0e-8f0c-3b1f0f6f2c22';
const NOTIFY = '/xrpc/com.atproto.space.notifySpaceUpdate';
const update = { $type: 'com.atproto.space.notifySpaceUpdate#registrationExpired', spaceRev: '3kabc' };

const xrpc = (method: string, query?: Record<string, string>) =>
  `/xrpc/${method}${query ? `?${new URLSearchParams(query)}` : ''}`;

function toSqlInput(value: unknown): SQLInputValue {
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'bigint' ||
    value instanceof Uint8Array
  ) {
    return value;
  }
  throw new TypeError(`unsupported SQL parameter type: ${typeof value}`);
}

interface AdapterStatement {
  readonly query: string;
  readonly values: SQLInputValue[];
  bind(...values: unknown[]): AdapterStatement;
  first(colName?: string): Promise<unknown>;
  all(): Promise<{ success: true; results: Record<string, unknown>[]; meta: Record<string, unknown> }>;
  run(): Promise<{ success: true; results: Record<string, unknown>[]; meta: { changes: number } }>;
}

function makeD1Adapter(db: DatabaseSync): D1Database {
  const execRun = (query: string, values: SQLInputValue[]) => {
    const stmt = db.prepare(query);
    if (/\bRETURNING\b/i.test(query)) {
      const rows = stmt.all(...values);
      return { success: true as const, results: rows, meta: { changes: rows.length } };
    }
    const info = stmt.run(...values);
    return { success: true as const, results: [] as Record<string, unknown>[], meta: { changes: Number(info.changes) } };
  };

  const makeStmt = (query: string, values: SQLInputValue[] = []): AdapterStatement => ({
    query,
    values,
    bind(...next: unknown[]) {
      return makeStmt(query, next.map(toSqlInput));
    },
    async first(colName?: string) {
      const row = db.prepare(query).get(...values);
      if (row === undefined) return null;
      if (colName !== undefined) return row[colName] ?? null;
      return row;
    },
    async all() {
      const rows = db.prepare(query).all(...values);
      return { success: true as const, results: rows, meta: {} };
    },
    async run() {
      return execRun(query, values);
    },
  });

  const adapter = {
    prepare(query: string) {
      return makeStmt(query);
    },
    async batch(statements: AdapterStatement[]) {
      db.exec('BEGIN');
      try {
        const out = statements.map((s) => execRun(s.query, s.values));
        db.exec('COMMIT');
        return out;
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    },
  };
  return adapter as unknown as D1Database;
}

function openMigratedDb() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  const files = readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort();
  for (const file of files) {
    db.exec(readFileSync(join(migrationsDir, file), 'utf8'));
  }
  return db;
}

const TokenResponse = z.object({ token: z.string() });
const RequestResponse = z.object({ status: z.literal('pending'), requestId: z.string() });
const WatchResponse = z.object({ endpoint: z.string(), items: z.array(z.object({ token: z.string() })) });
const ChangesResponse = z.object({ items: z.array(z.object({ spaceRef: z.string(), changedAt: z.number() })) });
const CheckAccessResponse = z.object({ read: z.boolean(), write: z.boolean() });
const SealedEnvelope = z.object({ data: z.object({ iv: z.string(), ciphertext: z.string() }) });

function setupD1(t = 1_000_000, provider?: PushProvider) {
  const db = openMigratedDb();
  const d1 = makeD1Adapter(db);
  const store = new D1Store(d1);
  const clock = { t };
  const dispatcher = provider ? createPushDispatcher(store, provider) : undefined;
  const app = createApp({
    store,
    publicBaseUrl: 'https://kinship.test',
    verifyCaller: async (r) => r.headers.get('x-did'),
    now: () => clock.t,
    ...(dispatcher ? { notify: dispatcher.notify, pushChange: dispatcher.pushChange } : {}),
  });
  const call = (path: string, did: string | null, body?: unknown, headers: Record<string, string> = {}) =>
    app.request(path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'content-type': 'application/json', ...(did ? { 'x-did': did } : {}), ...headers },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  const invite = async (over: Record<string, unknown> = {}, issuer = ALICE) => {
    const res = await call(xrpc(BROKER_METHOD.createInvite), issuer, {
      bundleId: 'rugby', spaceRefs: [CELL, RUGBY], maxUses: 1, ttlSeconds: 86_400, approvalMode: 'auto', ...over,
    });
    expect(res.status).toBe(200);
    return TokenResponse.parse(await res.json()).token;
  };
  const redeem = (token: string, did: string | null) =>
    call(xrpc(BROKER_METHOD.redeemInvite), did, { token });
  const listAllowlist = async (did: string, q: Record<string, string> = {}) => {
    const res = await call(xrpc(BROKER_METHOD.listAllowlist, q), did);
    expect(res.status).toBe(200);
    return AllowlistPageSchema.parse(await res.json());
  };
  return { db, d1, store, clock, call, invite, redeem, listAllowlist };
}

describe('D1Store and broker migrations', () => {
  it('handles invites, atomic 1-use redemption, and one-time sealed vCards', async () => {
    const { call, invite, redeem, store } = setupD1();
    const sealed = { iv: 'AAAAAAAAAAAAAAAA', ciphertext: 'c2VjcmV0' };
    const oneUse = await invite({ maxUses: 1 });
    const [a, b] = await Promise.all([redeem(oneUse, BOB), redeem(oneUse, CAROL)]);
    expect([a.status, b.status].sort()).toEqual([200, 410]);
    const winner = a.status === 200 ? BOB : CAROL;
    expect(await store.isAllowed(ALICE, CELL, winner)).toBe(true);

    const vcfToken = await invite({ maxUses: 2, allowVcfFallback: true, sealedVcf: sealed });
    const first = await call(`/i/${vcfToken}/vcf`, null, {});
    expect(first.status).toBe(200);
    expect(SealedEnvelope.parse(await first.json()).data).toEqual(sealed);
    expect((await call(`/i/${vcfToken}/vcf`, null, {})).status).toBe(410);
    expect((await redeem(vcfToken, DAVE)).status).toBe(200);
    expect((await redeem(vcfToken, BOB)).status).toBe(410);
  });

  it('lists, filters, paginates, preserves grantedAt, revokes, and checks access against SQLite', async () => {
    const { call, clock, invite, redeem, listAllowlist, store } = setupD1();

    const autoToken = await invite({ maxUses: 2, spaceRefs: [CELL, RUGBY] });
    expect((await redeem(autoToken, BOB)).status).toBe(200);

    // Re-granting CELL to BOB later must preserve original granted_at (INSERT OR IGNORE)
    clock.t = 1_005_000;
    const regrantToken = await invite({ spaceRefs: [CELL, WORK] });
    expect((await redeem(regrantToken, BOB)).status).toBe(200);

    clock.t = 1_010_000;
    const manualApprove = await invite({ approvalMode: 'manual', spaceRefs: [CELL] });
    const req1 = RequestResponse.parse(await (await redeem(manualApprove, CAROL)).json()).requestId;
    expect((await call(xrpc(BROKER_METHOD.decideRequest), ALICE, { id: req1, decision: 'approve' })).status).toBe(200);

    const manualDeny = await invite({ approvalMode: 'manual', spaceRefs: [RUGBY] });
    const req2 = RequestResponse.parse(await (await redeem(manualDeny, DAVE)).json()).requestId;
    expect((await call(xrpc(BROKER_METHOD.decideRequest), ALICE, { id: req2, decision: 'deny' })).status).toBe(200);

    await redeem(await invite({ spaceRefs: [CAROL_SPACE] }, CAROL), BOB);

    const all = await listAllowlist(ALICE);
    expect(all.nextCursor).toBeNull();
    expect(all.items).toEqual([
      { spaceRef: CELL, did: BOB, grantedAt: 1_000_000 },
      { spaceRef: CELL, did: CAROL, grantedAt: 1_010_000 },
      { spaceRef: RUGBY, did: BOB, grantedAt: 1_000_000 },
      { spaceRef: WORK, did: BOB, grantedAt: 1_005_000 },
    ]);

    const p1 = await listAllowlist(ALICE, { limit: '2' });
    expect(p1.items).toHaveLength(2);
    expect(p1.nextCursor).not.toBeNull();
    const p2 = await listAllowlist(ALICE, { limit: '2', cursor: p1.nextCursor ?? '' });
    expect(p2.items).toEqual(all.items.slice(2));
    expect(p2.nextCursor).toBeNull();

    const s1 = await listAllowlist(ALICE, { space: CELL, limit: '1' });
    expect(s1.items).toEqual([{ spaceRef: CELL, did: BOB, grantedAt: 1_000_000 }]);
    const s2 = await listAllowlist(ALICE, { space: CELL, limit: '1', cursor: s1.nextCursor ?? '' });
    expect(s2.items).toEqual([{ spaceRef: CELL, did: CAROL, grantedAt: 1_010_000 }]);
    expect(s2.nextCursor).toBeNull();

    const d1Page = await listAllowlist(ALICE, { did: BOB, limit: '1' });
    const d2Page = await listAllowlist(ALICE, { did: BOB, limit: '1', cursor: d1Page.nextCursor ?? '' });
    const d3Page = await listAllowlist(ALICE, { did: BOB, limit: '1', cursor: d2Page.nextCursor ?? '' });
    expect([...d1Page.items, ...d2Page.items, ...d3Page.items]).toEqual([
      { spaceRef: CELL, did: BOB, grantedAt: 1_000_000 },
      { spaceRef: RUGBY, did: BOB, grantedAt: 1_000_000 },
      { spaceRef: WORK, did: BOB, grantedAt: 1_005_000 },
    ]);
    expect(d3Page.nextCursor).toBeNull();

    const exact = await listAllowlist(ALICE, { space: CELL, did: BOB });
    expect(exact).toEqual({ items: [{ spaceRef: CELL, did: BOB, grantedAt: 1_000_000 }], nextCursor: null });

    const watchRes = await call(xrpc(BROKER_METHOD.watchSpaces), BOB, { deviceId: PHONE, spaceRefs: [CELL] });
    expect(watchRes.status).toBe(200);
    const token = WatchResponse.parse(await watchRes.json()).items[0]!.token;
    expect(CheckAccessResponse.parse(await (await call(`/xrpc/com.atproto.managedspace.checkAccess?${new URLSearchParams({ space: CELL, repo: BOB })}`, ALICE)).json())).toEqual({ read: true, write: false });

    clock.t = 1_020_000;
    expect((await call(xrpc(BROKER_METHOD.revoke), ALICE, { did: BOB, spaceRefs: [CELL] })).status).toBe(200);
    expect(await listAllowlist(ALICE, { space: CELL })).toEqual({
      items: [{ spaceRef: CELL, did: CAROL, grantedAt: 1_010_000 }],
      nextCursor: null,
    });
    expect((await call(NOTIFY, null, { space: CELL, token, update })).status).toBe(400);
    expect((await redeem(autoToken, BOB)).status).toBe(410);
    expect(CheckAccessResponse.parse(await (await call(`/xrpc/com.atproto.managedspace.checkAccess?${new URLSearchParams({ space: CELL, repo: BOB })}`, ALICE)).json())).toEqual({ read: false, write: false });

    expect(await store.revokedSince(ALICE, [CELL], BOB, 1_000_000)).toBe(true);
    await store.sweepRevocations(1_020_000 + 31 * 86_400 * 1000);
    expect(await store.revokedSince(ALICE, [CELL], BOB, 1_000_000)).toBe(false);
  });

  it('tracks space watches with monotonic changed_at and safe acks', async () => {
    const { call, invite, redeem } = setupD1();
    await redeem(await invite({ spaceRefs: [CELL] }), BOB);
    const w1 = WatchResponse.parse(await (await call(xrpc(BROKER_METHOD.watchSpaces), BOB, { deviceId: PHONE, spaceRefs: [CELL] })).json()).items[0]!.token;
    await call(xrpc(BROKER_METHOD.watchSpaces), BOB, { deviceId: TABLET, spaceRefs: [CELL] });

    expect((await call(NOTIFY, null, { space: CELL, token: w1, update })).status).toBe(200);
    const seen: SpaceChange[] = ChangesResponse.parse(await (await call(xrpc(BROKER_METHOD.listChanges, { deviceId: PHONE }), BOB)).json()).items;
    expect(seen).toEqual([{ spaceRef: CELL, changedAt: 1_000_000 }]);
    expect(ChangesResponse.parse(await (await call(xrpc(BROKER_METHOD.listChanges, { deviceId: TABLET }), BOB)).json()).items).toEqual([]);

    expect((await call(NOTIFY, null, { space: CELL, token: w1, update })).status).toBe(200);
    expect((await call(xrpc(BROKER_METHOD.ackChanges), BOB, { deviceId: PHONE, changes: seen })).status).toBe(200);
    const later = ChangesResponse.parse(await (await call(xrpc(BROKER_METHOD.listChanges, { deviceId: PHONE }), BOB)).json()).items;
    expect(later).toEqual([{ spaceRef: CELL, changedAt: 1_000_001 }]);
    expect((await call(xrpc(BROKER_METHOD.ackChanges), BOB, { deviceId: PHONE, changes: later })).status).toBe(200);
    expect(ChangesResponse.parse(await (await call(xrpc(BROKER_METHOD.listChanges, { deviceId: PHONE }), BOB)).json()).items).toEqual([]);
  });

  it('stores push devices atomically, reassigns shared tokens, and dispatches/prunes via D1Store', async () => {
    const sent: PushMessage[] = [];
    const staleTokens: string[] = [];
    const provider: PushProvider = {
      async send(messages) {
        sent.push(...messages);
        return { invalidTokens: messages.filter((m) => staleTokens.includes(m.to.pushToken)).map((m) => m.to.pushToken) };
      },
    };
    const { call, invite, redeem, store } = setupD1(1_000_000, provider);

    expect((await call(xrpc(BROKER_METHOD.registerDevice), ALICE, { deviceId: PHONE, platform: 'android', pushToken: 'tok-alice' })).status).toBe(200);
    expect((await call(xrpc(BROKER_METHOD.registerDevice), BOB, { deviceId: TABLET, platform: 'ios', pushToken: 'tok-bob' })).status).toBe(200);

    // Token reassignment removes previous owner row atomically
    expect((await call(xrpc(BROKER_METHOD.registerDevice), CAROL, { deviceId: PHONE, platform: 'ios', pushToken: 'tok-bob' })).status).toBe(200);
    expect(await store.getDevice(BOB, TABLET)).toBeNull();
    expect((await store.getDevice(CAROL, PHONE))?.pushToken).toBe('tok-bob');

    // Redeeming notifies Alice's registered device
    const tok = await invite({ spaceRefs: [CELL] });
    expect((await redeem(tok, CAROL)).status).toBe(200);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.delivery).toBe('alert');
    expect(sent[0]?.to.pushToken).toBe('tok-alice');

    // Background push prunes invalid token from D1
    const watchTok = WatchResponse.parse(await (await call(xrpc(BROKER_METHOD.watchSpaces), CAROL, { deviceId: PHONE, spaceRefs: [CELL] })).json()).items[0]!.token;
    staleTokens.push('tok-bob');
    expect((await call(NOTIFY, null, { space: CELL, token: watchTok, update })).status).toBe(200);
    expect(await store.getDevice(CAROL, PHONE)).toBeNull();
  });

  it('enforces replay guard uniqueness and sweeps expired tokens', async () => {
    const db = openMigratedDb();
    let nowMs = 1_000_000;
    const guard = new D1ReplayGuard(makeD1Adapter(db), { createTable: false, now: () => nowMs });
    expect(await guard.claim(`${ALICE} jti-1`, 1_100)).toBe(true);
    expect(await guard.claim(`${ALICE} jti-1`, 1_100)).toBe(false);
    nowMs = 1_200_000;
    await guard.sweep();
    expect(await guard.claim(`${ALICE} jti-1`, 1_300)).toBe(true);
  });

  it('uses allowlist and push_devices indexes without full table scans or temp B-tree sorts', () => {
    const db = openMigratedDb();
    const explain = (sql: string, ...args: SQLInputValue[]) =>
      db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...args).map((row) => String(row.detail));

    const plans = [
      {
        label: 'allowlist unfiltered',
        details: explain('SELECT space_ref, allowed_did, granted_at FROM allowlist WHERE issuer_did = ? ORDER BY space_ref ASC, allowed_did ASC LIMIT ?', ALICE, 101),
        expectedIndex: 'sqlite_autoindex_allowlist_1',
      },
      {
        label: 'allowlist unfiltered with cursor',
        details: explain('SELECT space_ref, allowed_did, granted_at FROM allowlist WHERE issuer_did = ? AND (space_ref, allowed_did) > (?, ?) ORDER BY space_ref ASC, allowed_did ASC LIMIT ?', ALICE, CELL, BOB, 101),
        expectedIndex: 'sqlite_autoindex_allowlist_1',
      },
      {
        label: 'allowlist space filter with cursor',
        details: explain('SELECT space_ref, allowed_did, granted_at FROM allowlist WHERE issuer_did = ? AND space_ref = ? AND allowed_did > ? ORDER BY space_ref ASC, allowed_did ASC LIMIT ?', ALICE, CELL, BOB, 101),
        expectedIndex: 'sqlite_autoindex_allowlist_1',
      },
      {
        label: 'allowlist did filter with cursor (> space)',
        details: explain('SELECT space_ref, allowed_did, granted_at FROM allowlist WHERE issuer_did = ? AND allowed_did = ? AND space_ref > ? ORDER BY space_ref ASC, allowed_did ASC LIMIT ?', ALICE, BOB, CELL, 101),
        expectedIndex: 'allowlist_by_allowed',
      },
      {
        label: 'allowlist did filter with cursor (>= space)',
        details: explain('SELECT space_ref, allowed_did, granted_at FROM allowlist WHERE issuer_did = ? AND allowed_did = ? AND space_ref >= ? ORDER BY space_ref ASC, allowed_did ASC LIMIT ?', ALICE, CAROL, CELL, 101),
        expectedIndex: 'allowlist_by_allowed',
      },
      {
        label: 'allowlist space and did filter',
        details: explain('SELECT space_ref, allowed_did, granted_at FROM allowlist WHERE issuer_did = ? AND space_ref = ? AND allowed_did = ? ORDER BY space_ref ASC, allowed_did ASC LIMIT ?', ALICE, CELL, BOB, 101),
        expectedIndex: 'sqlite_autoindex_allowlist_1',
      },
      {
        label: 'push_devices getDevice',
        details: explain('SELECT did, device_id, platform, push_token, updated_at FROM push_devices WHERE did = ? AND device_id = ?', ALICE, PHONE),
        expectedIndex: 'sqlite_autoindex_push_devices_1',
      },
      {
        label: 'push_devices listDevices',
        details: explain('SELECT did, device_id, platform, push_token, updated_at FROM push_devices WHERE did = ? ORDER BY device_id ASC', ALICE),
        expectedIndex: 'sqlite_autoindex_push_devices_1',
      },
      {
        label: 'push_devices dedup by token',
        details: explain('DELETE FROM push_devices WHERE push_token = ? AND NOT (did = ? AND device_id = ?)', 'tok-1', ALICE, PHONE),
        expectedIndex: 'push_devices_by_token',
      },
      {
        label: 'push_devices delete by token list',
        details: explain('DELETE FROM push_devices WHERE push_token IN (?, ?)', 'tok-1', 'tok-2'),
        expectedIndex: 'push_devices_by_token',
      },
    ];

    for (const plan of plans) {
      const joined = plan.details.join(' | ');
      expect(joined, plan.label).toContain(plan.expectedIndex);
      expect(joined, plan.label).not.toMatch(/\bSCAN\b/);
      expect(joined, plan.label).not.toContain('USE TEMP B-TREE');
    }
  });

  it('persists external watches, unwatchSpaces, pair/ring policies, and prunes demoted watches in D1', async () => {
    const { call, clock } = setupD1();
    const conv = `at:space/${ALICE}/dev.antiphony.space.conversation/pair1`;
    const circle = `at:space/${ALICE}/app.bardcast.space.circle/close`;
    const check = '/xrpc/com.atproto.managedspace.checkAccess';

    // Pair policy + watch + deleteSpacePolicy
    expect(
      (await call(xrpc(BROKER_METHOD.putSpacePolicy), ALICE, { kind: 'pair', spaceRef: conv, peerDid: BOB, allowWrite: true })).status,
    ).toBe(200);
    expect(
      CheckAccessResponse.parse(await (await call(`${check}?${new URLSearchParams({ space: conv, repo: BOB })}`, ALICE)).json()),
    ).toEqual({ read: true, write: true });
    expect(
      CheckAccessResponse.parse(await (await call(`${check}?${new URLSearchParams({ space: conv, repo: CAROL })}`, ALICE)).json()),
    ).toEqual({ read: false, write: false });

    const convWatch = WatchResponse.parse(
      await (await call(xrpc(BROKER_METHOD.watchSpaces), BOB, { deviceId: PHONE, spaceRefs: [conv] })).json(),
    ).items[0]!.token;
    clock.t += 1000;
    expect((await call(NOTIFY, null, { space: conv, token: convWatch, update })).status).toBe(200);
    expect(
      ChangesResponse.parse(await (await call(xrpc(BROKER_METHOD.listChanges, { deviceId: PHONE }), BOB)).json()).items,
    ).toEqual([{ spaceRef: conv, changedAt: 1_001_000 }]);

    expect((await call(xrpc(BROKER_METHOD.unwatchSpaces), BOB, { deviceId: PHONE, spaceRefs: [conv] })).status).toBe(200);
    expect((await call(NOTIFY, null, { space: conv, token: convWatch, update })).status).toBe(400);

    // Re-watch and deleteSpacePolicy — watch must be pruned atomically.
    const convWatch2 = WatchResponse.parse(
      await (await call(xrpc(BROKER_METHOD.watchSpaces), BOB, { deviceId: PHONE, spaceRefs: [conv] })).json(),
    ).items[0]!.token;
    expect((await call(xrpc(BROKER_METHOD.deleteSpacePolicy), ALICE, { spaceRef: conv })).status).toBe(200);
    expect((await call(NOTIFY, null, { space: conv, token: convWatch2, update })).status).toBe(400);

    // Ring policy + syncRingMembers + demotion pruning
    expect(
      (await call(xrpc(BROKER_METHOD.putSpacePolicy), ALICE, { kind: 'ring', spaceRef: circle, maxRing: 'sympathy', allowWrite: false })).status,
    ).toBe(200);
    expect(
      (await call(xrpc(BROKER_METHOD.syncRingMembers), ALICE, {
        members: [
          { did: BOB, ring: 'support' },
          { did: DAVE, ring: 'sympathy' },
        ],
      })).status,
    ).toBe(200);
    expect(
      CheckAccessResponse.parse(await (await call(`${check}?${new URLSearchParams({ space: circle, repo: BOB })}`, ALICE)).json()),
    ).toEqual({ read: true, write: false });

    const bobWatch = WatchResponse.parse(
      await (await call(xrpc(BROKER_METHOD.watchSpaces), BOB, { deviceId: PHONE, spaceRefs: [circle] })).json(),
    ).items[0]!.token;
    const daveWatch = WatchResponse.parse(
      await (await call(xrpc(BROKER_METHOD.watchSpaces), DAVE, { deviceId: TABLET, spaceRefs: [circle] })).json(),
    ).items[0]!.token;

    // Demote DAVE out of sympathy (remove) and keep BOB in sympathy.
    expect(
      (await call(xrpc(BROKER_METHOD.syncRingMembers), ALICE, {
        members: [{ did: BOB, ring: 'sympathy' }],
      })).status,
    ).toBe(200);

    expect((await call(NOTIFY, null, { space: circle, token: bobWatch, update })).status).toBe(200);
    expect((await call(NOTIFY, null, { space: circle, token: daveWatch, update })).status).toBe(400);
  });
});
