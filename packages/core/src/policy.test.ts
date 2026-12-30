import { describe, expect, it } from 'vitest';
import {
  evaluateSpacePolicy,
  listKeysForMaxRing,
  PutSpacePolicySchema,
  ringListKey,
  SyncListSchema,
  toBouncerSpacePolicy,
} from './policy';

const ALICE = 'did:plc:alice';
const BOB = 'did:plc:bob';
const CAROL = 'did:plc:carol';
const CONV = `at:space/${ALICE}/dev.antiphony.space.conversation/pair1`;
const CIRCLE = `at:space/${ALICE}/app.bardcast.space.circle/close`;
const VAULT = `at:space/${ALICE}/app.kinship.space.vault/self`;

describe('space policy mapping & Bouncer evaluator', () => {
  it('maps Kinship access rings to single-colon Bouncer list keys', () => {
    expect(ringListKey('support')).toBe('kinship:support');
    expect(ringListKey('sympathy')).toBe('kinship:sympathy');
    expect(ringListKey('affinity')).toBe('kinship:affinity');
    expect(ringListKey('clan')).toBe('kinship:clan');

    expect(listKeysForMaxRing('support')).toEqual(['kinship:support']);
    expect(listKeysForMaxRing('sympathy')).toEqual(['kinship:support', 'kinship:sympathy']);
    expect(listKeysForMaxRing('affinity')).toEqual(['kinship:support', 'kinship:sympathy', 'kinship:affinity']);
    expect(listKeysForMaxRing('clan')).toEqual([
      'kinship:support',
      'kinship:sympathy',
      'kinship:affinity',
      'kinship:clan',
    ]);
  });

  it('evaluates pair policies with allowWrite flag', () => {
    const ro = toBouncerSpacePolicy({ kind: 'pair', spaceRef: CONV, peerDid: BOB });
    expect(ro).toEqual({ kind: 'pair', spaceRef: CONV, peerDid: BOB, allowWrite: false });
    expect(evaluateSpacePolicy(ro, BOB)).toEqual({ read: true, write: false });
    expect(evaluateSpacePolicy(ro, CAROL)).toEqual({ read: false, write: false });

    const rw = toBouncerSpacePolicy({ kind: 'pair', spaceRef: CONV, peerDid: BOB, allowWrite: true });
    expect(evaluateSpacePolicy(rw, BOB)).toEqual({ read: true, write: true });
    expect(evaluateSpacePolicy(rw, CAROL)).toEqual({ read: false, write: false });
  });

  it('converts maxRing policies to Bouncer list policies and evaluates memberListKeys', () => {
    const symp = toBouncerSpacePolicy({ kind: 'ring', spaceRef: CIRCLE, maxRing: 'sympathy', allowWrite: true });
    expect(symp).toEqual({
      kind: 'list',
      spaceRef: CIRCLE,
      listKeys: ['kinship:support', 'kinship:sympathy'],
      allowWrite: true,
    });
    expect(evaluateSpacePolicy(symp, BOB, new Set(['kinship:support']))).toEqual({ read: true, write: true });
    expect(evaluateSpacePolicy(symp, BOB, new Set(['kinship:sympathy']))).toEqual({ read: true, write: true });
    expect(evaluateSpacePolicy(symp, BOB, new Set(['kinship:affinity']))).toEqual({ read: false, write: false });
    expect(evaluateSpacePolicy(symp, BOB, new Set(['kinship:clan']))).toEqual({ read: false, write: false });
    expect(evaluateSpacePolicy(symp, BOB, new Set())).toEqual({ read: false, write: false });
    expect(evaluateSpacePolicy(symp, BOB)).toEqual({ read: false, write: false });

    const sup = toBouncerSpacePolicy({ kind: 'ring', spaceRef: CIRCLE, maxRing: 'support' });
    expect(evaluateSpacePolicy(sup, BOB, new Set(['kinship:support']))).toEqual({ read: true, write: false });
    expect(evaluateSpacePolicy(sup, BOB, new Set(['kinship:sympathy']))).toEqual({ read: false, write: false });
  });

  it('rejects vault spaces and enforces Bouncer list key format', () => {
    expect(() => toBouncerSpacePolicy({ kind: 'pair', spaceRef: VAULT, peerDid: BOB })).toThrow();
    expect(() => toBouncerSpacePolicy({ kind: 'ring', spaceRef: VAULT, maxRing: 'clan' })).toThrow();
    expect(PutSpacePolicySchema.safeParse({ kind: 'ring', spaceRef: CIRCLE, maxRing: 'sympathy' }).success).toBe(false);

    expect(
      SyncListSchema.parse({
        listKey: ringListKey('support'),
        memberDids: [BOB, CAROL, BOB],
      }),
    ).toEqual({
      listKey: 'kinship:support',
      memberDids: [BOB, CAROL],
    });
    expect(SyncListSchema.safeParse({ listKey: 'kinship:ring:1', memberDids: [BOB] }).success).toBe(false);
  });
});
