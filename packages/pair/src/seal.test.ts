import { describe, expect, it } from 'vitest';
import { PAIR_NSID } from './nsid';
import { canonicalJson, foldSeals, sealAnswer, slotKey } from './seal';
import type { PairRecord } from './schema';
import { newTid, TID_PATTERN } from './tid';

const A = 'did:plc:alice';
const B = 'did:plc:bob';
const pairId = 'abcdefghijklmnop';
const members = [A, B] as const;
const space = { authority: A, type: 'app.pair.space', skey: '3kabcdefghij2' };
const target = { author: A, rkey: 'round1' };

const rec = (author: string, collection: string, rkey: string, value: unknown): PairRecord => ({ author, space, collection, rkey, value });

async function answer(author: string, value: string, sealRkey: string, unsealRkey?: string) {
  const { seal, salt } = await sealAnswer({ pairId, author, target, value });
  const out = [rec(author, PAIR_NSID.seal, sealRkey, seal)];
  if (unsealRkey) out.push(rec(author, PAIR_NSID.unseal, unsealRkey, { pairId, seal: sealRkey, value, salt }));
  return { records: out, seal, salt };
}

describe('foldSeals', () => {
  it('reports one-sided seals as waiting, with nothing revealed', async () => {
    const a = await answer(A, 'Lisbon', 's1');
    const slot = (await foldSeals(pairId, members, a.records)).get(slotKey(target));
    expect(slot?.bothSealed).toBe(false);
    expect(slot?.revealed.size).toBe(0);
  });

  it('reveals verified answers once both have sealed and unsealed', async () => {
    const a = await answer(A, 'Lisbon', 's1', 'u1');
    const b = await answer(B, 'Kyoto', 's2', 'u2');
    const slot = (await foldSeals(pairId, members, [...a.records, ...b.records])).get(slotKey(target));
    expect(slot?.bothSealed).toBe(true);
    expect(slot?.revealed.get(A)).toBe('Lisbon');
    expect(slot?.revealed.get(B)).toBe('Kyoto');
  });

  it('rejects an unseal whose answer differs from the seal', async () => {
    const a = await answer(A, 'Lisbon', 's1');
    const forged = rec(A, PAIR_NSID.unseal, 'u1', { pairId, seal: 's1', value: 'Kyoto', salt: a.salt });
    const slot = (await foldSeals(pairId, members, [...a.records, forged])).get(slotKey(target));
    expect(slot?.revealed.size).toBe(0);
    expect(slot?.invalid).toEqual([A]);
  });

  it("stops a partner copying the other's seal to claim the same answer", async () => {
    const a = await answer(A, 'Lisbon', 's1', 'u1');
    const copied = rec(B, PAIR_NSID.seal, 's2', a.seal);
    const claim = rec(B, PAIR_NSID.unseal, 'u2', { pairId, seal: 's2', value: 'Lisbon', salt: a.salt });
    const slot = (await foldSeals(pairId, members, [...a.records, copied, claim])).get(slotKey(target));
    expect(slot?.revealed.has(B)).toBe(false);
    expect(slot?.invalid).toEqual([B]);
  });

  it('keeps the earliest seal, so an answer is locked once sealed', async () => {
    const first = await answer(A, 'Lisbon', 's1');
    const second = await answer(A, 'Kyoto', 's9', 'u9');
    const slot = (await foldSeals(pairId, members, [...second.records, ...first.records])).get(slotKey(target));
    expect(slot?.sealed.get(A)?.rkey).toBe('s1');
    expect(slot?.revealed.size).toBe(0);
  });

  it('ignores outsiders', async () => {
    const m = await answer('did:plc:mallory', 'x', 's1', 'u1');
    expect((await foldSeals(pairId, members, m.records)).size).toBe(0);
  });
});

describe('canonicalJson', () => {
  it('sorts keys at every depth', () => {
    expect(canonicalJson({ b: 1, a: { d: [1, { f: 2, e: 3 }], c: null } })).toBe('{"a":{"c":null,"d":[1,{"e":3,"f":2}]},"b":1}');
  });
});

describe('newTid', () => {
  it('is valid and strictly increasing', () => {
    const a = newTid(1_700_000_000_000, 5);
    const b = newTid(1_700_000_000_000, 5);
    expect(a).toMatch(TID_PATTERN);
    expect(b > a).toBe(true);
  });
});
