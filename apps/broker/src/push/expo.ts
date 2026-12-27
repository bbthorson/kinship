import { z } from 'zod';
import type { PushMessage, PushProvider, PushSendResult } from './provider';

export const DEFAULT_EXPO_PUSH_ENDPOINT = 'https://exp.host/--/api/v2/push/send';
const MAX_EXPO_BATCH_SIZE = 100;

const ExpoTicketSchema = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('ok'),
    id: z.string().optional(),
  }),
  z.object({
    status: z.literal('error'),
    message: z.string().optional(),
    details: z.object({ error: z.string().optional() }).optional(),
  }),
]);

const ExpoResponseSchema = z.object({
  data: z.array(ExpoTicketSchema),
});

export interface ExpoPushProviderOptions {
  endpoint?: string;
  accessToken?: string;
  fetch?: typeof globalThis.fetch;
}

interface ExpoPushRequest {
  to: string;
  data: PushMessage['data'];
  priority: 'normal' | 'high';
  _contentAvailable?: true;
  title?: string;
  body?: string;
}

function toExpoRequest(message: PushMessage): ExpoPushRequest {
  if (message.delivery === 'background') {
    return {
      to: message.to.pushToken,
      data: message.data,
      priority: 'normal',
      _contentAvailable: true,
    };
  }
  return {
    to: message.to.pushToken,
    ...(message.notification?.title ? { title: message.notification.title } : {}),
    ...(message.notification?.body ? { body: message.notification.body } : {}),
    data: message.data,
    priority: 'high',
  };
}

/**
 * Concrete PushProvider backed by the Expo Push API over standard fetch
 * (Cloudflare Workers compatible, zero Node SDKs).
 */
export class ExpoPushProvider implements PushProvider {
  private readonly endpoint: string;
  private readonly accessToken?: string;
  private readonly fetchFn: typeof globalThis.fetch;

  constructor(opts: ExpoPushProviderOptions = {}) {
    this.endpoint = opts.endpoint ?? DEFAULT_EXPO_PUSH_ENDPOINT;
    this.accessToken = opts.accessToken;
    this.fetchFn = opts.fetch ?? globalThis.fetch;
  }

  async send(messages: readonly PushMessage[]): Promise<PushSendResult> {
    if (messages.length === 0) return { invalidTokens: [] };
    const invalidTokens: string[] = [];

    for (let i = 0; i < messages.length; i += MAX_EXPO_BATCH_SIZE) {
      const batch = messages.slice(i, i + MAX_EXPO_BATCH_SIZE);
      const headers: Record<string, string> = {
        accept: 'application/json',
        'content-type': 'application/json',
      };
      if (this.accessToken) headers.authorization = `Bearer ${this.accessToken}`;

      const res = await this.fetchFn(this.endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(batch.map(toExpoRequest)),
      });
      if (!res.ok) {
        throw new Error(`Expo push request failed with HTTP ${res.status}`);
      }

      const raw: unknown = await res.json();
      const parsed = ExpoResponseSchema.safeParse(raw);
      if (!parsed.success) {
        throw new Error(`Expo push response invalid: ${parsed.error.message}`);
      }

      for (let j = 0; j < parsed.data.data.length; j++) {
        const ticket = parsed.data.data[j];
        const msg = batch[j];
        if (!ticket || !msg || ticket.status === 'ok') continue;
        if (ticket.details?.error === 'DeviceNotRegistered') {
          invalidTokens.push(msg.to.pushToken);
        } else {
          console.warn('Expo push ticket error', ticket.details?.error ?? 'unknown', ticket.message ?? '');
        }
      }
    }

    return { invalidTokens };
  }
}
