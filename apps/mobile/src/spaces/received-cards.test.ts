import { DatabaseSync } from 'node:sqlite';
import { type CardChannelRecord, NSID } from '@kinship/core';
import { describe, expect, it } from 'vitest';
import type { Db } from '../journal/store';
import { ReceivedCards } from './received-cards';
import type { PulledChanges, SharedCard } from './sync-engine';

const ALICE = 'did:plc:alice';
const BOB = 'did:plc:bob';
const CAROL = 'did:plc:carol';
const CELL = `at:space/${ALICE}/app.kinship.space.channel/3kcell`;

function nodeDb(): Db {
  const db = new DatabaseSync(':memory:');
  return {
    exec: async (sql) => db.exec(sql),
    run: async (sql, params) => void db.prepare(sql).run(...params),
    all: async (sql, params = []) => db.prepare(sql).all(...params),
  };
}
const phone = (e164: string): CardChannelRecord => ({ $type: NSID.cardChannel, label: 'Cell', value: { $type: `${NSID.cardChannel}#phone`, e164, kind: 'mobile' } });
const cell = (e164: string, cid = 'c1'): SharedCard => ({ kind: 'channel', spaceRef: CELL, authority: ALICE, cid, record: phone(e164) });
const changes = (over: Partial<PulledChanges>): PulledChanges => ({ updated: [], vitality: [], revoked: [], ...over });

describe('ReceivedCards', () => {
  it('keeps the newest version of a card across a reopen', async () => {
    const db = nodeDb();
    const store = await ReceivedCards.open(db);
    await store.save(BOB, changes({ updated: [cell('+15550000001')] }), 10);
    await store.save(BOB, changes({ updated: [cell('+15550000002', 'c2')] }), 20);
    expect(await (await ReceivedCards.open(db)).list(BOB)).toEqual([
      { kind: 'channel', spaceRef: CELL, cid: 'c2', updatedAt: 20, revokedAt: null, record: phone('+15550000002') },
    ]);
  });

  it('marks a card that is no longer shared, until it is shared again', async () => {
    const store = await ReceivedCards.open(nodeDb());
    await store.save(BOB, changes({ updated: [cell('+15550000001')] }), 10);
    await store.save(BOB, changes({ revoked: [CELL] }), 20);
    await store.save(BOB, changes({ revoked: [CELL] }), 30);
    expect(await store.list(BOB)).toMatchObject([{ revokedAt: 20, record: phone('+15550000001') }]);
    await store.save(BOB, changes({ updated: [cell('+15550000001')] }), 40);
    expect(await store.list(BOB)).toMatchObject([{ revokedAt: null }]);
  });

  it("never mixes two accounts' cards", async () => {
    const store = await ReceivedCards.open(nodeDb());
    await store.save(BOB, changes({ updated: [cell('+15550000001')] }), 10);
    await store.save(CAROL, changes({ updated: [cell('+15550000001')] }), 10);
    await store.clear(BOB);
    expect(await store.list(BOB)).toEqual([]);
    expect(await store.list(CAROL)).toHaveLength(1);
  });

  it('refuses activity it cannot save, so it is not acked', async () => {
    const store = await ReceivedCards.open(nodeDb());
    const event = { tid: '3laaaaaaaaaaa', type: 'interaction', kind: 'space_activity', contactId: 'x', at: 1 } as const;
    await expect(store.save(BOB, changes({ vitality: [{ spaceRef: 'x', contactId: 'x', event }] }), 10)).rejects.toThrow('nowhere to be saved');
  });
});
