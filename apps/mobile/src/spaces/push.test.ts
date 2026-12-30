import { describe, expect, it, vi } from 'vitest';
import type { KinshipBrokerClient } from './broker-client';
import {
  createExpoPushTokenSource,
  createPushRegistrationManager,
  type ExpoNotificationsAdapter,
  type PushRegistrationRecord,
  type PushRegistrationStore,
} from './push';

const ALICE = 'did:plc:alice';
const BOB = 'did:plc:bob';
const PHONE = '6f1c3a52-6b1e-4a53-9a0e-0d5c5a2f7b11';
const TABLET = '2a9c4d10-8f3b-4c22-b7a1-9e0d5c3a1b22';
const PROJECT_ID = '7631c494-bc3d-438d-bf07-e2194ca34de6';

function makeAdapter(overrides: Partial<ExpoNotificationsAdapter> = {}): ExpoNotificationsAdapter {
  return {
    platform: 'android',
    getPermissionsAsync: vi.fn(async () => ({ status: 'granted' })),
    requestPermissionsAsync: vi.fn(async () => ({ status: 'granted' })),
    setNotificationChannelAsync: vi.fn(async () => null),
    getExpoPushTokenAsync: vi.fn(async () => ({ data: 'ExponentPushToken[abc123]' })),
    getDevicePushTokenAsync: vi.fn(async () => ({ data: 'fcm-raw-token-1' })),
    ...overrides,
  };
}

function makeMemoryStore(initial: PushRegistrationRecord | null = null): PushRegistrationStore & { current: PushRegistrationRecord | null } {
  const store = {
    current: initial,
    read: vi.fn(async () => store.current),
    write: vi.fn(async (record: PushRegistrationRecord) => {
      store.current = record;
    }),
    clear: vi.fn(async () => {
      store.current = null;
    }),
  };
  return store;
}

describe('createExpoPushTokenSource', () => {
  it('creates default Android channel and returns Expo push token when permission is granted', async () => {
    const adapter = makeAdapter();
    const source = createExpoPushTokenSource(adapter, { projectId: PROJECT_ID });

    expect(await source()).toEqual({
      platform: 'android',
      pushToken: 'ExponentPushToken[abc123]',
    });
    expect(adapter.setNotificationChannelAsync).toHaveBeenCalledWith('default', {
      name: 'Kinship',
      importance: 5,
    });
    expect(adapter.getExpoPushTokenAsync).toHaveBeenCalledWith({ projectId: PROJECT_ID });
    expect(adapter.requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it('requests permission when undetermined and returns token once granted', async () => {
    const adapter = makeAdapter({
      getPermissionsAsync: vi.fn(async () => ({ status: 'undetermined' })),
      requestPermissionsAsync: vi.fn(async () => ({ status: 'granted' })),
    });
    const source = createExpoPushTokenSource(adapter, { projectId: PROJECT_ID });

    expect(await source()).toEqual({
      platform: 'android',
      pushToken: 'ExponentPushToken[abc123]',
    });
    expect(adapter.requestPermissionsAsync).toHaveBeenCalledOnce();
  });

  it('skips permission prompt when requestPermission is false and returns null', async () => {
    const adapter = makeAdapter({
      getPermissionsAsync: vi.fn(async () => ({ status: 'undetermined' })),
    });
    const source = createExpoPushTokenSource(adapter, {
      projectId: PROJECT_ID,
      requestPermission: false,
    });

    expect(await source()).toBeNull();
    expect(adapter.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(adapter.getExpoPushTokenAsync).not.toHaveBeenCalled();
  });

  it('returns null when permission is denied', async () => {
    const adapter = makeAdapter({
      getPermissionsAsync: vi.fn(async () => ({ status: 'undetermined' })),
      requestPermissionsAsync: vi.fn(async () => ({ status: 'denied' })),
    });
    const source = createExpoPushTokenSource(adapter, { projectId: PROJECT_ID });

    expect(await source()).toBeNull();
    expect(adapter.getExpoPushTokenAsync).not.toHaveBeenCalled();
  });

  it('returns null when projectId is missing in expo mode', async () => {
    const adapter = makeAdapter();
    const source = createExpoPushTokenSource(adapter, {});

    expect(await source()).toBeNull();
    expect(adapter.getExpoPushTokenAsync).not.toHaveBeenCalled();
  });

  it('returns null on unsupported platform', async () => {
    const adapter = makeAdapter({ platform: 'web' });
    const source = createExpoPushTokenSource(adapter, { projectId: PROJECT_ID });

    expect(await source()).toBeNull();
    expect(adapter.getPermissionsAsync).not.toHaveBeenCalled();
  });

  it('supports device mode for raw FCM/APNs tokens', async () => {
    const adapter = makeAdapter({ platform: 'ios' });
    const source = createExpoPushTokenSource(adapter, { mode: 'device' });

    expect(await source()).toEqual({
      platform: 'ios',
      pushToken: 'fcm-raw-token-1',
    });
    expect(adapter.setNotificationChannelAsync).not.toHaveBeenCalled();
    expect(adapter.getDevicePushTokenAsync).toHaveBeenCalledOnce();
    expect(adapter.getExpoPushTokenAsync).not.toHaveBeenCalled();
  });

  it('catches token fetch errors, invokes onError, and returns null', async () => {
    const boom = new Error('FCM unavailable');
    const onError = vi.fn();
    const adapter = makeAdapter({
      getExpoPushTokenAsync: vi.fn(async () => {
        throw boom;
      }),
    });
    const source = createExpoPushTokenSource(adapter, { projectId: PROJECT_ID, onError });

    expect(await source()).toBeNull();
    expect(onError).toHaveBeenCalledWith(boom);
  });
});

describe('createPushRegistrationManager', () => {
  it('registers on first call and skips redundant registerDevice when unchanged', async () => {
    const store = makeMemoryStore();
    const source = vi.fn(async () => ({ platform: 'android' as const, pushToken: 'ExponentPushToken[1]' }));
    const registerDevice = vi.fn(async () => ({ registered: true as const }));
    const broker = { registerDevice } as unknown as KinshipBrokerClient;
    const manager = createPushRegistrationManager({ store, source });

    const first = await manager.register(broker, ALICE, PHONE);
    expect(first).toEqual({
      did: ALICE,
      deviceId: PHONE,
      platform: 'android',
      pushToken: 'ExponentPushToken[1]',
    });
    expect(registerDevice).toHaveBeenCalledTimes(1);
    expect(registerDevice).toHaveBeenCalledWith({
      deviceId: PHONE,
      platform: 'android',
      pushToken: 'ExponentPushToken[1]',
    });
    expect(store.write).toHaveBeenCalledOnce();

    const second = await manager.register(broker, ALICE, PHONE);
    expect(second).toEqual(first);
    expect(registerDevice).toHaveBeenCalledTimes(1);
  });

  it('re-registers when push token rotates', async () => {
    const store = makeMemoryStore({
      did: ALICE,
      deviceId: PHONE,
      platform: 'android',
      pushToken: 'ExponentPushToken[old]',
    });
    const source = vi.fn(async () => ({ platform: 'android' as const, pushToken: 'ExponentPushToken[new]' }));
    const registerDevice = vi.fn(async () => ({ registered: true as const }));
    const broker = { registerDevice } as unknown as KinshipBrokerClient;
    const manager = createPushRegistrationManager({ store, source });

    const updated = await manager.register(broker, ALICE, PHONE);
    expect(updated?.pushToken).toBe('ExponentPushToken[new]');
    expect(registerDevice).toHaveBeenCalledWith({
      deviceId: PHONE,
      platform: 'android',
      pushToken: 'ExponentPushToken[new]',
    });
    expect(store.current?.pushToken).toBe('ExponentPushToken[new]');
  });

  it('re-registers when did or deviceId changes even if push token is unchanged', async () => {
    const store = makeMemoryStore({
      did: ALICE,
      deviceId: PHONE,
      platform: 'android',
      pushToken: 'ExponentPushToken[same]',
    });
    const source = vi.fn(async () => ({ platform: 'android' as const, pushToken: 'ExponentPushToken[same]' }));
    const registerDevice = vi.fn(async () => ({ registered: true as const }));
    const broker = { registerDevice } as unknown as KinshipBrokerClient;
    const manager = createPushRegistrationManager({ store, source });

    await manager.register(broker, BOB, PHONE);
    expect(registerDevice).toHaveBeenCalledTimes(1);
    expect(store.current?.did).toBe(BOB);

    await manager.register(broker, BOB, TABLET);
    expect(registerDevice).toHaveBeenCalledTimes(2);
    expect(store.current?.deviceId).toBe(TABLET);
  });

  it('unregisters device and always clears persisted record, supporting bestEffort mode', async () => {
    const store = makeMemoryStore({
      did: ALICE,
      deviceId: PHONE,
      platform: 'android',
      pushToken: 'ExponentPushToken[1]',
    });
    const unregisterDevice = vi.fn(async () => ({ unregistered: true as const }));
    const broker = { unregisterDevice } as unknown as KinshipBrokerClient;
    const manager = createPushRegistrationManager({
      store,
      source: async () => null,
    });

    expect(await manager.unregister(broker, PHONE)).toBe(true);
    expect(unregisterDevice).toHaveBeenCalledWith({ deviceId: PHONE });
    expect(store.current).toBeNull();

    // Broker failure in bestEffort mode still clears local state and returns false.
    store.current = {
      did: ALICE,
      deviceId: PHONE,
      platform: 'android',
      pushToken: 'ExponentPushToken[1]',
    };
    unregisterDevice.mockRejectedValueOnce(new Error('offline'));
    expect(await manager.unregister(broker, PHONE, { bestEffort: true })).toBe(false);
    expect(store.current).toBeNull();
  });
});
