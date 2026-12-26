import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { AllowlistPageSchema, type SpaceChange } from '@kinship/core';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createApp } from './app';
import { D1ReplayGuard } from './auth/d1-replay-guard';
import { D1Store } from './d1-store';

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

const TokenEnvelope = z.object({ data: z.object({ token: z.string() }) });
const RequestEnvelope = z.object({ data: z.object({ requestId: z.string() }) });
const WatchEnvelope = z.object({ data: z.object({ endpoint: z.string(), items: z.array(z.object({ token: z.string() })) }) });
const ChangesEnvelope = z.object({ data: z.object({ items: z.array(z.object({ spaceRef: z.string(), changedAt: z.number() })) }) });
const CheckAccessResponse = z.object({ read: z.boolean(), write: z.boolean() });
const SealedEnvelope = z.object({ data: z.object({ iv: z.string(), ciphertext: z.string() }) });

function setupD1(t = 1_000_000) {
  const db = openMigratedDb();
  const d1 = makeD1Adapter(db);
  const store = new D1Store(d1);
  const clock = { t };
  const app = createApp({
    store,
    publicBaseUrl: 'https://kinship.test',
    verifyCaller: async (r) => r.headers.get('x-did'),
    now: () => clock.t,
  });
  const call = (path: string, did: string | null, body?: unknown, headers: Record<string, string> = {}) =>
    app.request(path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'content-type': 'application/json', ...(did ? { 'x-did': did } : {}), ...headers },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  const invite = async (over: Record<string, unknown> = {}, issuer = ALICE) => {
    const res = await call('/api/v1/invites', issuer, {
      bundleId: 'rugby', spaceRefs: [CELL, RUGBY], maxUses: 1, ttlSeconds: 86_400, approvalMode: 'auto', ...over,
    });
    expect(res.status).toBe(201);
    return TokenEnvelope.parse(await res.json()).data.token;
  };
  const listAllowlist = async (did: string, q: Record<string, string> = {}) => {
    const qs = new URLSearchParams(q).toString();
    const res = await call(`/api/v1/allowlist${qs ? `?${qs}` : ''}`, did);
    expect(res.status).toBe(200);
    return z.object({ success: z.literal(true), data: AllowlistPageSchema }).parse(await res.json()).data;
  };
  return { db, d1, store, clock, call, invite, listAllowlist };
}

describe('D1Store and broker migrations', () => {
  it('handles invites, atomic 1-use redemption, and one-time sealed vCards', async () => {
    const { call, invite, store } = setupD1();
    const sealed = { iv: 'AAAAAAAAAAAAAAAA', ciphertext: 'c2VjcmV0' };
    const oneUse = await invite({ maxUses: 1 });
    const [a, b] = await Promise.all([call(`/i/${oneUse}/redeem`, BOB, {}), call(`/i/${oneUse}/redeem`, CAROL, {})]);
    expect([a.status, b.status].sort()).toEqual([200, 410]);
    const winner = a.status === 200 ? BOB : CAROL;
    expect(await store.isAllowed(ALICE, CELL, winner)).toBe(true);

    const vcfToken = await invite({ maxUses: 2, allowVcfFallback: true, sealedVcf: sealed });
    const first = await call(`/i/${vcfToken}/vcf`, null, {});
    expect(first.status).toBe(200);
    expect(SealedEnvelope.parse(await first.json()).data).toEqual(sealed);
    expect((await call(`/i/${vcfToken}/vcf`, null, {})).status).toBe(410);
    expect((await call(`/i/${vcfToken}/redeem`, DAVE, {})).status).toBe(200);
    expect((await call(`/i/${vcfToken}/redeem`, BOB, {})).status).toBe(410);
  });

  it('lists, filters, paginates, preserves grantedAt, revokes, and checks access against SQLite', async () => {
    const { call, clock, invite, listAllowlist, store } = setupD1();

    // Auto redeem at t=1_000_000
    const autoToken = await invite({ maxUses: 2, spaceRefs: [CELL, RUGBY] });
    expect((await call(`/i/${autoToken}/redeem`, BOB, {})).status).toBe(200);

    // Re-granting CELL to BOB later must preserve original granted_at (INSERT OR IGNORE)
    clock.t = 1_005_000;
    const regrantToken = await invite({ spaceRefs: [CELL, WORK] });
    expect((await call(`/i/${regrantToken}/redeem`, BOB, {})).status).toBe(200);

    // Manual approve for CAROL on CELL, denied for DAVE on RUGBY
    clock.t = 1_010_000;
    const manualApprove = await invite({ approvalMode: 'manual', spaceRefs: [CELL] });
    const req1 = RequestEnvelope.parse(await (await call(`/i/${manualApprove}/redeem`, CAROL, {})).json()).data.requestId;
    expect((await call(`/api/v1/requests/${req1}/approve`, ALICE, {})).status).toBe(200);

    const manualDeny = await invite({ approvalMode: 'manual', spaceRefs: [RUGBY] });
    const req2 = RequestEnvelope.parse(await (await call(`/i/${manualDeny}/redeem`, DAVE, {})).json()).data.requestId;
    expect((await call(`/api/v1/requests/${req2}/deny`, ALICE, {})).status).toBe(200);

    // Another issuer's row must stay isolated
    await call(`/i/${await invite({ spaceRefs: [CAROL_SPACE] }, CAROL)}/redeem`, BOB, {});

    const all = await listAllowlist(ALICE);
    expect(all.nextCursor).toBeNull();
    expect(all.items).toEqual([
      { spaceRef: CELL, did: BOB, grantedAt: 1_000_000 },
      { spaceRef: CELL, did: CAROL, grantedAt: 1_010_000 },
      { spaceRef: RUGBY, did: BOB, grantedAt: 1_000_000 },
      { spaceRef: WORK, did: BOB, grantedAt: 1_005_000 },
    ]);

    // Exact multiple pagination (4 entries, limit 2 => page 2 has nextCursor: null)
    const p1 = await listAllowlist(ALICE, { limit: '2' });
    expect(p1.items).toHaveLength(2);
    expect(p1.nextCursor).not.toBeNull();
    const p2 = await listAllowlist(ALICE, { limit: '2', cursor: p1.nextCursor ?? '' });
    expect(p2.items).toEqual(all.items.slice(2));
    expect(p2.nextCursor).toBeNull();

    // Space filter pagination
    const s1 = await listAllowlist(ALICE, { space: CELL, limit: '1' });
    expect(s1.items).toEqual([{ spaceRef: CELL, did: BOB, grantedAt: 1_000_000 }]);
    const s2 = await listAllowlist(ALICE, { space: CELL, limit: '1', cursor: s1.nextCursor ?? '' });
    expect(s2.items).toEqual([{ spaceRef: CELL, did: CAROL, grantedAt: 1_010_000 }]);
    expect(s2.nextCursor).toBeNull();

    // Recipient filter pagination
    const d1Page = await listAllowlist(ALICE, { did: BOB, limit: '1' });
    const d2Page = await listAllowlist(ALICE, { did: BOB, limit: '1', cursor: d1Page.nextCursor ?? '' });
    const d3Page = await listAllowlist(ALICE, { did: BOB, limit: '1', cursor: d2Page.nextCursor ?? '' });
    expect([...d1Page.items, ...d2Page.items, ...d3Page.items]).toEqual([
      { spaceRef: CELL, did: BOB, grantedAt: 1_000_000 },
      { spaceRef: RUGBY, did: BOB, grantedAt: 1_000_000 },
      { spaceRef: WORK, did: BOB, grantedAt: 1_005_000 },
    ]);
    expect(d3Page.nextCursor).toBeNull();

    // Both filters
    const exact = await listAllowlist(ALICE, { space: CELL, did: BOB });
    expect(exact).toEqual({ items: [{ spaceRef: CELL, did: BOB, grantedAt: 1_000_000 }], nextCursor: null });

    // Watch + checkAccess + revocation removes allowlist and watch and blocks old auto link
    const watchRes = await call('/api/v1/watches', BOB, { deviceId: PHONE, spaceRefs: [CELL] });
    expect(watchRes.status).toBe(201);
    const token = WatchEnvelope.parse(await watchRes.json()).data.items[0]!.token;
    expect(CheckAccessResponse.parse(await (await call(`/xrpc/com.atproto.managedspace.checkAccess?${new URLSearchParams({ space: CELL, repo: BOB })}`, ALICE)).json())).toEqual({ read: true, write: false });

    clock.t = 1_020_000;
    expect((await call('/api/v1/revocations', ALICE, { did: BOB, spaceRefs: [CELL] })).status).toBe(200);
    expect(await listAllowlist(ALICE, { space: CELL })).toEqual({
      items: [{ spaceRef: CELL, did: CAROL, grantedAt: 1_010_000 }],
      nextCursor: null,
    });
    expect((await call(NOTIFY, null, { space: CELL, token, update })).status).toBe(400);
    expect((await call(`/i/${autoToken}/redeem`, BOB, {})).status).toBe(410);
    expect(CheckAccessResponse.parse(await (await call(`/xrpc/com.atproto.managedspace.checkAccess?${new URLSearchParams({ space: CELL, repo: BOB })}`, ALICE)).json())).toEqual({ read: false, write: false });

    // sweepRevocations clears expired entries
    expect(await store.revokedSince(ALICE, [CELL], BOB, 1_000_000)).toBe(true);
    await store.sweepRevocations(1_020_000 + 31 * 86_400 * 1000);
    expect(await store.revokedSince(ALICE, [CELL], BOB, 1_000_000)).toBe(false);
  });

  it('tracks space watches with monotonic changed_at and safe acks', async () => {
    const { call, invite } = setupD1();
    await call(`/i/${await invite({ spaceRefs: [CELL] })}/redeem`, BOB, {});
    const w1 = WatchEnvelope.parse(await (await call('/api/v1/watches', BOB, { deviceId: PHONE, spaceRefs: [CELL] })).json()).data.items[0]!.token;
    await call('/api/v1/watches', BOB, { deviceId: TABLET, spaceRefs: [CELL] });

    expect((await call(NOTIFY, null, { space: CELL, token: w1, update })).status).toBe(200);
    const seen: SpaceChange[] = ChangesEnvelope.parse(await (await call(`/api/v1/changes?deviceId=${PHONE}`, BOB)).json()).data.items;
    expect(seen).toEqual([{ spaceRef: CELL, changedAt: 1_000_000 }]);
    expect(ChangesEnvelope.parse(await (await call(`/api/v1/changes?deviceId=${TABLET}`, BOB)).json()).data.items).toEqual([]);

    // Same millisecond notice must advance changed_at past acked value
    expect((await call(NOTIFY, null, { space: CELL, token: w1, update })).status).toBe(200);
    expect((await call('/api/v1/changes/ack', BOB, { deviceId: PHONE, changes: seen })).status).toBe(200);
    const later = ChangesEnvelope.parse(await (await call(`/api/v1/changes?deviceId=${PHONE}`, BOB)).json()).data.items;
    expect(later).toEqual([{ spaceRef: CELL, changedAt: 1_000_001 }]);
    expect((await call('/api/v1/changes/ack', BOB, { deviceId: PHONE, changes: later })).status).toBe(200);
    expect(ChangesEnvelope.parse(await (await call(`/api/v1/changes?deviceId=${PHONE}`, BOB)).json()).data.items).toEqual([]);
  });

  it('enforces replay guard uniqueness and sweeps expired tokens', async () => {
    const db = openMigratedDb();
    let nowMs = 1_000_000;
    const guard = new D1ReplayGuard(makeD1Adapter(db), () => nowMs);
    expect(await guard.claim(`${ALICE} jti-1`, 1_100)).toBe(true);
    expect(await guard.claim(`${ALICE} jti-1`, 1_100)).toBe(false);
    nowMs = 1_200_000;
    await guard.sweep();
    expect(await guard.claim(`${ALICE} jti-1`, 1_300)).toBe(true);
  });

  it('uses allowlist indexes without full table scans or temp B-tree sorts for every query shape', () => {
    const db = openMigratedDb();
    const explain = (sql: string, ...args: SQLInputValue[]) =>
      db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...args).map((row) => String(row.detail));

    const plans = [
      {
        label: 'unfiltered',
        details: explain('SELECT space_ref, allowed_did, granted_at FROM allowlist WHERE issuer_did = ? ORDER BY space_ref ASC, allowed_did ASC LIMIT ?', ALICE, 101),
        expectedIndex: 'sqlite_autoindex_allowlist_1',
      },
      {
        label: 'unfiltered with cursor',
        details: explain('SELECT space_ref, allowed_did, granted_at FROM allowlist WHERE issuer_did = ? AND (space_ref, allowed_did) > (?, ?) ORDER BY space_ref ASC, allowed_did ASC LIMIT ?', ALICE, CELL, BOB, 101),
        expectedIndex: 'sqlite_autoindex_allowlist_1',
      },
      {
        label: 'space filter with cursor',
        details: explain('SELECT space_ref, allowed_did, granted_at FROM allowlist WHERE issuer_did = ? AND space_ref = ? AND allowed_did > ? ORDER BY space_ref ASC, allowed_did ASC LIMIT ?', ALICE, CELL, BOB, 101),
        expectedIndex: 'sqlite_autoindex_allowlist_1',
      },
      {
        label: 'did filter with cursor (> space)',
        details: explain('SELECT space_ref, allowed_did, granted_at FROM allowlist WHERE issuer_did = ? AND allowed_did = ? AND space_ref > ? ORDER BY space_ref ASC, allowed_did ASC LIMIT ?', ALICE, BOB, CELL, 101),
        expectedIndex: 'allowlist_by_allowed',
      },
      {
        label: 'did filter with cursor (>= space)',
        details: explain('SELECT space_ref, allowed_did, granted_at FROM allowlist WHERE issuer_did = ? AND allowed_did = ? AND space_ref >= ? ORDER BY space_ref ASC, allowed_did ASC LIMIT ?', ALICE, CAROL, CELL, 101),
        expectedIndex: 'allowlist_by_allowed',
      },
      {
        label: 'space and did filter',
        details: explain('SELECT space_ref, allowed_did, granted_at FROM allowlist WHERE issuer_did = ? AND space_ref = ? AND allowed_did = ? ORDER BY space_ref ASC, allowed_did ASC LIMIT ?', ALICE, CELL, BOB, 101),
        expectedIndex: 'sqlite_autoindex_allowlist_1',
      },
    ];

    for (const plan of plans) {
      const joined = plan.details.join(' | ');
      expect(joined, plan.label).toContain(plan.expectedIndex);
      expect(joined, plan.label).not.toMatch(/\bSCAN\b/);
      expect(joined, plan.label).not.toContain('USE TEMP B-TREE');
    }
  });
});
