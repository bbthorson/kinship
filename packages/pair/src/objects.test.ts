import { describe, expect, it } from 'vitest';
import { PAIR_NSID } from './nsid';
import { foldSharedObjects, objectKey } from './objects';
import { PairPatchSchema, type PairRecord } from './schema';

const A = 'did:plc:alice';
const B = 'did:plc:bob';
const pairId = 'abcdefghijklmnop';
const members = [A, B] as const;
const space = { authority: A, type: 'app.pair.space', skey: '3kabcdefghij2' };
const at = '2026-11-27T12:00:00.000Z';

const root = (author: string, rkey: string, fields: Record<string, string | number> = {}, id = pairId): PairRecord => ({
  author, space, collection: PAIR_NSID.object, rkey,
  value: { pairId: id, kind: 'app.ledger.goal', fields, createdAt: at },
});
const patch = (author: string, rkey: string, value: Record<string, unknown>): PairRecord => ({
  author, space, collection: PAIR_NSID.patch, rkey,
  value: { pairId, target: { author: A, rkey: 'r1' }, ...value },
});
const key = objectKey({ author: A, rkey: 'r1' });

describe('foldSharedObjects', () => {
  it('lets either partner edit an object the other created', () => {
    const { objects } = foldSharedObjects(pairId, members, [
      root(A, 'r1', { title: 'Tokyo', target: 180000 }),
      patch(B, 'p1', { seq: 1, set: { target: 200000 } }),
    ]);
    const o = objects.get(key);
    expect(o?.fields).toEqual({ title: 'Tokyo', target: 200000 });
    expect(o?.lastEditor).toBe(B);
    expect(o?.seq).toBe(1);
  });

  it('orders by Lamport seq, not clock, so a causal edit wins despite an older TID', () => {
    const { objects } = foldSharedObjects(pairId, members, [
      root(A, 'r1'),
      patch(A, 'zzz', { seq: 1, set: { title: 'first' } }), // A's clock runs fast
      patch(B, 'aaa', { seq: 2, set: { title: 'saw it, changed it' } }),
    ]);
    expect(objects.get(key)?.fields.title).toBe('saw it, changed it');
  });

  it('gives concurrent edits the same winner in any arrival order', () => {
    const recs = [root(A, 'r1'), patch(A, 't1', { seq: 1, set: { title: 'A' } }), patch(B, 't2', { seq: 1, set: { title: 'B' } })];
    const fwd = foldSharedObjects(pairId, members, recs).objects.get(key);
    const rev = foldSharedObjects(pairId, members, [...recs].reverse()).objects.get(key);
    expect(fwd).toEqual(rev);
    expect(fwd?.fields.title).toBe('B');
  });

  it('unsets fields and archives and un-archives', () => {
    const { objects } = foldSharedObjects(pairId, members, [
      root(A, 'r1', { title: 'x', notes: 'y' }),
      patch(B, 'p1', { seq: 1, unset: ['notes'], archived: true }),
      patch(A, 'p2', { seq: 2, archived: false }),
    ]);
    expect(objects.get(key)?.fields).toEqual({ title: 'x' });
    expect(objects.get(key)?.archived).toBe(false);
  });

  it('keeps patches that arrive before their root as orphans', () => {
    const { objects, orphans } = foldSharedObjects(pairId, members, [patch(B, 'p1', { seq: 1, set: { title: 'early' } })]);
    expect(objects.size).toBe(0);
    expect(orphans.get(key)).toBe(1);
  });

  it("ignores outsiders, other pairs' objects and invalid records", () => {
    const { objects, ignored } = foldSharedObjects(pairId, members, [
      root(A, 'r1', { title: 'ours' }),
      root(A, 'r2', {}, 'qqqqqqqqqqqqqqqq'),
      patch('did:plc:mallory', 'p1', { seq: 9, set: { title: 'pwned' } }),
      patch(B, 'p2', { seq: 0, set: { title: 'bad seq' } }),
    ]);
    expect(objects.get(key)?.fields.title).toBe('ours');
    expect(objects.size).toBe(1);
    expect(ignored).toBe(3);
  });
});

describe('PairPatchSchema', () => {
  const base = { pairId, target: { author: A, rkey: 'r1' }, seq: 1 };
  it('refuses empty patches and fields both set and unset', () => {
    expect(PairPatchSchema.safeParse(base).success).toBe(false);
    expect(PairPatchSchema.safeParse({ ...base, set: { a: 1 }, unset: ['a'] }).success).toBe(false);
    expect(PairPatchSchema.safeParse({ ...base, set: { a: 1 } }).success).toBe(true);
  });
});
