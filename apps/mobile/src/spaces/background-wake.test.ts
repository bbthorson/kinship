import type { AccountAgent } from '@atproto/lex-client';
import type { Spaces } from '@atproto/lex-space';
import { NSID } from '@kinship/core';
import { describe, expect, it, vi } from 'vitest';
import {
  createChangeSyncRunner,
  extractPushPayload,
  handleBackgroundPush,
  shouldPresentNotification,
} from './background-wake';
import type { BouncerClient } from './bouncer-client';
import { createSpaceSync, type PullPendingChangesResult } from './sync-engine';

const ALICE = 'did:plc:alice';
const BOB = 'did:plc:bob';
const BOUNCER_REF = 'did:web:bouncer.test#bouncer';
const CELL = `at:space/${ALICE}/app.kinship.space.channel/3kcell`;
const RUGBY = `at:space/${ALICE}/app.kinship.space.context/3krugby`;
const VAULT = `at:space/${ALICE}/app.kinship.space.vault/self`;
const EXTERNAL = `at:space/${ALICE}/dev.antiphony.space.conversation/pair1`;
const PHONE = '6f1c3a52-6b1e-4a53-9a0e-0d5c5a2f7b11';

const makeAgent = (did: `did:${string}:${string}`): AccountAgent => ({
  did,
  fetchHandler: async () => new Response('{}', { status: 500 }),
});

const emptyResult = (): PullPendingChangesResult => ({
  updated: [],
  vitality: [],
  revoked: [],
  failed: [],
});

describe('extractPushPayload', () => {
  it('parses direct, FCM data, Expo notification, and JSON-encoded envelopes', () => {
    const change = { kind: 'change', spaceRef: CELL };
    expect(extractPushPayload(change)).toEqual(change);
    expect(extractPushPayload({ kind: 'change', spaceRef: RUGBY })).toEqual({ kind: 'change', spaceRef: RUGBY });
    expect(extractPushPayload({ kind: 'change', spaceRef: EXTERNAL })).toEqual({ kind: 'change', spaceRef: EXTERNAL });
    expect(extractPushPayload({ data: change })).toEqual(change);
    expect(extractPushPayload({ notification: { request: { content: { data: change } } } })).toEqual(change);
    expect(extractPushPayload({ data: { dataString: JSON.stringify(change) } })).toEqual(change);
    expect(extractPushPayload({ data: { body: JSON.stringify(change) } })).toEqual(change);
  });

  it('parses redeemed and pending alert payloads', () => {
    expect(extractPushPayload({ data: { kind: 'redeemed', requesterDid: BOB, bundleId: 'rugby' } })).toEqual({
      kind: 'redeemed',
      requesterDid: BOB,
      bundleId: 'rugby',
    });
    expect(extractPushPayload({ notification: { data: { kind: 'pending', requesterDid: BOB, bundleId: 'work' } } })).toEqual({
      kind: 'pending',
      requesterDid: BOB,
      bundleId: 'work',
    });
  });

  it('rejects vault space refs, malformed JSON, and unrelated payloads', () => {
    expect(extractPushPayload({ kind: 'change', spaceRef: VAULT })).toBeNull();
    expect(extractPushPayload({ data: { dataString: '{not-json' } })).toBeNull();
    expect(extractPushPayload({ data: { body: JSON.stringify({ kind: 'unknown' }) } })).toBeNull();
    expect(extractPushPayload(null)).toBeNull();
    expect(extractPushPayload('hello')).toBeNull();
  });
});

describe('shouldPresentNotification', () => {
  it('suppresses silent change wakes and shows only redeemed/pending alerts', () => {
    expect(shouldPresentNotification({ kind: 'change', spaceRef: CELL })).toBe(false);
    expect(shouldPresentNotification({ data: { kind: 'change', spaceRef: EXTERNAL } })).toBe(false);
    expect(shouldPresentNotification({ kind: 'redeemed', requesterDid: BOB, bundleId: 'rugby' })).toBe(true);
    expect(shouldPresentNotification({ data: { kind: 'pending', requesterDid: BOB, bundleId: 'work' } })).toBe(true);
    expect(shouldPresentNotification({ foo: 'bar' })).toBe(false);
    expect(shouldPresentNotification(null)).toBe(false);
  });
});

describe('createChangeSyncRunner', () => {
  it('coalesces overlapping triggers into at most one follow-up sequential run', async () => {
    let active = 0;
    let maxActive = 0;
    let calls = 0;
    let releaseFirst: (() => void) | undefined;

    const runner = createChangeSyncRunner(async () => {
      calls += 1;
      active += 1;
      maxActive = Math.max(maxActive, active);
      if (calls === 1) {
        await new Promise<void>((resolve) => {
          releaseFirst = resolve;
        });
      }
      active -= 1;
      return emptyResult();
    });

    const p1 = runner.trigger();
    const p2 = runner.trigger();
    const p3 = runner.trigger();
    expect(calls).toBe(1);
    releaseFirst?.();
    await Promise.all([p1, p2, p3]);

    expect(maxActive).toBe(1);
    expect(calls).toBe(2);
  });

  it('recovers cleanly after a rejected run', async () => {
    const run = vi
      .fn<() => Promise<PullPendingChangesResult>>()
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValueOnce(emptyResult());
    const runner = createChangeSyncRunner(run);

    await expect(runner.trigger()).rejects.toThrow('network down');
    expect(await runner.trigger()).toEqual(emptyResult());
    expect(run).toHaveBeenCalledTimes(2);
  });
});

describe('handleBackgroundPush', () => {
  it('runs listChanges -> readSharedSpace -> ackChanges on change wake', async () => {
    const cellRecord = {
      $type: NSID.cardChannel,
      label: 'Cell',
      value: { $type: `${NSID.cardChannel}#phone`, e164: '+15550000001', kind: 'mobile' },
    };
    const fakeSpaces = {
      openSpace: vi.fn((_ns: unknown, ref: string) => ({
        uri: ref,
        getRecord: vi.fn(async () => ({
          body: { uri: `at://${ALICE}/record/self`, cid: 'bafy1', value: cellRecord },
        })),
      })),
    } as unknown as Spaces;
    const sync = createSpaceSync({ bouncerServiceRef: BOUNCER_REF, spaces: fakeSpaces });

    const listChanges = vi.fn(async () => ({ items: [{ spaceRef: CELL, changedAt: 100 }] }));
    const watchSpaces = vi.fn(async () => ({
      endpoint: 'https://bouncer.test',
      items: [{ spaceRef: CELL, token: 'tok-1' }],
    }));
    const ackChanges = vi.fn(async () => ({ acked: 1 }));
    const broker = { listChanges, watchSpaces, ackChanges } as unknown as BouncerClient;
    const save = vi.fn(async () => {});

    const outcome = await handleBackgroundPush(
      { data: { data: { kind: 'change', spaceRef: CELL } } },
      {
        getSession: async () => ({ did: BOB, agent: makeAgent(BOB), deviceId: PHONE }),
        createBouncer: () => broker,
        pullPendingChanges: sync.pullPendingChanges,
        getPullOptions: () => ({ save }),
      },
    );

    expect(outcome.status).toBe('synced');
    if (outcome.status !== 'synced') return;
    expect(outcome.result.updated.map((u) => u.spaceRef)).toEqual([CELL]);
    expect(listChanges).toHaveBeenCalledWith(PHONE);
    expect(ackChanges).toHaveBeenCalledWith({
      deviceId: PHONE,
      changes: [{ spaceRef: CELL, changedAt: 100 }],
    });
    expect(save).toHaveBeenCalledWith({ updated: outcome.result.updated, vitality: [], revoked: [] });
  });

  it('logs vitality ping and acks external space wakes without calling openSpace', async () => {
    const fakeSpaces = { openSpace: vi.fn() } as unknown as Spaces;
    const sync = createSpaceSync({ bouncerServiceRef: BOUNCER_REF, spaces: fakeSpaces });
    const ackChanges = vi.fn(async () => ({ acked: 1 }));
    const broker = {
      listChanges: vi.fn(async () => ({ items: [{ spaceRef: EXTERNAL, changedAt: 500_000 }] })),
      ackChanges,
    } as unknown as BouncerClient;

    const outcome = await handleBackgroundPush(
      { data: { kind: 'change', spaceRef: EXTERNAL } },
      {
        getSession: async () => ({ did: BOB, agent: makeAgent(BOB), deviceId: PHONE }),
        createBouncer: () => broker,
        pullPendingChanges: sync.pullPendingChanges,
        getPullOptions: () => ({
          save: async () => {},
          externalBindings: new Map([[EXTERNAL, { spaceRef: EXTERNAL, contactId: 'contact-alice' }]]),
          makeTid: () => 'tid-1',
        }),
      },
    );

    expect(outcome.status).toBe('synced');
    if (outcome.status !== 'synced') return;
    expect(fakeSpaces.openSpace).not.toHaveBeenCalled();
    expect(outcome.result.vitality).toEqual([
      {
        spaceRef: EXTERNAL,
        contactId: 'contact-alice',
        event: { tid: 'tid-1', contactId: 'contact-alice', at: 500_000, type: 'interaction', kind: 'space_activity' },
      },
    ]);
    expect(ackChanges).toHaveBeenCalledWith({
      deviceId: PHONE,
      changes: [{ spaceRef: EXTERNAL, changedAt: 500_000 }],
    });
  });

  it('invokes onAlert without calling listChanges for redeemed and pending alerts', async () => {
    const onAlert = vi.fn();
    const getSession = vi.fn(async () => null);
    const outcome = await handleBackgroundPush(
      { data: { kind: 'pending', requesterDid: BOB, bundleId: 'rugby' } },
      {
        getSession,
        createBouncer: () => {
          throw new Error('should not build broker');
        },
        pullPendingChanges: async () => emptyResult(),
        getPullOptions: () => ({ save: async () => {} }),
        onAlert,
      },
    );

    expect(outcome).toEqual({
      status: 'alert',
      payload: { kind: 'pending', requesterDid: BOB, bundleId: 'rugby' },
    });
    expect(onAlert).toHaveBeenCalledWith({ kind: 'pending', requesterDid: BOB, bundleId: 'rugby' });
    expect(getSession).not.toHaveBeenCalled();
  });

  it('skips when signed out, ignores unrecognized payloads, and reports task errors', async () => {
    const baseDeps = {
      getSession: async () => null,
      createBouncer: () => {
        throw new Error('should not build broker');
      },
      pullPendingChanges: async () => emptyResult(),
      getPullOptions: () => ({ save: async () => {} }),
    };

    expect(await handleBackgroundPush({ data: { kind: 'change', spaceRef: CELL } }, baseDeps)).toEqual({
      status: 'skipped',
      reason: 'signed_out',
    });
    expect(await handleBackgroundPush({ data: { irrelevant: true } }, baseDeps)).toEqual({
      status: 'ignored',
      reason: 'unrecognized_payload',
    });
    const taskErr = new Error('task boom');
    expect(await handleBackgroundPush({ error: taskErr }, baseDeps)).toEqual({
      status: 'error',
      error: taskErr,
    });
  });
});
