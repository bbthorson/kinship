import { describe, expect, it } from 'vitest';
import { derivePairState, livePairId } from './pairing';
import { newPairId, PairLinkSchema, type PairLink } from './schema';

const A = 'did:plc:alice';
const B = 'did:plc:bob';
const C = 'did:plc:carol';
const pairId = 'abcdefghijklmnop';
const at = '2026-11-27T12:00:00.000Z';
const link = (partnerDid: string, id = pairId): PairLink => ({ pairId: id, partnerDid, createdAt: at });

describe('derivePairState', () => {
  it('is unpaired with no links', () => {
    expect(derivePairState({ self: A, mine: null, partner: { status: 'absent' } })).toEqual({ state: 'unpaired' });
  });

  it('is invited when only the partner has linked to me', () => {
    expect(derivePairState({ self: B, mine: null, partner: { status: 'found', author: A, link: link(B) } })).toEqual({
      state: 'invited', pairId, partnerDid: A,
    });
  });

  it('ignores an inbound link that names someone else', () => {
    expect(derivePairState({ self: B, mine: null, partner: { status: 'found', author: A, link: link(C) } }).state).toBe('unpaired');
  });

  it('is pending until the partner mirrors the link', () => {
    expect(derivePairState({ self: A, mine: link(B), partner: { status: 'absent' } }).state).toBe('pending');
  });

  it('is paired when both links match', () => {
    const s = derivePairState({ self: A, mine: link(B), partner: { status: 'found', author: B, link: link(A) } });
    expect(s).toEqual({ state: 'paired', pairId, partnerDid: B });
    expect(livePairId(s)).toBe(pairId);
  });

  it('refuses links that disagree', () => {
    const found = (author: string, l: PairLink) => ({ status: 'found' as const, author, link: l });
    expect(derivePairState({ self: A, mine: link(B), partner: found(C, link(A)) }).state).toBe('mismatch');
    expect(derivePairState({ self: A, mine: link(B), partner: found(B, link(C)) }).state).toBe('mismatch');
    expect(derivePairState({ self: A, mine: link(B), partner: found(B, link(A, 'zzzzzzzzzzzzzzzz')) }).state).toBe('mismatch');
    expect(derivePairState({ self: A, mine: link(A), partner: { status: 'absent' } }).state).toBe('mismatch');
  });

  it('goes stale, not dissolved, when a confirmed partner is unreachable', () => {
    const s = derivePairState({ self: A, mine: link(B), partner: { status: 'unreachable' }, lastConfirmedPairId: pairId });
    expect(s.state).toBe('stale');
    expect(livePairId(s)).toBe(pairId);
  });

  it('dissolves when a confirmed partner deletes their link or revokes access', () => {
    for (const status of ['absent', 'forbidden'] as const) {
      const s = derivePairState({ self: A, mine: link(B), partner: { status }, lastConfirmedPairId: pairId });
      expect(s.state).toBe('dissolved');
      expect(livePairId(s)).toBeNull();
    }
  });

  it('dissolves when a confirmed partner re-pairs with a new pairId', () => {
    const s = derivePairState({
      self: A, mine: link(B), partner: { status: 'found', author: B, link: link(A, 'qqqqqqqqqqqqqqqq') }, lastConfirmedPairId: pairId,
    });
    expect(s.state).toBe('dissolved');
  });
});

describe('newPairId', () => {
  it('mints ids the link schema accepts', () => {
    const id = newPairId();
    expect(id).toHaveLength(20);
    expect(PairLinkSchema.safeParse({ pairId: id, partnerDid: B, createdAt: at }).success).toBe(true);
    expect(newPairId()).not.toBe(id);
  });
});
