import type { AccountAgent } from '@atproto/lex-client';
import { l } from '@atproto/lex-schema';
import { managedspace, type NotifyRegistration, type NotifyRegistrationProvider, Spaces } from '@atproto/lex-space';
import { isValidDid, type NsidString, type SpaceRefString } from '@atproto/syntax';
import {
  type Bundle,
  type CardChannelRecord,
  CardChannelRecordSchema,
  type CardContextRecord,
  CardContextRecordSchema,
  createTidClock,
  type GrantEntry,
  isShareableSpaceRef,
  NSID,
  parseSpaceRef,
  revokeBundle,
  type RevokeResult,
} from '@kinship/core';
import type { DunbarEvent, InteractionKind } from '@kinship/dunbar';
import type { AllowlistEntry, SpaceChange } from '@phonicfactory/bouncer-shared';
import { z } from 'zod';
import { type BouncerClient, BouncerError } from './bouncer-client';
import { channelSpaceLex, contextSpaceLex } from './schemas';

const WATCH_BATCH_SIZE = 32;
const DEFAULT_VITALITY_COOLDOWN_MS = 15 * 60 * 1000;
const REVOKED_SPACE_ERRORS = new Set(['SpaceNotFound', 'SpaceDeleted', 'NotAllowed']);

export type SharedCard =
  | { kind: 'channel'; spaceRef: string; authority: string; cid: string; record: CardChannelRecord }
  | { kind: 'context'; spaceRef: string; authority: string; cid: string; record: CardContextRecord };

export interface ExternalSpaceBinding {
  spaceRef: string;
  contactId: string;
  kind?: InteractionKind;
}

export type ExternalWatchRenewal = (spaceRef: string, notify: NotifyRegistration) => Promise<void>;

export interface VitalityPing {
  spaceRef: string;
  contactId: string;
  event: Extract<DunbarEvent, { type: 'interaction' }>;
}

/** What a pull learned and has to be kept. */
export type PulledChanges = Pick<PullPendingChangesResult, 'updated' | 'vitality' | 'revoked'>;

export interface PullPendingChangesOptions {
  /**
   * Stores what was pulled. Bouncer forgets a change once it's acked, so this runs
   * first, and if it throws nothing is acked and the next pull gets the changes again.
   */
  save: (changes: PulledChanges) => Promise<void>;
  externalBindings?: ReadonlyMap<string, ExternalSpaceBinding>;
  lastVitalityAt?: ReadonlyMap<string, number>;
  vitalityCooldownMs?: number;
  makeTid?: () => string;
  renewExternalWatch?: ExternalWatchRenewal;
}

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
  vitality: VitalityPing[];
  revoked: string[];
  failed: { spaceRef: string; error: unknown }[];
}

export interface SpaceSyncOptions {
  /** `<bouncerDid>#bouncer`, set as `managingApp` on created spaces. */
  bouncerServiceRef: string;
  /** Optional `@atproto/lex-space` `Spaces` instance (injectable with `safeFetch`/`plcUrl` in Node tests). */
  spaces?: Spaces;
}

const UriStringSchema = z
  .string()
  .refine((v): v is `${string}:${string}` => /^[a-z][a-z0-9+.-]*:/.test(v), 'not a URI');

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
  if (err instanceof BouncerError) {
    return err.status === 403 && REVOKED_SPACE_ERRORS.has(err.code);
  }
  if (typeof err === 'object' && err !== null && 'error' in err && typeof err.error === 'string') {
    return REVOKED_SPACE_ERRORS.has(err.error);
  }
  return false;
}

async function fetchWatches(
  broker: BouncerClient,
  deviceId: string,
  spaceRefs: readonly string[],
): Promise<Map<string, NotifyRegistration>> {
  const map = new Map<string, NotifyRegistration>();
  for (let i = 0; i < spaceRefs.length; i += WATCH_BATCH_SIZE) {
    const batch = spaceRefs.slice(i, i + WATCH_BATCH_SIZE);
    const res = await broker.watchSpaces({ deviceId, spaceRefs: batch });
    const endpoint = UriStringSchema.parse(res.endpoint);
    for (const item of res.items) {
      map.set(item.spaceRef, { endpoint, token: item.token });
    }
  }
  return map;
}

async function fetchWatchesTolerant(
  broker: BouncerClient,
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
      const endpoint = UriStringSchema.parse(res.endpoint);
      for (const item of res.items) {
        watches.set(item.spaceRef, { endpoint, token: item.token });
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
          const endpoint = UriStringSchema.parse(single.endpoint);
          const item = single.items[0];
          if (item) watches.set(item.spaceRef, { endpoint, token: item.token });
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
      policy: managedspace.policy.$build({ managingApp: options.bouncerServiceRef }),
    });
    const res = await space.putRecord(toTypedLexMap(NSID.cardChannel, valid), 'self', { validate: false });
    return { spaceRef: space.uri, uri: res.body.uri, cid: res.body.cid };
  }

  async function createContextSpace(agent: AccountAgent, record: CardContextRecord): Promise<CreatedSpaceResult> {
    const valid = CardContextRecordSchema.parse(record);
    const space = await spaces.createSpace(agent, contextSpaceLex, {
      policy: managedspace.policy.$build({ managingApp: options.bouncerServiceRef }),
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
    broker: BouncerClient,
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
    broker: BouncerClient,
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
    broker: BouncerClient,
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

  async function watchExternalSpaces(
    broker: BouncerClient,
    deviceId: string,
    spaceRefs: readonly string[],
    registerWithPds?: ExternalWatchRenewal,
  ): Promise<Map<string, NotifyRegistration>> {
    const watches = await fetchWatches(broker, deviceId, spaceRefs);
    if (registerWithPds) {
      for (const [ref, notify] of watches) {
        await registerWithPds(ref, notify);
      }
    }
    return watches;
  }

  async function unwatchExternalSpaces(
    broker: BouncerClient,
    deviceId: string,
    spaceRefs: readonly string[],
  ): Promise<string[]> {
    const unwatched: string[] = [];
    for (let i = 0; i < spaceRefs.length; i += WATCH_BATCH_SIZE) {
      const batch = spaceRefs.slice(i, i + WATCH_BATCH_SIZE);
      const res = await broker.unwatchSpaces({ deviceId, spaceRefs: batch });
      unwatched.push(...res.unwatched);
    }
    return unwatched;
  }

  async function pullPendingChanges(
    agent: AccountAgent,
    broker: BouncerClient,
    deviceId: string,
    opts: PullPendingChangesOptions,
  ): Promise<PullPendingChangesResult> {
    const { items } = await broker.listChanges(deviceId);
    if (items.length === 0) return { updated: [], vitality: [], revoked: [], failed: [] };

    const cardChanges = items.filter((c) => isShareableSpaceRef(c.spaceRef));
    const externalChanges = items.filter((c) => !isShareableSpaceRef(c.spaceRef));

    const updated: SharedCard[] = [];
    const vitality: VitalityPing[] = [];
    const revoked: string[] = [];
    const failed: { spaceRef: string; error: unknown }[] = [];
    const toAck: SpaceChange[] = [];

    if (cardChanges.length > 0) {
      const cardRefs = cardChanges.map((c) => c.spaceRef);
      const { watches, revoked: revokedRefs, failed: watchFailed } = await fetchWatchesTolerant(broker, deviceId, cardRefs);
      const notifyProvider = makeNotifyProvider(watches);

      for (const change of cardChanges) {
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
    }

    if (externalChanges.length > 0) {
      const bindings = opts.externalBindings ?? new Map<string, ExternalSpaceBinding>();
      const cooldownMs = opts.vitalityCooldownMs ?? DEFAULT_VITALITY_COOLDOWN_MS;
      const lastSeen = new Map<string, number>(opts.lastVitalityAt);
      const tidClock = createTidClock(Math.floor(Math.random() * 1024));
      const makeTid = opts.makeTid ?? ((at: number) => tidClock(at));

      const boundChanges = externalChanges.filter((c) => bindings.has(c.spaceRef));
      const unboundChanges = externalChanges.filter((c) => !bindings.has(c.spaceRef));

      if (unboundChanges.length > 0) {
        const refs = [...new Set(unboundChanges.map((c) => c.spaceRef))];
        await unwatchExternalSpaces(broker, deviceId, refs);
        for (const change of unboundChanges) {
          revoked.push(change.spaceRef);
          toAck.push(change);
        }
      }

      if (boundChanges.length > 0) {
        let renewedWatches = new Map<string, NotifyRegistration>();
        let renewWatchFailed = new Map<string, unknown>();
        if (opts.renewExternalWatch) {
          const boundRefs = [...new Set(boundChanges.map((c) => c.spaceRef))];
          const fetched = await fetchWatchesTolerant(broker, deviceId, boundRefs);
          renewedWatches = fetched.watches;
          renewWatchFailed = fetched.failed;
          for (const ref of fetched.revoked) {
            await unwatchExternalSpaces(broker, deviceId, [ref]);
          }
        }

        const handledRevoked = new Set<string>();
        const handledFailed = new Set<string>();
        const renewedRefs = new Set<string>();

        for (const change of boundChanges) {
          const binding = bindings.get(change.spaceRef);
          if (!binding) continue;

          if (opts.renewExternalWatch && !renewedRefs.has(change.spaceRef)) {
            if (renewWatchFailed.has(change.spaceRef)) {
              failed.push({ spaceRef: change.spaceRef, error: renewWatchFailed.get(change.spaceRef) });
              handledFailed.add(change.spaceRef);
              continue;
            }
            const notify = renewedWatches.get(change.spaceRef);
            if (!notify) {
              revoked.push(change.spaceRef);
              toAck.push(change);
              handledRevoked.add(change.spaceRef);
              continue;
            }
            try {
              await opts.renewExternalWatch(change.spaceRef, notify);
              renewedRefs.add(change.spaceRef);
            } catch (err) {
              if (isRevokedError(err)) {
                await unwatchExternalSpaces(broker, deviceId, [change.spaceRef]);
                revoked.push(change.spaceRef);
                toAck.push(change);
                handledRevoked.add(change.spaceRef);
              } else {
                failed.push({ spaceRef: change.spaceRef, error: err });
                handledFailed.add(change.spaceRef);
              }
              continue;
            }
          } else if (handledRevoked.has(change.spaceRef)) {
            revoked.push(change.spaceRef);
            toAck.push(change);
            continue;
          } else if (handledFailed.has(change.spaceRef)) {
            continue;
          }

          // Zero-content hard line: log only a DunbarEvent vitality ping; never read records/blobs.
          const prev = lastSeen.get(change.spaceRef);
          if (prev === undefined || change.changedAt - prev >= cooldownMs) {
            const event: Extract<DunbarEvent, { type: 'interaction' }> = {
              tid: opts.makeTid ? opts.makeTid() : tidClock(change.changedAt),
              contactId: binding.contactId,
              at: change.changedAt,
              type: 'interaction',
              kind: binding.kind ?? 'space_activity',
            };
            vitality.push({ spaceRef: change.spaceRef, contactId: binding.contactId, event });
            lastSeen.set(change.spaceRef, change.changedAt);
          }
          toAck.push(change);
        }
      }
    }

    if (toAck.length > 0) {
      await opts.save({ updated, vitality, revoked });
      await broker.ackChanges({ deviceId, changes: toAck });
    }

    return { updated, vitality, revoked, failed };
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
    watchExternalSpaces,
    unwatchExternalSpaces,
    pullPendingChanges,
  };
}
