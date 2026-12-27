/**
 * Default broker endpoints for Milestone 0 development (working name `kinship.app`).
 * Permanent domain / lexicon publishing waits on docs/open-questions.md § Naming.
 *
 * Future OAuth scopes required in `apps/site/src/oauth-client-metadata.json` once
 * broker + site deploy together (ADR 0007 — do NOT mutate metadata prematurely):
 * - Spaces read/write for `app.kinship.space.channel` and `app.kinship.space.context`
 * - `rpc:app.kinship.broker.createInvite?aud=did:web:kinship.app%23kinship_broker`
 * - `rpc:app.kinship.broker.redeemInvite?aud=did:web:kinship.app%23kinship_broker`
 * - `rpc:app.kinship.broker.listRequests?aud=did:web:kinship.app%23kinship_broker`
 * - `rpc:app.kinship.broker.decideRequest?aud=did:web:kinship.app%23kinship_broker`
 * - `rpc:app.kinship.broker.revoke?aud=did:web:kinship.app%23kinship_broker`
 * - `rpc:app.kinship.broker.listAllowlist?aud=did:web:kinship.app%23kinship_broker`
 * - `rpc:app.kinship.broker.watchSpaces?aud=did:web:kinship.app%23kinship_broker`
 * - `rpc:app.kinship.broker.listChanges?aud=did:web:kinship.app%23kinship_broker`
 * - `rpc:app.kinship.broker.ackChanges?aud=did:web:kinship.app%23kinship_broker`
 * - `rpc:app.kinship.broker.registerDevice?aud=did:web:kinship.app%23kinship_broker`
 * - `rpc:app.kinship.broker.unregisterDevice?aud=did:web:kinship.app%23kinship_broker`
 */
export const DEFAULT_BROKER_DID = 'did:web:kinship.app';
export const DEFAULT_BROKER_SERVICE_ID = 'kinship_broker';
export const DEFAULT_BROKER_SERVICE_REF = `${DEFAULT_BROKER_DID}#${DEFAULT_BROKER_SERVICE_ID}`;
export const DEFAULT_BROKER_URL = 'https://kinship.app';
