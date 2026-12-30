import { describe, expect, it } from 'vitest';
import { PushDeviceSchema, PushPayloadSchema, RegisterDeviceSchema, UnregisterDeviceSchema } from './push';

const ALICE = 'did:plc:alice';
const BOB = 'did:plc:bob';
const CELL = `at:space/${ALICE}/app.kinship.space.channel/3kcell`;
const VAULT = `at:space/${ALICE}/app.kinship.space.vault/self`;
const DEVICE = '6f1c3a52-6b1e-4a53-9a0e-0d5c5a2f7b11';

describe('push schemas', () => {
  it('accepts valid android and ios device registrations', () => {
    expect(
      RegisterDeviceSchema.parse({
        deviceId: DEVICE,
        platform: 'android',
        pushToken: 'ExponentPushToken[abc123]',
      }),
    ).toEqual({
      deviceId: DEVICE,
      platform: 'android',
      pushToken: 'ExponentPushToken[abc123]',
    });
    expect(
      RegisterDeviceSchema.parse({
        deviceId: DEVICE,
        platform: 'ios',
        pushToken: 'raw-apns-token-hex',
      }).platform,
    ).toBe('ios');
    expect(UnregisterDeviceSchema.parse({ deviceId: DEVICE })).toEqual({ deviceId: DEVICE });
  });

  it('rejects invalid platforms, empty tokens, oversized tokens, and non-uuid deviceIds', () => {
    expect(RegisterDeviceSchema.safeParse({ deviceId: DEVICE, platform: 'web', pushToken: 'tok' }).success).toBe(false);
    expect(RegisterDeviceSchema.safeParse({ deviceId: DEVICE, platform: 'android', pushToken: '' }).success).toBe(false);
    expect(RegisterDeviceSchema.safeParse({ deviceId: DEVICE, platform: 'android', pushToken: 'x'.repeat(513) }).success).toBe(false);
    expect(RegisterDeviceSchema.safeParse({ deviceId: 'not-a-uuid', platform: 'android', pushToken: 'tok' }).success).toBe(false);
    expect(PushDeviceSchema.safeParse({ did: ALICE, deviceId: DEVICE, platform: 'android', pushToken: 'tok', updatedAt: -1 }).success).toBe(false);
  });

  it('validates zero-PII push payloads and refuses vault space refs', () => {
    const external = `at:space/${ALICE}/dev.antiphony.space.conversation/pair1`;
    expect(PushPayloadSchema.parse({ kind: 'change', spaceRef: CELL })).toEqual({ kind: 'change', spaceRef: CELL });
    expect(PushPayloadSchema.parse({ kind: 'change', spaceRef: external })).toEqual({ kind: 'change', spaceRef: external });
    expect(PushPayloadSchema.safeParse({ kind: 'change', spaceRef: VAULT }).success).toBe(false);
    expect(PushPayloadSchema.parse({ kind: 'redeemed', requesterDid: BOB, bundleId: 'rugby' })).toEqual({
      kind: 'redeemed',
      requesterDid: BOB,
      bundleId: 'rugby',
    });
    expect(PushPayloadSchema.parse({ kind: 'pending', requesterDid: BOB, bundleId: 'work' })).toEqual({
      kind: 'pending',
      requesterDid: BOB,
      bundleId: 'work',
    });
  });
});
