import { l } from '@atproto/lex-schema';
import { NSID } from '@kinship/core';

/**
 * `@atproto/lex-schema` space declarations matching `lexicons/app/kinship/space/{channel,context}.json`.
 * Using `l.lexMap()` at the transport layer lets `@atproto/lex-space` handle routing, credentials,
 * and MAC verification while `@kinship/core` Zod schemas enforce app-level validation without
 * rejecting unknown future fields.
 */
export const channelRecordLex = l.record('literal:self', NSID.cardChannel, l.lexMap());
export const contextRecordLex = l.record('literal:self', NSID.cardContext, l.lexMap());

export const channelSpaceLex = l.space('tid', NSID.spaceChannel, [channelRecordLex]);
export const contextSpaceLex = l.space('tid', NSID.spaceContext, [contextRecordLex]);
