import type { AccountAgent } from '@atproto/lex-client';
import { type PushPayload, PushPayloadSchema } from '@kinship/core';
import { z } from 'zod';
import type { KinshipBrokerClient } from './broker-client';
import type { PullPendingChangesOptions, PullPendingChangesResult } from './sync-engine';

export const BACKGROUND_PUSH_TASK = 'kinship.spaces.background-push';

const UnknownRecordSchema = z.record(z.string(), z.unknown());

function tryParseJson(value: unknown): unknown {
  if (typeof value !== 'string') return undefined;
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  const parsed = UnknownRecordSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

function collectCandidates(raw: unknown): unknown[] {
  const candidates: unknown[] = [];
  const pushRecord = (value: unknown) => {
    const rec = asRecord(value);
    if (!rec) return;
    candidates.push(rec);
    const dataString = tryParseJson(rec.dataString);
    if (dataString !== undefined) candidates.push(dataString);
    const body = tryParseJson(rec.body);
    if (body !== undefined) candidates.push(body);
  };

  pushRecord(raw);
  const root = asRecord(raw);
  if (!root) return candidates;

  pushRecord(root.data);
  const notification = asRecord(root.notification);
  if (notification) {
    pushRecord(notification.data);
    const request = asRecord(notification.request);
    const content = request ? asRecord(request.content) : undefined;
    if (content) pushRecord(content.data);
  }

  return candidates;
}

/**
 * Extracts and validates a Kinship push payload from Expo foreground notification
 * objects, FCM data-only payloads, or Expo Android background task envelopes.
 */
export function extractPushPayload(raw: unknown): PushPayload | null {
  for (const candidate of collectCandidates(raw)) {
    const parsed = PushPayloadSchema.safeParse(candidate);
    if (parsed.success) return parsed.data;
  }
  return null;
}

/**
 * Silent `change` wakes never display a notification; only generic user-facing
 * alerts (`redeemed`, `pending`) should be presented.
 */
export function shouldPresentNotification(raw: unknown): boolean {
  const payload = extractPushPayload(raw);
  return payload !== null && (payload.kind === 'redeemed' || payload.kind === 'pending');
}

/**
 * Single-flight coalescing runner so overlapping push wakes or foreground events
 * never race `listChanges`/`ackChanges`, while a wake arriving mid-sync triggers
 * exactly one follow-up pass.
 */
export function createChangeSyncRunner(run: () => Promise<PullPendingChangesResult>) {
  let inFlight: Promise<PullPendingChangesResult> | null = null;
  let pending = false;

  const trigger = (): Promise<PullPendingChangesResult> => {
    if (inFlight) {
      pending = true;
      return inFlight;
    }

    const cycle = (async (): Promise<PullPendingChangesResult> => {
      let last: PullPendingChangesResult;
      do {
        pending = false;
        last = await run();
      } while (pending);
      return last;
    })();

    inFlight = cycle;
    const cleanup = () => {
      if (inFlight === cycle) inFlight = null;
      pending = false;
    };
    void cycle.then(cleanup, cleanup);
    return cycle;
  };

  return { trigger };
}

export type AlertPushPayload = Extract<PushPayload, { kind: 'redeemed' | 'pending' }>;
export type ChangePushPayload = Extract<PushPayload, { kind: 'change' }>;

export interface BackgroundWakeDeps {
  getSession: () => Promise<{ did: string; agent: AccountAgent; deviceId: string } | null>;
  createBroker: (agent: AccountAgent) => KinshipBrokerClient;
  pullPendingChanges: (
    agent: AccountAgent,
    broker: KinshipBrokerClient,
    deviceId: string,
    opts?: PullPendingChangesOptions,
  ) => Promise<PullPendingChangesResult>;
  getPullOptions?: (did: string) => Promise<PullPendingChangesOptions | undefined>;
  onChanges?: (
    result: PullPendingChangesResult,
    context: { did: string; deviceId: string; spaceRef: string },
  ) => Promise<void> | void;
  onAlert?: (payload: AlertPushPayload) => Promise<void> | void;
}

export type BackgroundWakeOutcome =
  | { status: 'error'; error: unknown }
  | { status: 'ignored'; reason: 'unrecognized_payload' }
  | { status: 'alert'; payload: AlertPushPayload }
  | { status: 'skipped'; reason: 'signed_out' }
  | { status: 'synced'; payload: ChangePushPayload; result: PullPendingChangesResult };

/**
 * Handles an incoming background push task invocation without depending on native modules.
 * On `change` wakes, restores the session and runs `pullPendingChanges` (`listChanges` → pull → `ackChanges`).
 */
export async function handleBackgroundPush(
  taskBody: { data?: unknown; error?: unknown },
  deps: BackgroundWakeDeps,
): Promise<BackgroundWakeOutcome> {
  if (taskBody.error) {
    return { status: 'error', error: taskBody.error };
  }

  const payload = extractPushPayload(taskBody.data);
  if (!payload) {
    return { status: 'ignored', reason: 'unrecognized_payload' };
  }

  if (payload.kind !== 'change') {
    await deps.onAlert?.(payload);
    return { status: 'alert', payload };
  }

  const session = await deps.getSession();
  if (!session) {
    return { status: 'skipped', reason: 'signed_out' };
  }

  const broker = deps.createBroker(session.agent);
  const pullOpts = await deps.getPullOptions?.(session.did);
  const result = await deps.pullPendingChanges(session.agent, broker, session.deviceId, pullOpts);
  await deps.onChanges?.(result, {
    did: session.did,
    deviceId: session.deviceId,
    spaceRef: payload.spaceRef,
  });
  return { status: 'synced', payload, result };
}
