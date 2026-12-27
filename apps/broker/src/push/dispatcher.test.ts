import { describe, expect, it } from 'vitest';
import { MemoryStore } from '../store';
import { createPushDispatcher } from './dispatcher';
import type { PushMessage, PushProvider } from './provider';

const ALICE = 'did:plc:alice';
const BOB = 'did:plc:bob';
const CELL = `at:space/${ALICE}/app.kinship.space.channel/3kcell`;
const PHONE = '6f1c3a52-6b1e-4a53-9a0e-0d5c5a2f7b11';
const TABLET = '0b8f5f0e-52f4-4f0e-8f0c-3b1f0f6f2c22';

describe('createPushDispatcher', () => {
  it('sends background change pushes to the targeted device only and prunes invalid tokens', async () => {
    const store = new MemoryStore();
    await store.putDevice({ did: BOB, deviceId: PHONE, platform: 'android', pushToken: 'tok-phone', updatedAt: 100 });
    await store.putDevice({ did: BOB, deviceId: TABLET, platform: 'ios', pushToken: 'tok-tablet', updatedAt: 100 });

    const sent: PushMessage[] = [];
    const provider: PushProvider = {
      async send(messages) {
        sent.push(...messages);
        return { invalidTokens: ['tok-phone'] };
      },
    };
    const dispatcher = createPushDispatcher(store, provider);

    await dispatcher.pushChange({ recipientDid: BOB, deviceId: PHONE, spaceRef: CELL });
    expect(sent).toEqual([
      {
        to: { deviceId: PHONE, platform: 'android', pushToken: 'tok-phone' },
        delivery: 'background',
        data: { kind: 'change', spaceRef: CELL },
        collapseKey: CELL,
      },
    ]);
    expect(await store.getDevice(BOB, PHONE)).toBeNull();
    expect(await store.getDevice(BOB, TABLET)).not.toBeNull();

    // Unregistered device is a silent no-op.
    sent.length = 0;
    await dispatcher.pushChange({ recipientDid: BOB, deviceId: PHONE, spaceRef: CELL });
    expect(sent).toEqual([]);
  });

  it('sends generic zero-PII alert pushes to all issuer devices and prunes invalid tokens', async () => {
    const store = new MemoryStore();
    await store.putDevice({ did: ALICE, deviceId: PHONE, platform: 'android', pushToken: 'tok-a1', updatedAt: 100 });
    await store.putDevice({ did: ALICE, deviceId: TABLET, platform: 'ios', pushToken: 'tok-a2', updatedAt: 100 });

    const sent: PushMessage[] = [];
    const provider: PushProvider = {
      async send(messages) {
        sent.push(...messages);
        return { invalidTokens: ['tok-a2'] };
      },
    };
    const dispatcher = createPushDispatcher(store, provider);

    await dispatcher.notify(ALICE, { kind: 'redeemed', requesterDid: BOB, bundleId: 'rugby' });
    expect(sent).toHaveLength(2);
    expect(sent.every((m) => m.delivery === 'alert')).toBe(true);
    expect(sent[0]?.notification).toEqual({
      title: 'Invite accepted',
      body: 'Someone opened your Kinship invite.',
    });
    expect(await store.listDevices(ALICE)).toHaveLength(1);
    expect((await store.getDevice(ALICE, PHONE))?.pushToken).toBe('tok-a1');

    sent.length = 0;
    await dispatcher.notify(ALICE, { kind: 'pending', requesterDid: BOB, bundleId: 'work' });
    expect(sent[0]?.notification).toEqual({
      title: 'Access request',
      body: 'Someone asked to connect on Kinship.',
    });
  });
});
