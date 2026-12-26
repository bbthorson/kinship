import {
  AckChangesSchema, ATPROTO_METHOD, BROKER_METHOD, CreateInviteSchema, CreateWatchesSchema, DeviceIdSchema, DidSchema,
  encodeAllowlistCursor, type Invite, ListAllowlistQuerySchema, MAX_ALLOWLIST_LIMIT, MAX_CHANGES, parseSpaceRef,
  RevokeSpacesSchema, ShareableSpaceRefSchema,
} from '@kinship/core';
import { type Context, Hono } from 'hono';
import { z } from 'zod';
import type { BrokerStore } from './store';
import { fallbackPage } from './fallback-page';
import { hashToken, newToken } from './tokens';

/**
 * Resolves the caller's DID for a request to broker method `lxm`, or null.
 * In production: atproto service auth (`auth/service-auth.ts`).
 */
export type CallerVerifier = (req: Request, lxm: string) => Promise<string | null>;

/** Notifies the issuer (push with a 1-tap Revoke / Approve). Not built yet. */
export type IssuerNotifier = (issuerDid: string, event: { kind: 'redeemed' | 'pending'; requesterDid: string; bundleId: string }) => Promise<void>;

/**
 * Sends a silent push telling one device to pull one space. Not built yet: until
 * then a device finds its changes with `GET /api/v1/changes` when the app opens.
 */
export type ChangePusher = (target: { recipientDid: string; deviceId: string; spaceRef: string }) => Promise<void>;

export interface AppDeps {
  store: BrokerStore;
  verifyCaller: CallerVerifier;
  notify?: IssuerNotifier;
  pushChange?: ChangePusher;
  publicBaseUrl: string;
  /** The broker's own did:web. When set, `/.well-known/did.json` serves its document. */
  brokerDid?: string;
  now?: () => number;
}

export const BROKER_SERVICE_ID = 'kinship_broker';

const ConfirmRegistrationSchema = z.object({ space: z.string(), token: z.string().max(512), challenge: z.string().max(512) });
// Every kind of update means "go and look", so its contents are never read.
const NotifySpaceUpdateSchema = z.object({ space: z.string(), token: z.string().max(512), update: z.object({ $type: z.string() }) });

type Vars = { Variables: { did: string } };

const ok = <T>(c: Context, data: T, status: 200 | 201 | 202 = 200) => c.json({ success: true as const, data }, status);
const fail = (c: Context, status: 400 | 401 | 403 | 404 | 409 | 410 | 501, message: string, code?: string) =>
  c.json({ success: false as const, error: { message, ...(code ? { code } : {}) } }, status);

/** XRPC errors have their own shape: a PDS calls these routes, and it reads `error`, not our envelope. */
const xrpcFail = (c: Context, status: 400 | 401 | 501, error: string, message: string) => c.json({ error, message }, status);

export function createApp(deps: AppDeps) {
  const now = deps.now ?? Date.now;
  const notify = deps.notify ?? (async () => {});
  const pushChange = deps.pushChange ?? (async () => {});
  const app = new Hono<Vars>();

  const requireDid = (lxm: string) => async (c: Context<Vars>, next: () => Promise<void>) => {
    const did = await deps.verifyCaller(c.req.raw, lxm);
    if (!did || !DidSchema.safeParse(did).success) return fail(c, 401, 'authentication required', 'UNAUTHENTICATED');
    c.set('did', did);
    await next();
  };

  app.get('/health', (c) => ok(c, { ok: true }));

  // The broker's DID document: what callers put in `aud`, and how they find it.
  // No verification key: the broker signs nothing yet.
  app.get('/.well-known/did.json', (c) => {
    if (!deps.brokerDid) return fail(c, 404, 'no DID configured', 'NOT_FOUND');
    return c.json({
      '@context': ['https://www.w3.org/ns/did/v1'],
      id: deps.brokerDid,
      service: [{ id: `#${BROKER_SERVICE_ID}`, type: 'KinshipBroker', serviceEndpoint: deps.publicBaseUrl }],
    });
  });

  // Issuer creates a capped invite. Returns the only copy of the bearer token.
  app.post('/api/v1/invites', requireDid(BROKER_METHOD.createInvite), async (c) => {
    const parsed = CreateInviteSchema.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return fail(c, 400, parsed.error.message, 'INVALID_INPUT');
    const { ttlSeconds, sealedVcf, ...rest } = parsed.data;
    if (rest.spaceRefs.some((r) => parseSpaceRef(r)?.authority !== c.get('did'))) {
      return fail(c, 403, 'you can only share your own spaces', 'NOT_SPACE_AUTHORITY');
    }
    const token = newToken();
    const tokenHash = await hashToken(token);
    const createdAt = now();
    const invite: Invite = { ...rest, issuerDid: c.get('did'), createdAt, expiresAt: createdAt + ttlSeconds * 1000, uses: 0 };
    await deps.store.putInvite(tokenHash, invite);
    if (sealedVcf) await deps.store.putSealedVcf(tokenHash, sealedVcf);
    // The client appends `#k=<vcf key>` itself; the broker never sees the key.
    return ok(c, { token, url: `${deps.publicBaseUrl}/i/${token}`, expiresAt: invite.expiresAt }, 201);
  });

  // Public, unauthenticated preview: who issued it and whether it's still live.
  // Deliberately reveals no space refs. Browsers get the fallback page; the app
  // asks for JSON.
  app.get('/i/:token', async (c) => {
    const inv = await deps.store.getInvite(await hashToken(c.req.param('token') ?? ''));
    if (!inv) return fail(c, 404, 'invite not found', 'NOT_FOUND');
    const live = inv.expiresAt > now() && inv.uses < inv.maxUses;
    if (c.req.header('accept')?.includes('text/html')) {
      const nonce = crypto.randomUUID().replace(/-/g, '');
      c.header('content-security-policy', `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'`);
      c.header('referrer-policy', 'no-referrer');
      c.header('cache-control', 'no-store');
      return c.html(fallbackPage({ live, allowVcfFallback: inv.allowVcfFallback, nonce }));
    }
    return ok(c, { issuerDid: inv.issuerDid, live, allowVcfFallback: inv.allowVcfFallback });
  });

  // One-time sealed vCard for a browser recipient. Counts as a redemption, so a
  // 1-use code handed out as a .vcf can't then be redeemed in the app too.
  // POST, not GET, so link previewers and prefetchers don't burn it.
  app.post('/i/:token/vcf', async (c) => {
    const tokenHash = await hashToken(c.req.param('token') ?? '');
    const inv = await deps.store.getInvite(tokenHash);
    if (!inv || !inv.allowVcfFallback) return fail(c, 404, 'no contact card for this invite', 'NOT_FOUND');
    if (inv.expiresAt <= now() || inv.uses >= inv.maxUses) return fail(c, 410, 'invite expired or used up', 'INVITE_SPENT');
    const vcf = await deps.store.takeSealedVcf(tokenHash);
    if (!vcf) return fail(c, 410, 'contact card already collected', 'VCF_TAKEN');
    if (!(await deps.store.consumeInvite(tokenHash, now()))) return fail(c, 410, 'invite expired or used up', 'INVITE_SPENT');
    c.header('cache-control', 'no-store');
    return ok(c, vcf);
  });

  // Recipient (signed in on Kinship) redeems.
  app.post('/i/:token/redeem', requireDid(BROKER_METHOD.redeemInvite), async (c) => {
    const tokenHash = await hashToken(c.req.param('token') ?? '');
    const requesterDid = c.get('did');
    const peek = await deps.store.getInvite(tokenHash);
    if (!peek) return fail(c, 404, 'invite not found', 'NOT_FOUND');
    if (peek.issuerDid === requesterDid) return fail(c, 409, 'cannot redeem your own invite', 'SELF_REDEEM');
    // A revoked recipient can't let themselves back in with a link from before the
    // revocation. They see the same answer as for a spent link. A newer link
    // works, and a manual one still goes to the issuer to decide.
    if (peek.approvalMode === 'auto' && (await deps.store.revokedSince(peek.issuerDid, peek.spaceRefs, requesterDid, peek.createdAt))) {
      return fail(c, 410, 'invite expired or used up', 'INVITE_SPENT');
    }
    const inv = await deps.store.consumeInvite(tokenHash, now());
    if (!inv) return fail(c, 410, 'invite expired or used up', 'INVITE_SPENT');

    if (inv.approvalMode === 'auto') {
      await deps.store.allow(inv.issuerDid, inv.spaceRefs, requesterDid, now());
      await notify(inv.issuerDid, { kind: 'redeemed', requesterDid, bundleId: inv.bundleId });
      return ok(c, { status: 'granted' as const, issuerDid: inv.issuerDid, spaceRefs: inv.spaceRefs });
    }
    const id = crypto.randomUUID();
    await deps.store.putPending({
      id, issuerDid: inv.issuerDid, requesterDid, bundleId: inv.bundleId, spaceRefs: inv.spaceRefs, createdAt: now(), status: 'pending',
    });
    await notify(inv.issuerDid, { kind: 'pending', requesterDid, bundleId: inv.bundleId });
    return ok(c, { status: 'pending' as const, requestId: id }, 202);
  });

  app.get('/api/v1/requests', requireDid(BROKER_METHOD.listRequests), async (c) => ok(c, { items: await deps.store.listPending(c.get('did')), nextCursor: null }));

  app.post('/api/v1/requests/:id/:decision{approve|deny}', requireDid(BROKER_METHOD.decideRequest), async (c) => {
    const req = await deps.store.getPending(c.req.param('id') ?? '');
    if (!req || req.issuerDid !== c.get('did')) return fail(c, 404, 'request not found', 'NOT_FOUND');
    if (req.status !== 'pending') return fail(c, 409, `request already ${req.status}`, 'ALREADY_DECIDED');
    const approve = c.req.param('decision') === 'approve';
    if (approve) await deps.store.allow(req.issuerDid, req.spaceRefs, req.requesterDid, now());
    await deps.store.setPendingStatus(req.id, approve ? 'approved' : 'denied');
    return ok(c, { id: req.id, status: approve ? 'approved' : 'denied' });
  });

  // Issuer revokes spaces from a recipient. The device computes which spaces
  // via the Grant Ledger (reference counting). The allowlist is what checkAccess
  // answers from, so this is the whole revocation: the recipient's current
  // credential runs out (10 minutes by default) and they can't get another.
  app.post('/api/v1/revocations', requireDid(BROKER_METHOD.revoke), async (c) => {
    const body = RevokeSpacesSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return fail(c, 400, body.error.message, 'INVALID_INPUT');
    if (body.data.spaceRefs.some((r) => parseSpaceRef(r)?.authority !== c.get('did'))) {
      return fail(c, 403, 'you can only revoke your own spaces', 'NOT_SPACE_AUTHORITY');
    }
    await deps.store.disallow(c.get('did'), body.data.spaceRefs, body.data.did, now());
    return ok(c, { revoked: body.data.spaceRefs });
  });

  // Who can currently read the caller's spaces, for a "who can see this" screen
  // and migrating a space to member spaces (decision 0003).
  app.get('/api/v1/allowlist', requireDid(BROKER_METHOD.listAllowlist), async (c) => {
    const parsed = ListAllowlistQuerySchema.safeParse({
      space: c.req.query('space'),
      did: c.req.query('did'),
      limit: c.req.query('limit'),
      cursor: c.req.query('cursor'),
    });
    if (!parsed.success) return fail(c, 400, parsed.error.message, 'INVALID_INPUT');
    const issuerDid = c.get('did');
    const { space, did, cursor } = parsed.data;
    if (space && parseSpaceRef(space)?.authority !== issuerDid) {
      return fail(c, 403, 'you can only inspect your own spaces', 'NOT_SPACE_AUTHORITY');
    }
    if (cursor && parseSpaceRef(cursor.spaceRef)?.authority !== issuerDid) {
      return fail(c, 400, 'cursor does not belong to this issuer', 'INVALID_INPUT');
    }
    const limit = parsed.data.limit ?? MAX_ALLOWLIST_LIMIT;
    const rows = await deps.store.listAllowlist(issuerDid, { spaceRef: space, did, after: cursor, limit: limit + 1 });
    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    const last = items[items.length - 1];
    const nextCursor = hasMore && last ? encodeAllowlistCursor({ spaceRef: last.spaceRef, did: last.did }) : null;
    c.header('cache-control', 'no-store');
    return ok(c, { items, nextCursor });
  });

  // A recipient's device asks for a notify token per space (decision 0002). It
  // then calls authorizeSpaceSync on the issuer's PDS itself, passing `endpoint`
  // and the token, so no credential ever reaches the broker.
  app.post('/api/v1/watches', requireDid(BROKER_METHOD.watchSpaces), async (c) => {
    const body = CreateWatchesSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return fail(c, 400, body.error.message, 'INVALID_INPUT');
    const recipientDid = c.get('did');
    const { deviceId, spaceRefs } = body.data;
    const allowed = await Promise.all(spaceRefs.map((r) => deps.store.isAllowed(parseSpaceRef(r)?.authority ?? '', r, recipientDid)));
    if (allowed.includes(false)) return fail(c, 403, 'no access to one of these spaces', 'NOT_ALLOWED');
    const items = spaceRefs.map((spaceRef) => ({ spaceRef, token: newToken() }));
    const watches = await Promise.all(items.map(async (i) => ({ tokenHash: await hashToken(i.token), spaceRef: i.spaceRef, recipientDid, deviceId })));
    await deps.store.putWatches(watches, now());
    return ok(c, { endpoint: deps.publicBaseUrl, items }, 201);
  });

  // What changed while the app was closed: one call here, not one per space.
  // Pushes can be dropped, so this list is the record and a push is only a hint.
  app.get('/api/v1/changes', requireDid(BROKER_METHOD.listChanges), async (c) => {
    const deviceId = DeviceIdSchema.safeParse(c.req.query('deviceId'));
    if (!deviceId.success) return fail(c, 400, deviceId.error.message, 'INVALID_INPUT');
    // No cursor: acking what you've pulled brings up the rest.
    return ok(c, { items: await deps.store.listChanges(c.get('did'), deviceId.data, MAX_CHANGES) });
  });

  app.post('/api/v1/changes/ack', requireDid(BROKER_METHOD.ackChanges), async (c) => {
    const body = AckChangesSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return fail(c, 400, body.error.message, 'INVALID_INPUT');
    await deps.store.ackChanges(c.get('did'), body.data.deviceId, body.data.changes);
    return ok(c, { acked: body.data.changes.length });
  });

  // Decision 0003: the broker is the managing app of every channel and context
  // space. The issuer's PDS asks here before it issues a credential. It never
  // asks about the issuer, who always has access.
  app.get(`/xrpc/${ATPROTO_METHOD.checkAccess}`, async (c) => {
    const space = ShareableSpaceRefSchema.safeParse(c.req.query('space'));
    const repo = DidSchema.optional().safeParse(c.req.query('repo'));
    if (!space.success || !repo.success) return xrpcFail(c, 400, 'InvalidRequest', 'invalid space or repo');
    const authority = parseSpaceRef(space.data)?.authority;
    const caller = await deps.verifyCaller(c.req.raw, ATPROTO_METHOD.checkAccess);
    if (!authority || caller !== authority) return xrpcFail(c, 401, 'AuthRequired', 'service auth from the space authority required');
    c.header('cache-control', 'no-store');
    // No repo means an anonymous read. Only the issuer writes to these spaces.
    const read = repo.data !== undefined && (await deps.store.isAllowed(authority, space.data, repo.data));
    return c.json({ read, write: false });
  });

  // The two notify routes carry no service auth: the token is the proof.
  app.post(`/xrpc/${ATPROTO_METHOD.confirmRegistration}`, async (c) => {
    const body = ConfirmRegistrationSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return xrpcFail(c, 400, 'InvalidRequest', 'invalid body');
    if (!(await deps.store.hasWatch(await hashToken(body.data.token), body.data.space))) return xrpcFail(c, 400, 'InvalidRequest', 'unknown registration');
    return c.json({ challenge: body.data.challenge });
  });

  // An expired registration gets one last notice, so store the change before
  // answering: a 5xx is retried for days, a 200 never is. A 400 makes the PDS
  // drop a registration we no longer hold, such as a revoked recipient's.
  app.post(`/xrpc/${ATPROTO_METHOD.notifySpaceUpdate}`, async (c) => {
    const body = NotifySpaceUpdateSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return xrpcFail(c, 400, 'InvalidRequest', 'invalid body');
    const watch = await deps.store.markChanged(await hashToken(body.data.token), body.data.space, now());
    if (!watch) return xrpcFail(c, 400, 'InvalidRequest', 'unknown registration');
    try {
      await pushChange({ recipientDid: watch.recipientDid, deviceId: watch.deviceId, spaceRef: watch.spaceRef });
    } catch (err) {
      console.warn('change push failed; the device will find it in /api/v1/changes', err);
    }
    return c.json({});
  });

  app.all('/xrpc/*', (c) => xrpcFail(c, 501, 'MethodNotImplemented', 'method not implemented'));

  return app;
}
