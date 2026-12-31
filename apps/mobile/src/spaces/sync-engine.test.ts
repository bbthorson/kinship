import type { AccountAgent } from '@atproto/lex-client';
import type { NotifyRegistrationProvider, Spaces } from '@atproto/lex-space';
import { type Bundle, NSID } from '@kinship/core';
import type { SpaceChange } from '@phonicfactory/bouncer-shared';
import { describe, expect, it, vi } from 'vitest';
import { type BouncerClient, BouncerError } from './bouncer-client';
import { clearDevicePushToken, syncDevicePushToken } from './push';
import { createSpaceSync } from './sync-engine';

const ALICE = 'did:plc:alice';
const BOB = 'did:plc:bob';
const BOUNCER_REF = 'did:web:bouncer.test#bouncer';
const CELL = `at:space/${ALICE}/app.kinship.space.channel/3kcell`;
const EMAIL = `at:space/${ALICE}/app.kinship.space.channel/3kemail`;
const RUGBY = `at:space/${ALICE}/app.kinship.space.context/3krugby`;
const PHONE = '6f1c3a52-6b1e-4a53-9a0e-0d5c5a2f7b11';

const makeAgent = (did: `did:${string}:${string}`): AccountAgent => ({
  did,
  fetchHandler: async () => new Response('{}', { status: 500 }),
});

function makeFakeSpaces(records: Record<string, { cid: string; value: Record<string, unknown> }>) {
  const putCalls: { spaceRef: string; record: Record<string, unknown> }[] = [];
  const createdPolicies: unknown[] = [];
  const readErrors = new Map<string, unknown>();
  const notifiedSpaces: string[] = [];

  const spaces = {
    createSpace: vi.fn(async (_agent: AccountAgent, ns: { spaceType?: string; $spaceType?: string }, input: { policy: unknown }) => {
      createdPolicies.push(input.policy);
      const ref = ns.$spaceType === NSID.spaceContext ? RUGBY : CELL;
      return {
        uri: ref,
        putRecord: vi.fn(async (record: Record<string, unknown>) => {
          putCalls.push({ spaceRef: ref, record });
          records[ref] = { cid: 'bafycreated', value: record };
          return { body: { uri: `at://${ALICE}/${String(record.$type)}/self`, cid: 'bafycreated' } };
        }),
      };
    }),
    openSpace: vi.fn(
      (
        _ns: unknown,
        ref: string,
        opts: { agent: AccountAgent; notifyRegistrationProvider?: NotifyRegistrationProvider },
      ) => ({
        uri: ref,
        putRecord: vi.fn(async (record: Record<string, unknown>) => {
          putCalls.push({ spaceRef: ref, record });
          records[ref] = { cid: 'bafyupdated', value: record };
          return { body: { uri: `at://${ALICE}/${String(record.$type)}/self`, cid: 'bafyupdated' } };
        }),
        getRecord: vi.fn(async () => {
          if (opts.notifyRegistrationProvider) {
            const reg = await opts.notifyRegistrationProvider({ toString: () => ref } as never, {});
            if (reg) notifiedSpaces.push(ref);
          }
          if (readErrors.has(ref)) throw readErrors.get(ref);
          const rec = records[ref];
          if (!rec) throw Object.assign(new Error('missing'), { error: 'SpaceNotFound' });
          return { body: { uri: `at://${ALICE}/record/self`, cid: rec.cid, value: rec.value } };
        }),
      }),
    ),
  };

  return {
    spaces: spaces as unknown as Spaces,
    putCalls,
    createdPolicies,
    readErrors,
    notifiedSpaces,
  };
}

describe('createSpaceSync', () => {
  const cellRecord = {
    $type: NSID.cardChannel,
    label: 'Cell',
    value: { $type: `${NSID.cardChannel}#phone`, e164: '+15550000001', kind: 'mobile' },
  } as const;
  const emailRecord = {
    $type: NSID.cardChannel,
    label: 'Email',
    value: { $type: `${NSID.cardChannel}#email`, address: 'alice@example.test' },
  } as const;
  const rugbyRecord = {
    $type: NSID.cardContext,
    name: 'Rugby',
    nickname: 'Ace',
  } as const;

  it('creates and updates managed channel and context spaces without undefined keys', async () => {
    const fake = makeFakeSpaces({});
    const sync = createSpaceSync({ bouncerServiceRef: BOUNCER_REF, spaces: fake.spaces });
    const alice = makeAgent(ALICE);

    const c = await sync.createChannelSpace(alice, { ...cellRecord, label: undefined });
    expect(c.spaceRef).toBe(CELL);
    expect(fake.createdPolicies[0]).toEqual({
      $type: 'com.atproto.managedspace.policy',
      managingApp: BOUNCER_REF,
    });
    expect('label' in (fake.putCalls[0]?.record ?? {})).toBe(false);

    const r = await sync.createContextSpace(alice, rugbyRecord);
    expect(r.spaceRef).toBe(RUGBY);

    await sync.updateChannelSpace(alice, CELL, cellRecord);
    await sync.updateContextSpace(alice, RUGBY, { ...rugbyRecord, role: 'Captain' });
    expect(fake.putCalls).toHaveLength(4);
  });

  it('revokes only unreferenced spaces via Grant Ledger and paginates listAllAllowlist', async () => {
    const fake = makeFakeSpaces({});
    const sync = createSpaceSync({ bouncerServiceRef: BOUNCER_REF, spaces: fake.spaces });
    const revoke = vi.fn(async () => ({ revoked: [RUGBY] }));
    const listAllowlist = vi
      .fn()
      .mockResolvedValueOnce({ items: [{ spaceRef: CELL, did: BOB, grantedAt: 1 }], nextCursor: 'c1' })
      .mockResolvedValueOnce({ items: [{ spaceRef: RUGBY, did: BOB, grantedAt: 2 }], nextCursor: null });

    const broker = { revoke, listAllowlist } as unknown as BouncerClient;
    const bundles = new Map<string, Bundle>([
      ['rugby', { id: 'rugby', spaceRefs: [CELL, RUGBY] }],
      ['friends', { id: 'friends', spaceRefs: [CELL] }],
    ]);

    const res = await sync.revokeRecipientBundle(
      broker,
      { targetDidHash: 'hash', activeBundles: ['rugby', 'friends'] },
      'rugby',
      BOB,
      bundles,
    );
    expect(res.revokeSpaceRefs).toEqual([RUGBY]);
    expect(res.retainedSpaceRefs).toEqual([CELL]);
    expect(revoke).toHaveBeenCalledWith({ did: BOB, spaceRefs: [RUGBY] });

    // No broker call when all spaces remain retained.
    revoke.mockClear();
    const noop = await sync.revokeRecipientBundle(
      broker,
      { targetDidHash: 'hash', activeBundles: ['rugby', 'friends'] },
      'friends',
      BOB,
      bundles,
    );
    expect(noop.revokeSpaceRefs).toEqual([]);
    expect(revoke).not.toHaveBeenCalled();

    const all = await sync.listAllAllowlist(broker, { did: BOB });
    expect(all).toHaveLength(2);
    expect(listAllowlist).toHaveBeenNthCalledWith(2, { did: BOB, cursor: 'c1' });
  });

  it('redeems invites, registers watches, and reads verified cards', async () => {
    const fake = makeFakeSpaces({
      [CELL]: { cid: 'c1', value: cellRecord },
      [RUGBY]: { cid: 'c2', value: rugbyRecord },
    });
    const sync = createSpaceSync({ bouncerServiceRef: BOUNCER_REF, spaces: fake.spaces });
    const broker = {
      redeemInvite: vi.fn(async () => ({ status: 'granted' as const, issuerDid: ALICE, spaceRefs: [CELL, RUGBY] })),
      watchSpaces: vi.fn(async () => ({
        endpoint: 'https://bouncer.test',
        items: [
          { spaceRef: CELL, token: 't1' },
          { spaceRef: RUGBY, token: 't2' },
        ],
      })),
    } as unknown as BouncerClient;

    const result = await sync.redeemAndWatch(makeAgent(BOB), broker, PHONE, 'inv-tok');
    expect(result.status).toBe('granted');
    if (result.status !== 'granted') return;
    expect(result.cards).toHaveLength(2);
    expect(result.cards[0]?.kind).toBe('channel');
    expect(result.cards[1]?.kind).toBe('context');
    expect(fake.notifiedSpaces).toEqual([CELL, RUGBY]);
  });

  it('isolates revoked spaces and leaves transient failures unacked in pullPendingChanges', async () => {
    const fake = makeFakeSpaces({
      [CELL]: { cid: 'c1', value: cellRecord },
      [EMAIL]: { cid: 'c2', value: emailRecord },
    });
    const transientErr = new Error('PDS timeout');
    fake.readErrors.set(EMAIL, transientErr);

    const changes: SpaceChange[] = [
      { spaceRef: CELL, changedAt: 10 },
      { spaceRef: RUGBY, changedAt: 20 },
      { spaceRef: EMAIL, changedAt: 30 },
    ];
    const ackChanges = vi.fn(async () => ({ acked: 2 }));
    const save = vi.fn(async () => {});
    const watchSpaces = vi.fn(async (input: { spaceRefs: string[] }) => {
      if (input.spaceRefs.includes(RUGBY)) {
        throw new BouncerError(403, 'NotAllowed', 'no access to one of these spaces');
      }
      return {
        endpoint: 'https://bouncer.test',
        items: input.spaceRefs.map((ref) => ({ spaceRef: ref, token: `tok-${ref}` })),
      };
    });
    const broker = {
      listChanges: vi.fn(async () => ({ items: changes })),
      watchSpaces,
      ackChanges,
    } as unknown as BouncerClient;

    const sync = createSpaceSync({ bouncerServiceRef: BOUNCER_REF, spaces: fake.spaces });
    const res = await sync.pullPendingChanges(makeAgent(BOB), broker, PHONE, { save });

    expect(res.updated.map((u) => u.spaceRef)).toEqual([CELL]);
    expect(res.revoked).toEqual([RUGBY]);
    expect(res.failed).toEqual([{ spaceRef: EMAIL, error: transientErr }]);
    expect(save).toHaveBeenCalledWith({ updated: res.updated, vitality: [], revoked: [RUGBY] });
    // Ack includes succeeded (CELL) and revoked (RUGBY), excludes transient failure (EMAIL).
    expect(ackChanges).toHaveBeenCalledWith({
      deviceId: PHONE,
      changes: [
        { spaceRef: CELL, changedAt: 10 },
        { spaceRef: RUGBY, changedAt: 20 },
      ],
    });
  });

  it('acks nothing until what it pulled is saved', async () => {
    const fake = makeFakeSpaces({ [CELL]: { cid: 'c1', value: cellRecord } });
    const order: string[] = [];
    const broker = {
      listChanges: vi.fn(async () => ({ items: [{ spaceRef: CELL, changedAt: 10 }] })),
      watchSpaces: vi.fn(async () => ({ endpoint: 'https://bouncer.test', items: [{ spaceRef: CELL, token: 't1' }] })),
      ackChanges: vi.fn(async () => {
        order.push('ack');
        return { acked: 1 };
      }),
    } as unknown as BouncerClient;
    const sync = createSpaceSync({ bouncerServiceRef: BOUNCER_REF, spaces: fake.spaces });
    const pull = (save: () => Promise<void>) => sync.pullPendingChanges(makeAgent(BOB), broker, PHONE, { save });

    await expect(pull(() => Promise.reject(new Error('disk full')))).rejects.toThrow('disk full');
    expect(order).toEqual([]);

    await pull(async () => void order.push('save'));
    expect(order).toEqual(['save', 'ack']);
  });

  it('syncs and clears device push tokens only when changed', async () => {
    const registerDevice = vi.fn(async () => ({ registered: true as const }));
    const unregisterDevice = vi.fn(async () => ({ unregistered: true as const }));
    const broker = { registerDevice, unregisterDevice } as unknown as BouncerClient;

    expect(await syncDevicePushToken(broker, PHONE, async () => null)).toBeNull();
    expect(registerDevice).not.toHaveBeenCalled();

    expect(
      await syncDevicePushToken(broker, PHONE, async () => ({ platform: 'android', pushToken: 'tok-1' })),
    ).toBe('tok-1');
    expect(registerDevice).toHaveBeenCalledOnce();

    // Unchanged token skips RPC.
    expect(
      await syncDevicePushToken(broker, PHONE, async () => ({ platform: 'android', pushToken: 'tok-1' }), 'tok-1'),
    ).toBe('tok-1');
    expect(registerDevice).toHaveBeenCalledOnce();

    await clearDevicePushToken(broker, PHONE);
    expect(unregisterDevice).toHaveBeenCalledWith({ deviceId: PHONE });
  });

  it('logs content-free DunbarEvent vitality pings for external spaces without calling openSpace', async () => {
    const conv = `at:space/${ALICE}/dev.antiphony.space.conversation/pair1`;
    const fake = makeFakeSpaces({});
    const ackChanges = vi.fn(async () => ({ acked: 2 }));
    const broker = {
      listChanges: vi.fn(async () => ({
        items: [
          { spaceRef: conv, changedAt: 1_000_000 },
          { spaceRef: conv, changedAt: 1_005_000 }, // within 15m cooldown
          { spaceRef: conv, changedAt: 2_000_000 }, // after 15m cooldown
        ],
      })),
      ackChanges,
    } as unknown as BouncerClient;

    let seq = 0;
    const sync = createSpaceSync({ bouncerServiceRef: BOUNCER_REF, spaces: fake.spaces });
    const res = await sync.pullPendingChanges(makeAgent(BOB), broker, PHONE, {
      save: async () => {},
      externalBindings: new Map([[conv, { spaceRef: conv, contactId: 'contact-alice' }]]),
      makeTid: () => `tid-${++seq}`,
    });

    expect(fake.spaces.openSpace).not.toHaveBeenCalled();
    expect(res.updated).toEqual([]);
    expect(res.revoked).toEqual([]);
    expect(res.failed).toEqual([]);
    expect(res.vitality).toEqual([
      {
        spaceRef: conv,
        contactId: 'contact-alice',
        event: { tid: 'tid-1', contactId: 'contact-alice', at: 1_000_000, type: 'interaction', kind: 'space_activity' },
      },
      {
        spaceRef: conv,
        contactId: 'contact-alice',
        event: { tid: 'tid-2', contactId: 'contact-alice', at: 2_000_000, type: 'interaction', kind: 'space_activity' },
      },
    ]);
    expect(ackChanges).toHaveBeenCalledWith({
      deviceId: PHONE,
      changes: [
        { spaceRef: conv, changedAt: 1_000_000 },
        { spaceRef: conv, changedAt: 1_005_000 },
        { spaceRef: conv, changedAt: 2_000_000 },
      ],
    });
  });

  it('unwatches unlinked external spaces and spaces revoked during renewal', async () => {
    const unlinked = `at:space/${ALICE}/audio.voxpop.space.dm/old`;
    const revokedConv = `at:space/${ALICE}/dev.antiphony.space.conversation/revoked`;
    const fake = makeFakeSpaces({});
    const unwatchSpaces = vi.fn(async (input: { spaceRefs: string[] }) => ({ unwatched: input.spaceRefs }));
    const watchSpaces = vi.fn(async (input: { spaceRefs: string[] }) => ({
      endpoint: 'https://bouncer.test',
      items: input.spaceRefs.map((ref) => ({ spaceRef: ref, token: `tok-${ref}` })),
    }));
    const ackChanges = vi.fn(async () => ({ acked: 2 }));
    const broker = {
      listChanges: vi.fn(async () => ({
        items: [
          { spaceRef: unlinked, changedAt: 10 },
          { spaceRef: revokedConv, changedAt: 20 },
        ],
      })),
      watchSpaces,
      unwatchSpaces,
      ackChanges,
    } as unknown as BouncerClient;

    const sync = createSpaceSync({ bouncerServiceRef: BOUNCER_REF, spaces: fake.spaces });
    const res = await sync.pullPendingChanges(makeAgent(BOB), broker, PHONE, {
      save: async () => {},
      externalBindings: new Map([[revokedConv, { spaceRef: revokedConv, contactId: 'contact-alice' }]]),
      renewExternalWatch: async () => {
        throw Object.assign(new Error('not found'), { error: 'SpaceNotFound' });
      },
    });

    expect(fake.spaces.openSpace).not.toHaveBeenCalled();
    expect(res.vitality).toEqual([]);
    expect(res.revoked).toEqual([unlinked, revokedConv]);
    expect(unwatchSpaces).toHaveBeenCalledWith({ deviceId: PHONE, spaceRefs: [unlinked] });
    expect(unwatchSpaces).toHaveBeenCalledWith({ deviceId: PHONE, spaceRefs: [revokedConv] });
    expect(ackChanges).toHaveBeenCalledOnce();
  });

  it('provides watchExternalSpaces and unwatchExternalSpaces helpers', async () => {
    const conv = `at:space/${ALICE}/dev.antiphony.space.conversation/pair1`;
    const fake = makeFakeSpaces({});
    const registerWithPds = vi.fn(async () => {});
    const broker = {
      watchSpaces: vi.fn(async () => ({
        endpoint: 'https://bouncer.test',
        items: [{ spaceRef: conv, token: 'tok-1' }],
      })),
      unwatchSpaces: vi.fn(async () => ({ unwatched: [conv] })),
    } as unknown as BouncerClient;

    const sync = createSpaceSync({ bouncerServiceRef: BOUNCER_REF, spaces: fake.spaces });
    const watches = await sync.watchExternalSpaces(broker, PHONE, [conv], registerWithPds);
    expect(watches.get(conv)).toEqual({ endpoint: 'https://bouncer.test', token: 'tok-1' });
    expect(registerWithPds).toHaveBeenCalledWith(conv, { endpoint: 'https://bouncer.test', token: 'tok-1' });
    expect(await sync.unwatchExternalSpaces(broker, PHONE, [conv])).toEqual([conv]);
  });
});
