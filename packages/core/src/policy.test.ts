import { describe, expect, it } from 'vitest';
import {
  evaluateSpacePolicy,
  PutSpacePolicySchema,
  SyncRingMembersSchema,
} from './policy';

const ALICE = 'did:plc:alice';
const BOB = 'did:plc:bob';
const CAROL = 'did:plc:carol';
const CONV = `at:space/${ALICE}/dev.antiphony.space.conversation/pair1`;
const CIRCLE = `at:space/${ALICE}/app.bardcast.space.circle/close`;
const VAULT = `at:space/${ALICE}/app.kinship.space.vault/self`;

describe('space policy schemas & evaluator', () => {
  it('evaluates pair policies with allowWrite flag', () => {
    const ro = PutSpacePolicySchema.parse({ kind: 'pair', spaceRef: CONV, peerDid: BOB });
    expect(ro.allowWrite).toBe(false);
    expect(evaluateSpacePolicy(ro, BOB)).toEqual({ read: true, write: false });
    expect(evaluateSpacePolicy(ro, CAROL)).toEqual({ read: false, write: false });

    const rw = PutSpacePolicySchema.parse({ kind: 'pair', spaceRef: CONV, peerDid: BOB, allowWrite: true });
    expect(evaluateSpacePolicy(rw, BOB)).toEqual({ read: true, write: true });
    expect(evaluateSpacePolicy(rw, CAROL)).toEqual({ read: false, write: false });
  });

  it('evaluates ring inclusion by closeness rank', () => {
    const symp = PutSpacePolicySchema.parse({ kind: 'ring', spaceRef: CIRCLE, maxRing: 'sympathy', allowWrite: true });
    expect(evaluateSpacePolicy(symp, BOB, 'support')).toEqual({ read: true, write: true });
    expect(evaluateSpacePolicy(symp, BOB, 'sympathy')).toEqual({ read: true, write: true });
    expect(evaluateSpacePolicy(symp, BOB, 'affinity')).toEqual({ read: false, write: false });
    expect(evaluateSpacePolicy(symp, BOB, 'clan')).toEqual({ read: false, write: false });
    expect(evaluateSpacePolicy(symp, BOB, null)).toEqual({ read: false, write: false });
    expect(evaluateSpacePolicy(symp, BOB)).toEqual({ read: false, write: false });

    const sup = PutSpacePolicySchema.parse({ kind: 'ring', spaceRef: CIRCLE, maxRing: 'support' });
    expect(evaluateSpacePolicy(sup, BOB, 'support')).toEqual({ read: true, write: false });
    expect(evaluateSpacePolicy(sup, BOB, 'sympathy')).toEqual({ read: false, write: false });
  });

  it('rejects vault spaces and duplicate member DIDs', () => {
    expect(PutSpacePolicySchema.safeParse({ kind: 'pair', spaceRef: VAULT, peerDid: BOB }).success).toBe(false);
    expect(PutSpacePolicySchema.safeParse({ kind: 'ring', spaceRef: VAULT, maxRing: 'clan' }).success).toBe(false);
    expect(PutSpacePolicySchema.safeParse({ kind: 'ring', spaceRef: CIRCLE, maxRing: 'dormant' }).success).toBe(false);

    expect(
      SyncRingMembersSchema.safeParse({
        members: [
          { did: BOB, ring: 'support' },
          { did: CAROL, ring: 'affinity' },
        ],
      }).success,
    ).toBe(true);

    expect(
      SyncRingMembersSchema.safeParse({
        members: [
          { did: BOB, ring: 'support' },
          { did: BOB, ring: 'sympathy' },
        ],
      }).success,
    ).toBe(false);
  });
});
