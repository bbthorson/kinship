import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_EXPO_PUSH_ENDPOINT, ExpoPushProvider } from './expo';
import type { PushMessage } from './provider';

const ALICE = 'did:plc:alice';
const BOB = 'did:plc:bob';
const CELL = `at:space/${ALICE}/app.kinship.space.channel/3kcell`;
const D1 = '6f1c3a52-6b1e-4a53-9a0e-0d5c5a2f7b11';

const bgMessage = (pushToken: string): PushMessage => ({
  to: { deviceId: D1, platform: 'android', pushToken },
  delivery: 'background',
  data: { kind: 'change', spaceRef: CELL },
  collapseKey: CELL,
});

const alertMessage = (pushToken: string): PushMessage => ({
  to: { deviceId: D1, platform: 'ios', pushToken },
  delivery: 'alert',
  notification: { title: 'Invite accepted', body: 'Someone opened your Kinship invite.' },
  data: { kind: 'redeemed', requesterDid: BOB, bundleId: 'rugby' },
});

describe('ExpoPushProvider', () => {
  it('returns empty invalidTokens without calling fetch for empty batches', async () => {
    const fetchFn = vi.fn<typeof globalThis.fetch>();
    const provider = new ExpoPushProvider({ fetch: fetchFn });
    expect(await provider.send([])).toEqual({ invalidTokens: [] });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('maps background and alert payloads, sends optional bearer token, and collects DeviceNotRegistered tokens', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetchFn = vi.fn<typeof globalThis.fetch>(async () =>
      new Response(
        JSON.stringify({
          data: [
            { status: 'ok', id: 'ticket-1' },
            { status: 'error', message: 'gone', details: { error: 'DeviceNotRegistered' } },
            { status: 'error', message: 'rate limited', details: { error: 'MessageRateExceeded' } },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );
    const provider = new ExpoPushProvider({ accessToken: 'expo-secret', fetch: fetchFn });
    const result = await provider.send([bgMessage('tok-ok'), alertMessage('tok-stale'), bgMessage('tok-rate')]);
    expect(result).toEqual({ invalidTokens: ['tok-stale'] });
    expect(warn).toHaveBeenCalledOnce();

    const [url, init] = fetchFn.mock.calls[0]!;
    expect(url).toBe(DEFAULT_EXPO_PUSH_ENDPOINT);
    expect(init?.method).toBe('POST');
    expect(init?.headers).toEqual({
      accept: 'application/json',
      'content-type': 'application/json',
      authorization: 'Bearer expo-secret',
    });
    const sent = JSON.parse(String(init?.body)) as unknown[];
    expect(sent[0]).toEqual({
      to: 'tok-ok',
      data: { kind: 'change', spaceRef: CELL },
      priority: 'normal',
      _contentAvailable: true,
    });
    expect(sent[1]).toEqual({
      to: 'tok-stale',
      title: 'Invite accepted',
      body: 'Someone opened your Kinship invite.',
      data: { kind: 'redeemed', requesterDid: BOB, bundleId: 'rugby' },
      priority: 'high',
    });
    warn.mockRestore();
  });

  it('chunks requests into batches of 100', async () => {
    const batchSizes: number[] = [];
    const fetchFn = vi.fn<typeof globalThis.fetch>(async (_url, init) => {
      const items = JSON.parse(String(init?.body)) as unknown[];
      batchSizes.push(items.length);
      return new Response(
        JSON.stringify({ data: items.map(() => ({ status: 'ok', id: 'id' })) }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    });
    const provider = new ExpoPushProvider({ fetch: fetchFn });
    const messages = Array.from({ length: 205 }, (_, i) => bgMessage(`tok-${i}`));
    await provider.send(messages);
    expect(batchSizes).toEqual([100, 100, 5]);
  });

  it('throws on non-2xx HTTP status or malformed response body', async () => {
    const provider500 = new ExpoPushProvider({
      fetch: async () => new Response('boom', { status: 503 }),
    });
    await expect(provider500.send([bgMessage('tok')])).rejects.toThrow('HTTP 503');

    const providerBadJson = new ExpoPushProvider({
      fetch: async () => new Response(JSON.stringify({ nope: true }), { status: 200 }),
    });
    await expect(providerBadJson.send([bgMessage('tok')])).rejects.toThrow('invalid');
  });
});
