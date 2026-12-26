import { describe, expect, it } from 'vitest';
import {
  decodeAllowlistCursor,
  encodeAllowlistCursor,
  ListAllowlistQuerySchema,
  MAX_ALLOWLIST_CURSOR_LENGTH,
  MAX_ALLOWLIST_LIMIT,
  RevokeSpacesSchema,
} from './allowlist';
import { toBase64Url } from './sealed-vcf';

const ALICE = 'did:plc:alice';
const BOB = 'did:plc:bob';
const CELL = `at:space/${ALICE}/app.kinship.space.channel/3kcell`;
const RUGBY = `at:space/${ALICE}/app.kinship.space.context/3krugby`;
const VAULT = `at:space/${ALICE}/app.kinship.space.vault/self`;

describe('allowlist cursor', () => {
  it('round-trips a valid cursor', () => {
    const cursor = { spaceRef: CELL, did: BOB };
    const encoded = encodeAllowlistCursor(cursor);
    expect(decodeAllowlistCursor(encoded)).toEqual(cursor);
  });

  it('rejects empty, oversized, non-base64url, truncated, non-JSON, vault, and invalid DID cursors', () => {
    const enc = (s: string) => toBase64Url(new TextEncoder().encode(s));
    const bad = [
      '',
      'a'.repeat(MAX_ALLOWLIST_CURSOR_LENGTH + 1),
      'not+valid/base64=',
      'a', // invalid base64 length
      enc('not json'),
      enc(JSON.stringify({ spaceRef: VAULT, did: BOB })),
      enc(JSON.stringify({ spaceRef: CELL, did: 'not-a-did' })),
      enc(JSON.stringify({ spaceRef: CELL })),
      toBase64Url(new Uint8Array([0xff, 0xfe])), // invalid UTF-8
    ];
    for (const raw of bad) {
      expect(decodeAllowlistCursor(raw), raw).toBeNull();
    }
  });
});

describe('ListAllowlistQuerySchema', () => {
  it('accepts empty, filtered, limit, and matching cursor queries', () => {
    const cursor = encodeAllowlistCursor({ spaceRef: CELL, did: BOB });
    expect(ListAllowlistQuerySchema.parse({})).toEqual({});
    expect(ListAllowlistQuerySchema.parse({ space: CELL, did: BOB, limit: String(MAX_ALLOWLIST_LIMIT), cursor })).toEqual({
      space: CELL,
      did: BOB,
      limit: MAX_ALLOWLIST_LIMIT,
      cursor: { spaceRef: CELL, did: BOB },
    });
  });

  it.each([
    { label: 'limit 0', input: { limit: '0' } },
    { label: 'negative limit', input: { limit: '-1' } },
    { label: 'limit over max', input: { limit: String(MAX_ALLOWLIST_LIMIT + 1) } },
    { label: 'decimal limit', input: { limit: '1.5' } },
    { label: 'empty limit', input: { limit: '' } },
    { label: 'leading zero limit', input: { limit: '01' } },
    { label: 'vault space', input: { space: VAULT } },
    { label: 'invalid did', input: { did: 'alice' } },
    { label: 'invalid cursor', input: { cursor: '!!!' } },
    { label: 'cursor mismatched with space', input: { space: RUGBY, cursor: encodeAllowlistCursor({ spaceRef: CELL, did: BOB }) } },
    { label: 'cursor mismatched with did', input: { did: ALICE, cursor: encodeAllowlistCursor({ spaceRef: CELL, did: BOB }) } },
  ])('rejects $label', ({ input }) => {
    expect(ListAllowlistQuerySchema.safeParse(input).success).toBe(false);
  });
});

describe('RevokeSpacesSchema', () => {
  it('deduplicates repeated spaceRefs', () => {
    expect(RevokeSpacesSchema.parse({ did: BOB, spaceRefs: [CELL, RUGBY, CELL] })).toEqual({
      did: BOB,
      spaceRefs: [CELL, RUGBY],
    });
  });

  it('rejects empty, vault, and >32 spaceRefs', () => {
    expect(RevokeSpacesSchema.safeParse({ did: BOB, spaceRefs: [] }).success).toBe(false);
    expect(RevokeSpacesSchema.safeParse({ did: BOB, spaceRefs: [VAULT] }).success).toBe(false);
    const tooMany = Array.from({ length: 33 }, (_, i) => `at:space/${ALICE}/app.kinship.space.channel/s${i}`);
    expect(RevokeSpacesSchema.safeParse({ did: BOB, spaceRefs: tooMany }).success).toBe(false);
  });
});
