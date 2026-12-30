import {
  ACCESS_RINGS,
  type AccessRing,
  DidSchema,
  RING_RANK,
  ringListKey,
  type VaultContact,
} from '@kinship/core';
import { z } from 'zod';
import type { Journal } from '../journal/journal';
import type { BouncerClient } from './bouncer-client';

export type RingListMap = Record<AccessRing, string[]>;

const DidArraySchema = z.array(DidSchema);

export const RingSyncStateSchema = z.object({
  did: DidSchema,
  lists: z.object({
    support: DidArraySchema,
    sympathy: DidArraySchema,
    affinity: DidArraySchema,
    clan: DidArraySchema,
  }),
});
export type RingSyncState = z.infer<typeof RingSyncStateSchema>;

export interface RingSyncStore {
  read(): Promise<RingSyncState | null>;
  write(state: RingSyncState): Promise<void>;
  clear(): Promise<void>;
}

export interface RingSyncResult {
  syncedRings: AccessRing[];
  skippedRings: AccessRing[];
}

export function emptyRingLists(): RingListMap {
  return { support: [], sympathy: [], affinity: [], clan: [] };
}

function isAccessRing(ring: string): ring is AccessRing {
  return ring === 'support' || ring === 'sympathy' || ring === 'affinity' || ring === 'clan';
}

function sameList(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/**
 * Projects Kinship's Dunbar ring assignments for ATProto-linked contacts into
 * disjoint, lexicographically sorted DID lists keyed by `AccessRing`.
 *
 * - Contacts in `dormant` or without a linked DID are excluded.
 * - Contacts temporarily missing from the phone's address book remain included
 *   as long as they hold a `VaultContact` account link and a ring relationship.
 * - If multiple merged/separate contacts share a DID, the closest ring wins.
 * - For merged contacts (`canonical`), the newest `updatedAt` record's `account`
 *   wins, matching `buildJournal`.
 */
export function computeRingLists(
  journal: Pick<Journal, 'relationships' | 'matches'>,
  people: readonly VaultContact[],
): RingListMap {
  const newestAccountByCanonical = new Map<string, string>();
  const sortedPeople = [...people].sort((a, b) => b.updatedAt - a.updatedAt);

  for (const person of sortedPeople) {
    const canonicalId = journal.matches.canonical.get(person.id) ?? person.id;
    if (newestAccountByCanonical.has(canonicalId)) continue;
    const did = person.account?.did;
    if (did && DidSchema.safeParse(did).success) {
      newestAccountByCanonical.set(canonicalId, did);
    }
  }

  const closestRingByDid = new Map<string, AccessRing>();
  for (const [canonicalId, did] of newestAccountByCanonical) {
    const ring = journal.relationships.get(canonicalId)?.ring;
    if (!ring || !isAccessRing(ring)) continue;
    const prev = closestRingByDid.get(did);
    if (!prev || RING_RANK[ring] < RING_RANK[prev]) {
      closestRingByDid.set(did, ring);
    }
  }

  const lists = emptyRingLists();
  for (const [did, ring] of closestRingByDid) {
    lists[ring].push(did);
  }
  for (const ring of ACCESS_RINGS) {
    lists[ring].sort();
  }
  return lists;
}

export interface RingSyncManagerDeps {
  store: RingSyncStore;
}

/**
 * Syncs Kinship's `kinship:{support,sympathy,affinity,clan}` lists to Bouncer
 * incrementally, skipping unchanged rings and persisting progress after each
 * ring succeeds so partial network failures retry cleanly.
 */
export function createRingSyncManager(deps: RingSyncManagerDeps) {
  return {
    async sync(
      bouncer: Pick<BouncerClient, 'syncList'>,
      did: string,
      next: RingListMap,
    ): Promise<RingSyncResult> {
      const validDid = DidSchema.parse(did);
      const existing = await deps.store.read();
      const sameOwner = existing !== null && existing.did === validDid;

      const working: RingListMap = sameOwner
        ? {
            support: [...existing.lists.support],
            sympathy: [...existing.lists.sympathy],
            affinity: [...existing.lists.affinity],
            clan: [...existing.lists.clan],
          }
        : emptyRingLists();

      const syncedRings: AccessRing[] = [];
      const skippedRings: AccessRing[] = [];

      for (const ring of ACCESS_RINGS) {
        const normalized = [...new Set(next[ring])].sort();
        if (sameOwner && sameList(existing.lists[ring], normalized)) {
          skippedRings.push(ring);
          continue;
        }
        await bouncer.syncList({
          listKey: ringListKey(ring),
          memberDids: normalized,
        });
        working[ring] = normalized;
        syncedRings.push(ring);
        await deps.store.write(
          RingSyncStateSchema.parse({
            did: validDid,
            lists: working,
          }),
        );
      }

      return { syncedRings, skippedRings };
    },

    clearLocal(): Promise<void> {
      return deps.store.clear();
    },
  };
}

/**
 * Single-flight coalescing runner so bursts of ring mutations (e.g., Welcome
 * flow or backup restore) trigger at most one trailing sync pass.
 */
export function createRingSyncRunner(run: () => Promise<RingSyncResult>) {
  let inFlight: Promise<RingSyncResult> | null = null;
  let pending = false;

  const trigger = (): Promise<RingSyncResult> => {
    if (inFlight) {
      pending = true;
      return inFlight;
    }

    const cycle = (async (): Promise<RingSyncResult> => {
      let last: RingSyncResult;
      do {
        pending = false;
        last = await run();
      } while (pending);
      return last;
    })();

    inFlight = cycle;
    const cleanup = () => {
      if (inFlight === cycle) inFlight = null;
      pending = false;
    };
    void cycle.then(cleanup, cleanup);
    return cycle;
  };

  return { trigger };
}
