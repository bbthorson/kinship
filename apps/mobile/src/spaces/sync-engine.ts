import type { AccountAgent } from '@atproto/lex-client';
import { l } from '@atproto/lex-schema';
import { managedspace, type NotifyRegistration, type NotifyRegistrationProvider, Spaces } from '@atproto/lex-space';
import { isValidDid, type NsidString, type SpaceRefString } from '@atproto/syntax';
import {
  type AllowlistEntry, type Bundle, type CardChannelRecord, CardChannelRecordSchema, type CardContextRecord,
  CardContextRecordSchema, type GrantEntry, NSID, parseSpaceRef, revokeBundle, type RevokeResult, type SpaceChange,
} from '@kinship/core';
import { z } from 'zod';
import { BrokerError, type KinshipBrokerClient } from './broker-client';
import { channelSpaceLex, contextSpaceLex } from './schemas';

const WATCH_BATCH_SIZE = 32;
const REVOKED_SPACE_ERRORS = new Set(['SpaceNotFound', 'SpaceDeleted', 'NotAllowed']);

export type SharedCard =
  | { kind: 'channel'; spaceRef: string; authority: string; cid: string; record: CardChannelRecord }
  | { kind: 'context'; spaceRef: string; authority: string; cid: string; record: CardContextRecord };

export interface CreatedSpaceResult {
  spaceRef: string;
  uri: string;
  cid: string;
}

export type RedeemAndWatchResult =
  | { status: 'pending'; requestId: string }
  | { status: 'granted'; issuerDid: string; spaceRefs: string[]; cards: SharedCard[] };

export interface PullPendingChangesResult {
  updated: SharedCard[];
  revoked: string[];
  failed: { spaceRef: string; error: unknown }[];
}

export interface SpaceSyncOptions {
  /** `<brokerDid>#kinship_broker`, set as `managingApp` on created spaces. */
  brokerServiceRef: string;
  /** Optional `@atproto/lex-space` `Spaces` instance (injectable with `safeFetch`/`plcUrl` in Node tests). */
  spaces?: Spaces;
}

const SpaceRefStringSchema = z.string().refine(
  (v): v is SpaceRefString => v.startsWith('at:space/') && parseSpaceRef(v) !== null,
  'invalid space ref',
);

const RecordObjectSchema = z.record(z.string(), z.unknown());
const lexMapSchema = l.lexMap();

/** Strips `undefined` keys recursively so `@atproto/lex-cbor` encodes optional fields cleanly. */
function stripUndefined(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripUndefined);
  if (typeof value === 'object' && value !== null) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) out[k] = stripUndefined(v);
    }
    return out;
  }
  return value;
}

function toTypedLexMap<T extends NsidString>(type: T, value: object) {
  const cleaned = stripUndefined(value);
  const parsed = lexMapSchema.parse(cleaned);
  return { ...parsed, $type: type };
}

function isRevokedError(err: unknown): boolean {
  if (err instanceof BrokerError) {
    return err.status === 403 && REVOKED_SPACE_ERRORS.has(err.error);
  }
  if (typeof err === 'object' && err !== null && 'error' in err && typeof err.error === 'string') {
    return REVOKED_SPACE_ERRORS.has(err.error);
  }
  return false;
}

async function fetchWatches(
  broker: KinshipBrokerClient,
  deviceId: string,
  spaceRefs: readonly string[],
): Promise<Map<string, NotifyRegistration>> {
  const map = new Map<string, NotifyRegistration>();
  for (let i = 0; i < spaceRefs.length; i += WATCH_BATCH_SIZE) {
    const batch = spaceRefs.slice(i, i + WATCH_BATCH_SIZE);
    const res = await broker.watchSpaces({ deviceId, spaceRefs: batch });
    for (const item of res.items) {
      map.set(item.spaceRef, { endpoint: res.endpoint, token: item.token });
    }
  }
  return map;
}

async function fetchWatchesTolerant(
  broker: KinshipBrokerClient,
  deviceId: string,
  spaceRefs: readonly string[],
): Promise<{ watches: Map<string, NotifyRegistration>; revoked: Set<string>; failed: Map<string, unknown> }> {
  const watches = new Map<string, NotifyRegistration>();
  const revoked = new Set<string>();
  const failed = new Map<string, unknown>();

  for (let i = 0; i < spaceRefs.length; i += WATCH_BATCH_SIZE) {
    const batch = spaceRefs.slice(i, i + WATCH_BATCH_SIZE);
    try {
      const res = await broker.watchSpaces({ deviceId, spaceRefs: batch });
      for (const item of res.items) {
        watches.set(item.spaceRef, { endpoint: res.endpoint, token: item.token });
      }
    } catch (err) {
      if (!isRevokedError(err) || batch.length === 1) {
        if (isRevokedError(err)) {
          for (const ref of batch) revoked.add(ref);
        } else {
          for (const ref of batch) failed.set(ref, err);
        }
        continue;
      }
      // Fall back to per-space watch requests so one revoked space never blocks the rest.
      for (const ref of batch) {
        try {
          const single = await broker.watchSpaces({ deviceId, spaceRefs: [ref] });
          const item = single.items[0];
          if (item) watches.set(item.spaceRef, { endpoint: single.endpoint, token: item.token });
        } catch (singleErr) {
          if (isRevokedError(singleErr)) revoked.add(ref);
          else failed.set(ref, singleErr);
        }
      }
    }
  }

  return { watches, revoked, failed };
}

function makeNotifyProvider(watches: ReadonlyMap<string, NotifyRegistration>): NotifyRegistrationProvider {
  return async (space) => watches.get(space.toString());
}

export function createSpaceSync(options: SpaceSyncOptions) {
  const spaces = options.spaces ?? new Spaces();

  async function createChannelSpace(agent: AccountAgent, record: CardChannelRecord): Promise<CreatedSpaceResult> {
    const valid = CardChannelRecordSchema.parse(record);
    const space = await spaces.createSpace(agent, channelSpaceLex, {
      policy: managedspace.policy.$build({ managingApp: options.brokerServiceRef }),
    });
    const res = await space.putRecord(toTypedLexMap(NSID.cardChannel, valid), 'self', { validate: false });
    return { spaceRef: space.uri, uri: res.body.uri, cid: res.body.cid };
  }

  async function createContextSpace(agent: AccountAgent, record: CardContextRecord): Promise<CreatedSpaceResult> {
    const valid = CardContextRecordSchema.parse(record);
    const space = await spaces.createSpace(agent, contextSpaceLex, {
      policy: managedspace.policy.$build({ managingApp: options.brokerServiceRef }),
    });
    const res = await space.putRecord(toTypedLexMap(NSID.cardContext, valid), 'self', { validate: false });
    return { spaceRef: space.uri, uri: res.body.uri, cid: res.body.cid };
  }

  async function updateChannelSpace(agent: AccountAgent, spaceRef: string, record: CardChannelRecord): Promise<CreatedSpaceResult> {
    const ref = SpaceRefStringSchema.parse(spaceRef);
    const valid = CardChannelRecordSchema.parse(record);
    const space = spaces.openSpace(channelSpaceLex, ref, { agent });
    const res = await space.putRecord(toTypedLexMap(NSID.cardChannel, valid), 'self', { validate: false });
    return { spaceRef: space.uri, uri: res.body.uri, cid: res.body.cid };
  }

  async function updateContextSpace(agent: AccountAgent, spaceRef: string, record: CardContextRecord): Promise<CreatedSpaceResult> {
    const ref = SpaceRefStringSchema.parse(spaceRef);
    const valid = CardContextRecordSchema.parse(record);
    const space = spaces.openSpace(contextSpaceLex, ref, { agent });
    const res = await space.putRecord(toTypedLexMap(NSID.cardContext, valid), 'self', { validate: false });
    return { spaceRef: space.uri, uri: res.body.uri, cid: res.body.cid };
  }

  async function revokeRecipientBundle(
    broker: KinshipBrokerClient,
    entry: GrantEntry,
    bundleId: string,
    recipientDid: string,
    bundles: ReadonlyMap<string, Bundle>,
  ): Promise<RevokeResult> {
    const result = revokeBundle(entry, bundleId, bundles);
    if (result.revokeSpaceRefs.length > 0) {
      await broker.revoke({ did: recipientDid, spaceRefs: result.revokeSpaceRefs });
    }
    return result;
  }

  async function listAllAllowlist(
    broker: KinshipBrokerClient,
    filter: { space?: string; did?: string } = {},
  ): Promise<AllowlistEntry[]> {
    const items: AllowlistEntry[] = [];
    let cursor: string | undefined;
    do {
      const page = await broker.listAllowlist({ ...filter, ...(cursor ? { cursor } : {}) });
      items.push(...page.items);
      cursor = page.nextCursor ?? undefined;
    } while (cursor !== undefined);
    return items;
  }

  async function readSharedSpace(
    agent: AccountAgent,
    spaceRef: string,
    notifyRegistrationProvider?: NotifyRegistrationProvider,
  ): Promise<SharedCard> {
    const ref = SpaceRefStringSchema.parse(spaceRef);
    const parsed = parseSpaceRef(ref);
    if (!parsed || !isValidDid(parsed.authority)) {
      throw new Error(`invalid shareable space ref: ${spaceRef}`);
    }
    const openOpts = notifyRegistrationProvider ? { agent, notifyRegistrationProvider } : { agent };

    if (parsed.type === NSID.spaceChannel) {
      const space = spaces.openSpace(channelSpaceLex, ref, openOpts);
      const res = await space.getRecord(NSID.cardChannel, 'self', { repo: parsed.authority });
      const raw = RecordObjectSchema.parse(res.body.value);
      return {
        kind: 'channel',
        spaceRef: ref,
        authority: parsed.authority,
        cid: res.body.cid ?? '',
        record: CardChannelRecordSchema.parse(raw),
      };
    }

    if (parsed.type === NSID.spaceContext) {
      const space = spaces.openSpace(contextSpaceLex, ref, openOpts);
      const res = await space.getRecord(NSID.cardContext, 'self', { repo: parsed.authority });
      const raw = RecordObjectSchema.parse(res.body.value);
      return {
        kind: 'context',
        spaceRef: ref,
        authority: parsed.authority,
        cid: res.body.cid ?? '',
        record: CardContextRecordSchema.parse(raw),
      };
    }

    throw new Error(`unsupported space type: ${parsed.type}`);
  }

  async function redeemAndWatch(
    agent: AccountAgent,
    broker: KinshipBrokerClient,
    deviceId: string,
    token: string,
  ): Promise<RedeemAndWatchResult> {
    const redeemed = await broker.redeemInvite({ token });
    if (redeemed.status === 'pending') return redeemed;

    const watches = await fetchWatches(broker, deviceId, redeemed.spaceRefs);
    const notifyProvider = makeNotifyProvider(watches);
    const cards: SharedCard[] = [];
    for (const ref of redeemed.spaceRefs) {
      cards.push(await readSharedSpace(agent, ref, notifyProvider));
    }
    return {
      status: 'granted',
      issuerDid: redeemed.issuerDid,
      spaceRefs: redeemed.spaceRefs,
      cards,
    };
  }

  async function pullPendingChanges(
    agent: AccountAgent,
    broker: KinshipBrokerClient,
    deviceId: string,
  ): Promise<PullPendingChangesResult> {
    const { items } = await broker.listChanges(deviceId);
    if (items.length === 0) return { updated: [], revoked: [], failed: [] };

    const refs = items.map((c) => c.spaceRef);
    const { watches, revoked: revokedRefs, failed: watchFailed } = await fetchWatchesTolerant(broker, deviceId, refs);
    const notifyProvider = makeNotifyProvider(watches);

    const updated: SharedCard[] = [];
    const revoked: string[] = [];
    const failed: { spaceRef: string; error: unknown }[] = [];
    const toAck: SpaceChange[] = [];

    for (const change of items) {
      if (revokedRefs.has(change.spaceRef)) {
        revoked.push(change.spaceRef);
        toAck.push(change);
        continue;
      }
      if (watchFailed.has(change.spaceRef)) {
        failed.push({ spaceRef: change.spaceRef, error: watchFailed.get(change.spaceRef) });
        continue;
      }
      try {
        updated.push(await readSharedSpace(agent, change.spaceRef, notifyProvider));
        toAck.push(change);
      } catch (err) {
        if (isRevokedError(err)) {
          revoked.push(change.spaceRef);
          toAck.push(change);
        } else {
          failed.push({ spaceRef: change.spaceRef, error: err });
        }
      }
    }

    if (toAck.length > 0) {
      await broker.ackChanges({ deviceId, changes: toAck });
    }

    return { updated, revoked, failed };
  }

  return {
    createChannelSpace,
    createContextSpace,
    updateChannelSpace,
    updateContextSpace,
    revokeRecipientBundle,
    listAllAllowlist,
    readSharedSpace,
    redeemAndWatch,
    pullPendingChanges,
  };
}
