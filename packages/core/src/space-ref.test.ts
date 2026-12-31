import { describe, expect, it } from 'vitest';
import {
  isShareableSpaceRef,
  parseSpaceRef,
  ShareableSpaceRefSchema,
  WatchableSpaceRefSchema,
} from './space-ref';

const CELL = 'at:space/did:plc:alice/app.kinship.space.channel/3kcell';

describe('parseSpaceRef', () => {
  it('reads each part', () => {
    expect(parseSpaceRef(CELL)).toEqual({ authority: 'did:plc:alice', type: 'app.kinship.space.channel', skey: '3kcell' });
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
    expect(ok('dev.antiphony.space.conversation')).toBe(false);
    expect(ok('audio.voxpop.space.dm')).toBe(false);
    expect(ok('com.example.forum')).toBe(false);
  });
});

describe('WatchableSpaceRefSchema', () => {
  it('accepts spaces from any app but never the vault', () => {
    const channel = 'at:space/did:plc:alice/app.kinship.space.channel/self';
    const context = 'at:space/did:plc:alice/app.kinship.space.context/self';
    const vault = 'at:space/did:plc:alice/app.kinship.space.vault/self';
    const antiphony = 'at:space/did:plc:alice/dev.antiphony.space.conversation/pair1';
    const voxpop = 'at:space/did:plc:alice/audio.voxpop.space.dm/pair1';

    for (const ref of [channel, context, antiphony, voxpop]) {
      expect(WatchableSpaceRefSchema.safeParse(ref).success, ref).toBe(true);
    }
    expect(WatchableSpaceRefSchema.safeParse(vault).success).toBe(false);

    expect(isShareableSpaceRef(channel)).toBe(true);
    expect(isShareableSpaceRef(antiphony)).toBe(false);
  });
});
