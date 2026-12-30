import type { VaultContact } from '@kinship/core';
import { type Relationship, type Ring } from '@kinship/dunbar';
import { describe, expect, it, vi } from 'vitest';
import type { Journal } from '../journal/journal';
import {
  computeRingLists,
  createRingSyncManager,
  createRingSyncRunner,
  type RingSyncResult,
  type RingSyncState,
  type RingSyncStore,
} from './ring-sync';

const OWNER = 'did:plc:owner';
const OTHER_OWNER = 'did:plc:other';
const ALICE = 'did:plc:alice';
const BOB = 'did:plc:bob';
const CAROL = 'did:plc:carol';
const DAVE = 'did:plc:dave';

function makePerson(id: string, overrides: Partial<VaultContact> = {}): VaultContact {
  return {
    id,
    name: id,
    phones: [],
    emails: [],
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  };
}

function makeRel(contactId: string, ring: Ring): Relationship {
  return {
    contactId,
    ring,
    firstSeenAt: 1,
    lastInteractionAt: null,
    snoozedUntil: null,
    evergreen: false,
    customHalfLifeDays: null,
    prunedAt: null,
  };
}

function makeJournal(
  rels: Record<string, Ring>,
  canonical: Record<string, string> = {},
): Pick<Journal, 'relationships' | 'matches'> {
  return {
    relationships: new Map(Object.entries(rels).map(([id, ring]) => [id, makeRel(id, ring)])),
    matches: {
      contactOf: new Map(),
      canonical: new Map(Object.entries(canonical)),
      personOf: new Map(),
      missing: [],
    },
  };
}

function makeMemoryStore(initial: RingSyncState | null = null): RingSyncStore & { current: RingSyncState | null } {
  const store = {
    current: initial,
    read: vi.fn(async () => store.current),
    write: vi.fn(async (state: RingSyncState) => {
      store.current = state;
    }),
    clear: vi.fn(async () => {
      store.current = null;
    }),
  };
  return store;
}

describe('computeRingLists', () => {
  it('includes linked contacts in access rings and excludes dormant and unlinked contacts', () => {
    const people: VaultContact[] = [
      makePerson('00000000-0000-4000-8000-000000000001', { account: { did: BOB, handle: 'bob.test' } }),
      makePerson('00000000-0000-4000-8000-000000000002', { account: { did: ALICE, handle: 'alice.test' } }),
      makePerson('00000000-0000-4000-8000-000000000003', { account: { did: CAROL, handle: 'carol.test' } }),
      makePerson('00000000-0000-4000-8000-000000000004', { account: { did: DAVE, handle: 'dave.test' } }),
      makePerson('00000000-0000-4000-8000-000000000005'), // unlinked
    ];
    const journal = makeJournal({
      '00000000-0000-4000-8000-000000000001': 'support',
      '00000000-0000-4000-8000-000000000002': 'support',
      '00000000-0000-4000-8000-000000000003': 'affinity',
      '00000000-0000-4000-8000-000000000004': 'dormant',
      '00000000-0000-4000-8000-000000000005': 'sympathy',
    });

    expect(computeRingLists(journal, people)).toEqual({
      support: [ALICE, BOB], // sorted lexicographically
      sympathy: [],
      affinity: [CAROL],
      clan: [],
    });
  });

  it('keeps closest ring on duplicate DIDs and uses newest updatedAt for merged contacts', () => {
    const p1 = '00000000-0000-4000-8000-000000000001';
    const p2 = '00000000-0000-4000-8000-000000000002';
    const p3 = '00000000-0000-4000-8000-000000000003';
    const people: VaultContact[] = [
      makePerson(p1, { updatedAt: 10, account: { did: ALICE, handle: 'old.test' } }),
      makePerson(p2, { updatedAt: 20, account: { did: BOB, handle: 'new.test' } }),
      makePerson(p3, { updatedAt: 30, account: { did: BOB, handle: 'dup.test' } }),
    ];
    // p1 and p2 are merged into canonical p1 (p2 is newer so BOB wins for p1).
    // p3 also links to BOB in clan, so sympathy (closer) wins over clan.
    const journal = makeJournal(
      { [p1]: 'sympathy', [p3]: 'clan' },
      { [p1]: p1, [p2]: p1, [p3]: p3 },
    );

    expect(computeRingLists(journal, people)).toEqual({
      support: [],
      sympathy: [BOB],
      affinity: [],
      clan: [],
    });
  });
});

describe('createRingSyncManager', () => {
  it('syncs all 4 kinship:* lists on first run and skips unchanged lists afterward', async () => {
    const store = makeMemoryStore();
    const syncList = vi.fn(async ({ listKey, memberDids }: { listKey: string; memberDids: string[] }) => ({
      ownerDid: OWNER,
      listKey,
      count: memberDids.length,
    }));
    const manager = createRingSyncManager({ store });

    const lists = { support: [ALICE], sympathy: [BOB], affinity: [], clan: [CAROL] };
    const first = await manager.sync({ syncList }, OWNER, lists);
    expect(first).toEqual({
      syncedRings: ['support', 'sympathy', 'affinity', 'clan'],
      skippedRings: [],
    });
    expect(syncList.mock.calls.map((c) => c[0])).toEqual([
      { listKey: 'kinship:support', memberDids: [ALICE] },
      { listKey: 'kinship:sympathy', memberDids: [BOB] },
      { listKey: 'kinship:affinity', memberDids: [] },
      { listKey: 'kinship:clan', memberDids: [CAROL] },
    ]);

    syncList.mockClear();
    const second = await manager.sync({ syncList }, OWNER, lists);
    expect(second).toEqual({
      syncedRings: [],
      skippedRings: ['support', 'sympathy', 'affinity', 'clan'],
    });
    expect(syncList).not.toHaveBeenCalled();

    // Moving BOB from sympathy to affinity syncs only those two lists.
    const third = await manager.sync(
      { syncList },
      OWNER,
      { support: [ALICE], sympathy: [], affinity: [BOB], clan: [CAROL] },
    );
    expect(third).toEqual({
      syncedRings: ['sympathy', 'affinity'],
      skippedRings: ['support', 'clan'],
    });
    expect(syncList.mock.calls.map((c) => c[0])).toEqual([
      { listKey: 'kinship:sympathy', memberDids: [] },
      { listKey: 'kinship:affinity', memberDids: [BOB] },
    ]);
  });

  it('re-syncs all rings on account switch and preserves progress on partial failure', async () => {
    const store = makeMemoryStore({
      did: OWNER,
      lists: { support: [ALICE], sympathy: [], affinity: [], clan: [] },
    });
    const syncList = vi
      .fn(async ({ listKey, memberDids }: { listKey: string; memberDids: string[] }) => ({
        ownerDid: OTHER_OWNER,
        listKey,
        count: memberDids.length,
      }))
      .mockResolvedValueOnce({ ownerDid: OTHER_OWNER, listKey: 'kinship:support', count: 1 })
      .mockRejectedValueOnce(new Error('offline'));

    const manager = createRingSyncManager({ store });
    const next = { support: [BOB], sympathy: [CAROL], affinity: [], clan: [] };

    await expect(manager.sync({ syncList }, OTHER_OWNER, next)).rejects.toThrow('offline');
    // Support succeeded before sympathy failed, so it is already persisted under OTHER_OWNER.
    expect(store.current).toEqual({
      did: OTHER_OWNER,
      lists: { support: [BOB], sympathy: [], affinity: [], clan: [] },
    });

    syncList.mockClear();
    const retry = await manager.sync({ syncList }, OTHER_OWNER, next);
    expect(retry).toEqual({
      syncedRings: ['sympathy'],
      skippedRings: ['support', 'affinity', 'clan'],
    });
    expect(syncList).toHaveBeenCalledTimes(1);
    expect(syncList).toHaveBeenCalledWith({ listKey: 'kinship:sympathy', memberDids: [CAROL] });
  });
});

describe('createRingSyncRunner', () => {
  it('coalesces overlapping triggers into one trailing sync and recovers after failure', async () => {
    let active = 0;
    let maxActive = 0;
    let calls = 0;
    let releaseFirst: (() => void) | undefined;
    const empty: RingSyncResult = { syncedRings: [], skippedRings: [] };

    const runner = createRingSyncRunner(async () => {
      calls += 1;
      active += 1;
      maxActive = Math.max(maxActive, active);
      if (calls === 1) {
        await new Promise<void>((resolve) => {
          releaseFirst = resolve;
        });
      }
      active -= 1;
      return empty;
    });

    const p1 = runner.trigger();
    const p2 = runner.trigger();
    const p3 = runner.trigger();
    expect(calls).toBe(1);
    releaseFirst?.();
    await Promise.all([p1, p2, p3]);
    expect(maxActive).toBe(1);
    expect(calls).toBe(2);

    const failing = createRingSyncRunner(
      vi.fn<() => Promise<RingSyncResult>>().mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce(empty),
    );
    await expect(failing.trigger()).rejects.toThrow('boom');
    expect(await failing.trigger()).toEqual(empty);
  });
});
