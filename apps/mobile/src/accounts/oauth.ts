import { ExpoOAuthClient, type OAuthSession, TokenInvalidError, TokenRefreshError, TokenRevokedError } from '@atproto/oauth-client-expo';
// The published file itself, so the app and the page can't disagree (decision 0007).
import metadata from '../../../site/src/oauth-client-metadata.json';
import type { Asker } from './sources';

const APPVIEW = 'did:web:api.bsky.app#bsky_appview';

let client: ExpoOAuthClient | undefined;
/** Made on first use, so the app starts without it. */
const oauth = (): ExpoOAuthClient =>
  (client ??= new ExpoOAuthClient({
    handleResolver: 'https://bsky.social',
    clientMetadata: { ...metadata, redirect_uris: ['audio.voxpop.kinship:/auth/callback'], token_endpoint_auth_method: 'none', response_types: ['code'], grant_types: ['authorization_code', 'refresh_token'], application_type: 'native' },
  }));

const asker = (session: OAuthSession): Asker => ({
  did: session.did,
  send: (path) => session.fetchHandler(path, { headers: { 'atproto-proxy': APPVIEW } }),
});

/** Opens the account's own sign-in page. Undefined if the user closes it. */
export async function signIn(handle: string): Promise<Asker | undefined> {
  try {
    return asker(await oauth().signIn(handle));
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('Authentication cancelled')) return undefined;
    throw err;
  }
}

export const restore = async (did: string): Promise<Asker> => asker(await oauth().restore(did));

/** Forgets the sign-in here and, if it can be reached, on the server. */
export const signOut = (did: string): Promise<void> => oauth().revoke(did);

/** Whether the sign-in has ended, rather than the network being down. */
export const hasEnded = (err: unknown): boolean => err instanceof TokenRefreshError || err instanceof TokenInvalidError || err instanceof TokenRevokedError;
