import type { PushMessage, PushProvider, PushSendResult } from './provider';

/** No-op PushProvider for local dev or deployments without push credentials. */
export class NoopPushProvider implements PushProvider {
  async send(_messages: readonly PushMessage[]): Promise<PushSendResult> {
    return { invalidTokens: [] };
  }
}
