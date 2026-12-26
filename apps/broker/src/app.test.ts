import { AllowlistPageSchema, BROKER_METHOD, encodeAllowlistCursor } from '@kinship/core';
import { describe, expect, it, vi } from 'vitest';
import { type ChangePusher, createApp } from './app';
import { MemoryStore } from './store';

const ALICE = 'did:plc:alice';
const BOB = 'did:plc:bob';
const CAROL = 'did:plc:carol';
const CELL = `at:space/${ALICE}/app.kinship.space.channel/3kcell`;
const RUGBY = `at:space/${ALICE}/app.kinship.space.context/3krugby`;

function setup(t = 1_000_000, pushChange?: ChangePusher) {
  const store = new MemoryStore();
  const clock = { t };
  const app = createApp({
    store,
    publicBaseUrl: 'https://kinship.test',
    verifyCaller: async (r) => r.headers.get('x-did'),
    now: () => clock.t,
    ...(pushChange ? { pushChange } : {}),
  });
  const call = (path: string, did: string | null, body?: unknown, headers: Record<string, string> = {}) =>
    app.request(path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'content-type': 'application/json', ...(did ? { 'x-did': did } : {}), ...headers },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  const invite = async (over: Record<string, unknown> = {}) => {
    const res = await call('/api/v1/invites', ALICE, {
      bundleId: 'rugby', spaceRefs: [CELL, RUGBY], maxUses: 1, ttlSeconds: 86_400, approvalMode: 'auto', ...over,
    });
    expect(res.status).toBe(201);
    return ((await res.json()) as { data: { token: string } }).data.token;
  };
  return { store, clock, call, invite };
}

describe('broker', () => {
  it('requires auth to create invites', async () => {
    const { call } = setup();
    expect((await call('/api/v1/invites', null, {})).status).toBe(401);
  });

  it('auto bundle: redeem grants immediately, and a 1-use code cannot be reused', async () => {
    const { call, invite, store } = setup();
    const token = await invite();
    const [a, b] = await Promise.all([call(`/i/${token}/redeem`, BOB, {}), call(`/i/${token}/redeem`, CAROL, {})]);
    expect([a.status, b.status].sort()).toEqual([200, 410]);
    const winner = a.status === 200 ? BOB : CAROL;
    expect(await store.isAllowed(ALICE, CELL, winner)).toBe(true);
  });

  it('rejects expired invites', async () => {
    const { call, invite, clock } = setup();
    const token = await invite({ ttlSeconds: 60 });
    clock.t += 61_000;
    expect((await call(`/i/${token}/redeem`, BOB, {})).status).toBe(410);
  });

  it('manual bundle: nothing is granted until the issuer approves', async () => {
    const { call, invite, store } = setup();
    const token = await invite({ approvalMode: 'manual' });
    const res = await call(`/i/${token}/redeem`, BOB, {});
    expect(res.status).toBe(202);
    const { requestId } = ((await res.json()) as { data: { requestId: string } }).data;
    expect(await store.isAllowed(ALICE, CELL, BOB)).toBe(false);
    expect((await call(`/api/v1/requests/${requestId}/approve`, BOB, {})).status).toBe(404); // not the issuer
    expect((await call(`/api/v1/requests/${requestId}/approve`, ALICE, {})).status).toBe(200);
    expect(await store.isAllowed(ALICE, CELL, BOB)).toBe(true);
  });

  it('revokes only the spaces named', async () => {
    const { call, invite, store } = setup();
    await call(`/i/${await invite()}/redeem`, BOB, {});
    await call('/api/v1/revocations', ALICE, { did: BOB, spaceRefs: [RUGBY] });
    expect(await store.isAllowed(ALICE, RUGBY, BOB)).toBe(false);
    expect(await store.isAllowed(ALICE, CELL, BOB)).toBe(true);
  });

  describe('a revoked recipient', () => {
    async function revoked(over: Record<string, unknown> = {}, spaceRefs = [CELL, RUGBY]) {
      const s = setup();
      const token = await s.invite({ maxUses: 2, ...over });
      await s.call(`/i/${token}/redeem`, BOB, {});
      s.clock.t += 1000;
      await s.call('/api/v1/revocations', ALICE, { did: BOB, spaceRefs });
      s.clock.t += 1000;
      return { ...s, token };
    }

    it('cannot get back in with the same link, and does not use it up trying', async () => {
      const { call, store, token } = await revoked();
      expect((await call(`/i/${token}/redeem`, BOB, {})).status).toBe(410);
      expect(await store.isAllowed(ALICE, CELL, BOB)).toBe(false);
      expect((await call(`/i/${token}/redeem`, CAROL, {})).status).toBe(200);
    });

    it('is refused when only one of the link\'s spaces was revoked', async () => {
      const { call, store, token } = await revoked({}, [RUGBY]);
      expect((await call(`/i/${token}/redeem`, BOB, {})).status).toBe(410);
      expect(await store.isAllowed(ALICE, CELL, BOB)).toBe(true);
    });

    it('can use a link made after the revocation', async () => {
      const { call, invite, store } = await revoked();
      expect((await call(`/i/${await invite()}/redeem`, BOB, {})).status).toBe(200);
      expect(await store.isAllowed(ALICE, CELL, BOB)).toBe(true);
    });

    it('can still ask through a manual link', async () => {
      const { call, token } = await revoked({ approvalMode: 'manual' });
      expect((await call(`/i/${token}/redeem`, BOB, {})).status).toBe(202);
    });
  });

  it('public preview never reveals space refs', async () => {
    const { call, invite } = setup();
    const body = JSON.stringify(await (await call(`/i/${await invite()}`, null)).json());
    expect(body).not.toContain('3krugby');
  });
});

describe('sealed vcf fallback', () => {
  const sealed = { iv: 'AAAAAAAAAAAAAAAA', ciphertext: 'c2VjcmV0' };

  it('refuses a sealed vCard unless the fallback is allowed', async () => {
    const { call } = setup();
    const res = await call('/api/v1/invites', ALICE, {
      bundleId: 'b', spaceRefs: [CELL], maxUses: 1, ttlSeconds: 3600, approvalMode: 'auto', sealedVcf: sealed,
    });
    expect(res.status).toBe(400);
  });

  it('serves the ciphertext exactly once and spends the invite', async () => {
    const { call, invite } = setup();
    const token = await invite({ maxUses: 2, allowVcfFallback: true, sealedVcf: sealed });
    const first = await call(`/i/${token}/vcf`, null, {});
    expect(first.status).toBe(200);
    expect(((await first.json()) as { data: unknown }).data).toEqual(sealed);
    expect((await call(`/i/${token}/vcf`, null, {})).status).toBe(410);
    // One of two uses went on the vCard; one app redemption is left.
    expect((await call(`/i/${token}/redeem`, BOB, {})).status).toBe(200);
    expect((await call(`/i/${token}/redeem`, CAROL, {})).status).toBe(410);
  });

  it('gives browsers a page with no space refs and a nonce-locked script', async () => {
    const { call, invite } = setup();
    const token = await invite({ allowVcfFallback: true, sealedVcf: sealed });
    const res = await call(`/i/${token}`, null, undefined, { accept: 'text/html' });
    expect(res.headers.get('content-type')).toContain('text/html');
    const csp = res.headers.get('content-security-policy') ?? '';
    const nonce = /'nonce-([a-f0-9]+)'/.exec(csp)?.[1];
    const html = await res.text();
    expect(nonce && html.includes(`nonce="${nonce}"`)).toBe(true);
    expect(html).toContain('Save contact');
    expect(html).not.toContain('3krugby');
  });
});

describe('checkAccess (decision 0003)', () => {
  const check = (call: ReturnType<typeof setup>['call'], caller: string | null, q: Record<string, string>) =>
    call(`/xrpc/com.atproto.managedspace.checkAccess?${new URLSearchParams(q)}`, caller);

  it('follows the allowlist through grant and revocation, and never allows writes', async () => {
    const { call, invite } = setup();
    const access = async (repo: string) => (await check(call, ALICE, { space: CELL, repo })).json();
    expect(await access(BOB)).toEqual({ read: false, write: false });
    await call(`/i/${await invite()}/redeem`, BOB, {});
    expect(await access(BOB)).toEqual({ read: true, write: false });
    expect(await access(CAROL)).toEqual({ read: false, write: false });
    await call('/api/v1/revocations', ALICE, { did: BOB, spaceRefs: [CELL] });
    expect(await access(BOB)).toEqual({ read: false, write: false });
  });

  it('denies anonymous reads', async () => {
    const { call } = setup();
    expect(await (await check(call, ALICE, { space: CELL })).json()).toEqual({ read: false, write: false });
  });

  it('answers only the space authority', async () => {
    const { call, invite } = setup();
    await call(`/i/${await invite()}/redeem`, BOB, {});
    for (const caller of [null, BOB]) expect((await check(call, caller, { space: CELL, repo: BOB })).status).toBe(401);
  });

  it('refuses the vault and malformed refs', async () => {
    const { call } = setup();
    for (const space of [`at:space/${ALICE}/app.kinship.space.vault/self`, 'cell']) {
      expect((await check(call, ALICE, { space, repo: BOB })).status).toBe(400);
    }
  });
});

describe('invite space refs', () => {
  it.each([
    ["another user's space", `at:space/${CAROL}/app.kinship.space.channel/3kx`, 403],
    ['the vault', `at:space/${ALICE}/app.kinship.space.vault/self`, 400],
  ])('refuses %s', async (_, ref, status) => {
    const { call } = setup();
    const res = await call('/api/v1/invites', ALICE, { bundleId: 'b', spaceRefs: [ref], maxUses: 1, ttlSeconds: 3600, approvalMode: 'auto' });
    expect(res.status).toBe(status);
  });
});

describe('space watches (decision 0002)', () => {
  const PHONE = '6f1c3a52-6b1e-4a53-9a0e-0d5c5a2f7b11';
  const TABLET = '0b8f5f0e-52f4-4f0e-8f0c-3b1f0f6f2c22';
  const NOTIFY = '/xrpc/com.atproto.space.notifySpaceUpdate';
  const CONFIRM = '/xrpc/com.atproto.space.confirmRegistration';
  const update = { $type: 'com.atproto.space.notifySpaceUpdate#registrationExpired', spaceRev: '3kabc' };

  async function watching(pushChange?: ChangePusher) {
    const s = setup(1_000_000, pushChange);
    await s.call(`/i/${await s.invite()}/redeem`, BOB, {});
    const watch = async (deviceId = PHONE) => {
      const res = await s.call('/api/v1/watches', BOB, { deviceId, spaceRefs: [CELL] });
      expect(res.status).toBe(201);
      const { data } = (await res.json()) as { data: { endpoint: string; items: { token: string }[] } };
      expect(data.endpoint).toBe('https://kinship.test');
      return data.items[0]!.token;
    };
    const changes = async (deviceId = PHONE, did = BOB) =>
      ((await (await s.call(`/api/v1/changes?deviceId=${deviceId}`, did)).json()) as { data: { items: { spaceRef: string; changedAt: number }[] } }).data.items;
    return { ...s, watch, changes };
  }

  it('refuses a watch on a space the caller cannot read', async () => {
    const { call } = await watching();
    expect((await call('/api/v1/watches', CAROL, { deviceId: PHONE, spaceRefs: [CELL] })).status).toBe(403);
  });

  it('confirms only a token it issued for that space', async () => {
    const { call, watch } = await watching();
    const token = await watch();
    const ok = await call(CONFIRM, null, { space: CELL, token, challenge: 'abc' });
    expect(await ok.json()).toEqual({ challenge: 'abc' });
    expect((await call(CONFIRM, null, { space: RUGBY, token, challenge: 'abc' })).status).toBe(400);
    expect((await call(CONFIRM, null, { space: CELL, token: 'guess', challenge: 'abc' })).status).toBe(400);
  });

  it('turns a notice into a push and a pending change for that device only', async () => {
    const pushed: unknown[] = [];
    const { call, watch, changes } = await watching(async (t) => void pushed.push(t));
    const token = await watch();
    await watch(TABLET);
    expect((await call(NOTIFY, null, { space: CELL, token, update })).status).toBe(200);
    expect(pushed).toEqual([{ recipientDid: BOB, deviceId: PHONE, spaceRef: CELL }]);
    expect(await changes()).toEqual([{ spaceRef: CELL, changedAt: 1_000_000 }]);
    expect(await changes(TABLET)).toEqual([]);
    expect(await changes(PHONE, CAROL)).toEqual([]);
  });

  it('keeps the change when the push fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { call, watch, changes } = await watching(async () => { throw new Error('APNs down'); });
    expect((await call(NOTIFY, null, { space: CELL, token: await watch(), update })).status).toBe(200);
    expect(await changes()).toHaveLength(1);
    warn.mockRestore();
  });

  it('does not let an ack clear a change that arrived after it was listed', async () => {
    const { call, watch, changes } = await watching();
    const token = await watch();
    await call(NOTIFY, null, { space: CELL, token, update });
    const seen = await changes();
    await call(NOTIFY, null, { space: CELL, token, update }); // same millisecond
    await call('/api/v1/changes/ack', BOB, { deviceId: PHONE, changes: seen });
    const later = await changes();
    expect(later).toHaveLength(1);
    await call('/api/v1/changes/ack', BOB, { deviceId: PHONE, changes: later });
    expect(await changes()).toEqual([]);
  });

  it('rejects notices for a replaced token or a revoked recipient, so the PDS unregisters them', async () => {
    const { call, watch } = await watching();
    const first = await watch();
    const second = await watch();
    expect((await call(NOTIFY, null, { space: CELL, token: first, update })).status).toBe(400);
    expect((await call(NOTIFY, null, { space: CELL, token: second, update })).status).toBe(200);
    await call('/api/v1/revocations', ALICE, { did: BOB, spaceRefs: [CELL] });
    expect((await call(NOTIFY, null, { space: CELL, token: second, update })).status).toBe(400);
  });

  it('refuses revoking another issuer\'s space and leaves watches intact', async () => {
    const { call, watch } = await watching();
    const token = await watch();
    const res = await call('/api/v1/revocations', CAROL, { did: BOB, spaceRefs: [CELL] });
    expect(res.status).toBe(403);
    expect(((await res.json()) as { error: { code?: string } }).error.code).toBe('NOT_SPACE_AUTHORITY');
    expect((await call(NOTIFY, null, { space: CELL, token, update })).status).toBe(200);
  });
});

describe('allowlist listing (decision 0003)', () => {
  const DAVE = 'did:plc:dave';
  const WORK = `at:space/${ALICE}/app.kinship.space.context/3kwork`;
  const CAROL_SPACE = `at:space/${CAROL}/app.kinship.space.channel/3kcarol`;

  const parsePage = async (res: Response) => {
    const body = (await res.json()) as { success: true; data: unknown };
    expect(body.success).toBe(true);
    return AllowlistPageSchema.parse(body.data);
  };

  it('requires auth and checks the listAllowlist lxm', async () => {
    const seen: string[] = [];
    const app = createApp({
      store: new MemoryStore(),
      publicBaseUrl: 'https://kinship.test',
      verifyCaller: async (r, lxm) => {
        seen.push(lxm);
        return r.headers.get('x-did');
      },
    });
    expect((await app.request('/api/v1/allowlist')).status).toBe(401);
    expect(seen).toEqual([BROKER_METHOD.listAllowlist]);
    expect((await app.request('/api/v1/allowlist', { headers: { 'x-did': ALICE } })).status).toBe(200);
    expect(seen).toEqual([BROKER_METHOD.listAllowlist, BROKER_METHOD.listAllowlist]);
  });

  it('lists active auto and approved entries sorted by (spaceRef, did), sets no-store, and preserves grantedAt', async () => {
    const { call, clock, invite } = setup();
    await call(`/i/${await invite({ spaceRefs: [RUGBY, CELL] })}/redeem`, BOB, {});

    // Second invite for CELL later keeps Bob's original grantedAt
    clock.t = 1_005_000;
    await call(`/i/${await invite({ spaceRefs: [CELL, WORK] })}/redeem`, BOB, {});

    // Manual approve for Carol, leave Dave pending, deny Eve
    clock.t = 1_010_000;
    const approveTok = await invite({ approvalMode: 'manual', spaceRefs: [CELL] });
    const approveReq = ((await (await call(`/i/${approveTok}/redeem`, CAROL, {})).json()) as { data: { requestId: string } }).data.requestId;
    expect((await call(`/api/v1/requests/${approveReq}/approve`, ALICE, {})).status).toBe(200);

    const pendingTok = await invite({ approvalMode: 'manual', spaceRefs: [CELL] });
    expect((await call(`/i/${pendingTok}/redeem`, DAVE, {})).status).toBe(202);

    const denyTok = await invite({ approvalMode: 'manual', spaceRefs: [RUGBY] });
    const denyReq = ((await (await call(`/i/${denyTok}/redeem`, 'did:plc:eve', {})).json()) as { data: { requestId: string } }).data.requestId;
    expect((await call(`/api/v1/requests/${denyReq}/deny`, ALICE, {})).status).toBe(200);

    // Carol's own space stays isolated
    const carolInvite = await call('/api/v1/invites', CAROL, {
      bundleId: 'b', spaceRefs: [CAROL_SPACE], maxUses: 1, ttlSeconds: 3600, approvalMode: 'auto',
    });
    const carolToken = ((await carolInvite.json()) as { data: { token: string } }).data.token;
    await call(`/i/${carolToken}/redeem`, BOB, {});

    const res = await call('/api/v1/allowlist', ALICE);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await parsePage(res)).toEqual({
      items: [
        { spaceRef: CELL, did: BOB, grantedAt: 1_000_000 },
        { spaceRef: CELL, did: CAROL, grantedAt: 1_010_000 },
        { spaceRef: RUGBY, did: BOB, grantedAt: 1_000_000 },
        { spaceRef: WORK, did: BOB, grantedAt: 1_005_000 },
      ],
      nextCursor: null,
    });

    const carolPage = await parsePage(await call('/api/v1/allowlist', CAROL));
    expect(carolPage.items).toEqual([{ spaceRef: CAROL_SPACE, did: BOB, grantedAt: 1_010_000 }]);

    // Revoking drops only the revoked space
    await call('/api/v1/revocations', ALICE, { did: BOB, spaceRefs: [RUGBY] });
    const afterRevoke = await parsePage(await call('/api/v1/allowlist', ALICE));
    expect(afterRevoke.items).toEqual([
      { spaceRef: CELL, did: BOB, grantedAt: 1_000_000 },
      { spaceRef: CELL, did: CAROL, grantedAt: 1_010_000 },
      { spaceRef: WORK, did: BOB, grantedAt: 1_005_000 },
    ]);
  });

  it('filters by space, did, and both, and paginates completely across limits 1 and 2', async () => {
    const { call, clock, invite } = setup();
    await call(`/i/${await invite({ spaceRefs: [CELL, RUGBY] })}/redeem`, BOB, {});
    clock.t += 1000;
    await call(`/i/${await invite({ spaceRefs: [CELL, WORK] })}/redeem`, CAROL, {});
    clock.t += 1000;
    await call(`/i/${await invite({ spaceRefs: [WORK] })}/redeem`, BOB, {});

    const collectAll = async (base: Record<string, string>, limit: number) => {
      const items = [];
      let cursor: string | null = null;
      let pages = 0;
      do {
        const q = new URLSearchParams({ ...base, limit: String(limit), ...(cursor ? { cursor } : {}) });
        const page = await parsePage(await call(`/api/v1/allowlist?${q}`, ALICE));
        items.push(...page.items);
        cursor = page.nextCursor;
        pages++;
      } while (cursor !== null);
      return { items, pages };
    };

    const full = await parsePage(await call('/api/v1/allowlist', ALICE));
    expect(full.items).toHaveLength(5);

    expect((await collectAll({}, 1)).items).toEqual(full.items);
    expect((await collectAll({}, 2)).items).toEqual(full.items);
    // Exact multiple: 2 items in CELL with limit=2 finishes in 1 page with nextCursor null
    const cellExact = await collectAll({ space: CELL }, 2);
    expect(cellExact.pages).toBe(1);
    expect(cellExact.items).toEqual(full.items.filter((e) => e.spaceRef === CELL));
    expect((await collectAll({ space: CELL }, 1)).items).toEqual(cellExact.items);

    const bobAll = await collectAll({ did: BOB }, 1);
    expect(bobAll.items).toEqual(full.items.filter((e) => e.did === BOB));
    expect((await collectAll({ did: BOB }, 2)).items).toEqual(bobAll.items);

    const both = await parsePage(await call(`/api/v1/allowlist?${new URLSearchParams({ space: WORK, did: BOB })}`, ALICE));
    expect(both).toEqual({
      items: [{ spaceRef: WORK, did: BOB, grantedAt: 1_002_000 }],
      nextCursor: null,
    });
  });

  it('rejects foreign spaces, vault/malformed spaces, bad cursors, and invalid limits', async () => {
    const { call } = setup();
    const foreign = await call(`/api/v1/allowlist?${new URLSearchParams({ space: CELL })}`, CAROL);
    expect(foreign.status).toBe(403);
    expect(((await foreign.json()) as { error: { code?: string } }).error.code).toBe('NOT_SPACE_AUTHORITY');

    const badQueries: Record<string, string>[] = [
      { space: `at:space/${ALICE}/app.kinship.space.vault/self` },
      { space: 'cell' },
      { limit: '0' },
      { limit: '101' },
      { limit: 'abc' },
      { cursor: 'not-a-cursor' },
      { cursor: encodeAllowlistCursor({ spaceRef: CAROL_SPACE, did: BOB }) },
      { space: RUGBY, cursor: encodeAllowlistCursor({ spaceRef: CELL, did: BOB }) },
      { did: CAROL, cursor: encodeAllowlistCursor({ spaceRef: CELL, did: BOB }) },
    ];
    for (const q of badQueries) {
      const res = await call(`/api/v1/allowlist?${new URLSearchParams(q)}`, ALICE);
      expect(res.status, JSON.stringify(q)).toBe(400);
    }
  });
});
