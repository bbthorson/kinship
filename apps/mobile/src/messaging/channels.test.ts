import { describe, expect, it } from 'vitest';
import schemes from '../../message-app-schemes.json';
import { ProfileSchema } from '../accounts/api';
import { CHANNELS, international, type Recipient } from './channels';

const link = (id: string, to: Recipient) => CHANNELS.find((c) => c.id === id)?.link(to);

describe('phone number channels', () => {
  it.each([
    ['(414) 555-0142', 'en-US', '+14145550142'],
    ['+44 (0)20 7946 0958', 'en-US', '+442079460958'],
    ['020 7946 0958', 'en-GB', '+442079460958'],
    ['414-555-0142', 'en', undefined],
    ['55555', 'en-US', undefined],
    [undefined, 'en-US', undefined],
  ])('%s in %s', (number, locale, e164) => expect(international(number, locale)?.e164).toBe(e164));

  it('links to the conversation with that number', () => {
    const number = '(414) 555-0142';
    const to = { number, international: international(number, 'en-US') };
    expect(['sms', 'signal', 'whatsapp', 'telegram'].map((id) => link(id, to))).toEqual([
      'sms:4145550142',
      'sgnl://signal.me/#p/+14145550142',
      'whatsapp://send?phone=14145550142',
      'tg://resolve?phone=14145550142',
    ]);
  });

  it('still texts a short code, which no other app can', () => expect(CHANNELS.filter((c) => c.link({ number: '55555' })).map((c) => c.id)).toEqual(['sms']));

  it('has asked Android about every app it checks for', () => {
    expect(CHANNELS.flatMap((c) => c.installedIf?.split(':')[0] ?? []).filter((s) => !schemes.includes(s))).toEqual([]);
  });
});

describe('germ', () => {
  const profile = (showButtonTo: string, messageMeUrl = 'https://landing.ger.mx/newUser') => ProfileSchema.parse({ did: 'did:plc:nora', handle: 'nora.example', associated: { germ: { showButtonTo, messageMeUrl } } });

  it('builds the link the way the Bluesky app does', () => {
    expect(link('germ', { profile: profile('everyone', 'https://landing.ger.mx/newUser/#'), me: 'did:plc:me' })).toBe('https://landing.ger.mx/newUser/android#did:plc:nora+did:plc:me');
    expect(link('germ', { profile: profile('everyone') })).toBe('https://landing.ger.mx/newUser/android#did:plc:nora');
  });

  it('respects who they let message them', () => {
    expect(link('germ', { profile: profile('usersIFollow') })).toBeUndefined();
    expect(link('germ', { profile: profile('usersIFollow'), followsMe: true })).toBeDefined();
    expect(link('germ', { profile: profile('none'), followsMe: true })).toBeUndefined();
    expect(link('germ', { profile: ProfileSchema.parse({ did: 'did:plc:nora', handle: 'nora.example' }) })).toBeUndefined();
  });

  it.each(['https://evil.example/x', 'http://landing.ger.mx/x', 'https://landing.ger.mx.evil.example/', 'https://landing.ger.mx@evil.example/', 'intent://x'])('never follows %s', (url) => {
    expect(link('germ', { profile: profile('everyone', url) })).toBeUndefined();
  });
});

describe('voxpop', () => {
  const account = { did: 'did:plc:nora', handle: 'nora.example' };

  it('builds a private prompt link directly from the linked DID without a profile lookup', () => {
    const url = link('voxpop', { account });
    expect(url).toBe('https://inbox.voxpop.audio/prompts/new/private?to=did%3Aplc%3Anora');
    expect(url && new URL(url).searchParams.get('to')).toBe('did:plc:nora');
  });

  it('round-trips a port-qualified did:web intact', () => {
    const did = 'did:web:example.com%3A8443';
    const url = link('voxpop', { account: { did, handle: 'example.com' } });
    expect(url && new URL(url).searchParams.get('to')).toBe(did);
  });

  it('is unavailable without a linked DID', () => {
    expect(link('voxpop', {})).toBeUndefined();
    const number = '(414) 555-0142';
    expect(link('voxpop', { number, international: international(number, 'en-US') })).toBeUndefined();
    expect(link('voxpop', { account: { did: '', handle: 'nora.example' } })).toBeUndefined();
  });

  it('exposes the expected metadata and handle address', () => {
    const channel = CHANNELS.find((c) => c.id === 'voxpop');
    expect(channel?.label).toBe('Vox Pop');
    expect(channel?.usesAccount).toBe(true);
    expect(channel?.installedIf).toBeUndefined();
    expect(channel?.address({ account })).toBe('@nora.example');
    expect(channel?.address({})).toBeUndefined();
  });
});
