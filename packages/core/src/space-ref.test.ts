import { describe, expect, it } from 'vitest';
import { formatSpaceRef, parseSpaceRef, ShareableSpaceRefSchema } from './space-ref';

const CELL = 'at:space/did:plc:alice/app.kinship.space.channel/3kcell';

describe('parseSpaceRef', () => {
  it('round-trips', () => {
    const ref = parseSpaceRef(CELL);
    expect(ref).toEqual({ authority: 'did:plc:alice', type: 'app.kinship.space.channel', skey: '3kcell' });
    expect(ref && formatSpaceRef(ref)).toBe(CELL);
  });

  it.each([
    'cell',
    'at://did:plc:alice/space/app.kinship.space.channel/3kcell', // the pre-beta form
    'at:space/did:plc:alice/app.kinship.space.channel',
    `${CELL}/did:plc:alice/app.kinship.card.channel/self`, // a record, not a space
    `${CELL}/`,
    'at:space/alice.test/app.kinship.space.channel/3kcell',
    'at:space/did:plc:alice/app.kinship.space.channel/..',
  ])('refuses %s', (v) => expect(parseSpaceRef(v)).toBeNull());
});

describe('ShareableSpaceRefSchema', () => {
  it('accepts channels and contexts, never the vault or another app', () => {
    const ok = (type: string) => ShareableSpaceRefSchema.safeParse(`at:space/did:plc:alice/${type}/self`).success;
    expect(ok('app.kinship.space.channel')).toBe(true);
    expect(ok('app.kinship.space.context')).toBe(true);
    expect(ok('app.kinship.space.vault')).toBe(false);
    expect(ok('com.example.forum')).toBe(false);
  });
});
