import { z } from 'zod';
import { NSID } from './nsid';

/**
 * Space refs: `at:space/<authority DID>/<space type>/<skey>`
 * (docs/open-questions.md § Beta specifics). The authority is the issuer: their
 * PDS hosts the space and decides who gets a credential for it.
 */
export interface SpaceRef {
  authority: string;
  type: string;
  skey: string;
}

/** Space types an invite can share. The vault is never shareable. */
export const SHAREABLE_SPACE_TYPES: ReadonlySet<string> = new Set([NSID.spaceChannel, NSID.spaceContext]);

const DID = /^did:[a-z]+:[a-zA-Z0-9._:%-]*[a-zA-Z0-9._-]$/;
const NSID_SHAPE = /^[a-zA-Z][a-zA-Z0-9-]*(\.[a-zA-Z0-9-]+)+$/;
const SKEY = /^[a-zA-Z0-9._:~-]{1,512}$/;

export function parseSpaceRef(value: string): SpaceRef | null {
  if (!value.startsWith('at:space/')) return null;
  const [authority, type, skey, ...rest] = value.slice('at:space/'.length).split('/');
  if (!authority || !type || !skey || rest.length > 0) return null;
  if (!DID.test(authority) || !NSID_SHAPE.test(type) || !SKEY.test(skey) || skey === '.' || skey === '..') return null;
  return { authority, type, skey };
}

export const formatSpaceRef = (ref: SpaceRef): string => `at:space/${ref.authority}/${ref.type}/${ref.skey}`;

export function isShareableSpaceRef(value: string): boolean {
  return SHAREABLE_SPACE_TYPES.has(parseSpaceRef(value)?.type ?? '');
}

export function isExternalSpaceRef(value: string): boolean {
  const parsed = parseSpaceRef(value);
  return parsed !== null && parsed.type !== NSID.spaceVault && !SHAREABLE_SPACE_TYPES.has(parsed.type);
}

/** A ref to a channel or context space. Refuses the vault and every other app's spaces. */
export const ShareableSpaceRefSchema = z
  .string()
  .max(1024)
  .refine(isShareableSpaceRef, 'not a channel or context space ref');

/** Any valid non-vault space ref (Kinship card spaces and opted-in external app spaces). */
export const WatchableSpaceRefSchema = z
  .string()
  .max(1024)
  .refine((v) => {
    const parsed = parseSpaceRef(v);
    return parsed !== null && parsed.type !== NSID.spaceVault;
  }, 'not a watchable space ref');

/** Any valid non-vault space ref belonging to an external (non-Kinship card) space type. */
export const ExternalSpaceRefSchema = z
  .string()
  .max(1024)
  .refine(isExternalSpaceRef, 'not an external space ref');
