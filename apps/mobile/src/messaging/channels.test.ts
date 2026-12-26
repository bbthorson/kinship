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
