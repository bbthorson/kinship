import { z } from 'zod';

/** Kept local rather than imported: this package depends on nothing else in Kinship. */
export const DidSchema = z.string().regex(/^did:[a-z]+:[a-zA-Z0-9._:%-]+$/, 'not a DID');
export type Did = z.infer<typeof DidSchema>;

export const NsidSchema = z
  .string()
  .max(317)
  .regex(/^[a-zA-Z]([a-zA-Z0-9-]*[a-zA-Z0-9])?(\.[a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?)+$/, 'not an NSID');

export const RkeySchema = z.string().regex(/^[A-Za-z0-9._:~-]{1,512}$/, 'not a record key');

/** Pair ids are random base32, minted once per pairing. */
export const PairIdSchema = z.string().regex(/^[a-z2-7]{16,32}$/, 'not a pair id');

/** Stored instead of a URI string: space URI formats are expected to change. */
export const SpaceRefSchema = z.object({
  authority: DidSchema,
  type: NsidSchema,
  skey: z.string().min(1).max(512),
});
export type SpaceRef = z.infer<typeof SpaceRefSchema>;

export const PairLinkSchema = z.object({
  pairId: PairIdSchema,
  partnerDid: DidSchema,
  /** Set in the bilateral layout; absent when both links live in one shared space. */
  partnerSpace: SpaceRefSchema.optional(),
  createdAt: z.iso.datetime(),
});
export type PairLink = z.infer<typeof PairLinkSchema>;

const FieldNameSchema = z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/, 'not a field name');
const FieldsSchema = z.record(FieldNameSchema, z.json());

export const PairObjectSchema = z.object({
  pairId: PairIdSchema,
  /** The app type this object is, e.g. a future `app.ledger.goal`. */
  kind: NsidSchema,
  fields: FieldsSchema,
  createdAt: z.iso.datetime(),
});
export type PairObject = z.infer<typeof PairObjectSchema>;

export const ObjectRefSchema = z.object({ author: DidSchema, rkey: RkeySchema });
export type ObjectRef = z.infer<typeof ObjectRefSchema>;

export const PairPatchSchema = z
  .object({
    pairId: PairIdSchema,
    target: ObjectRefSchema,
    /** Lamport counter: 1 + the highest seq the writer had seen on this object. */
    seq: z.number().int().min(1),
    set: FieldsSchema.optional(),
    unset: z.array(FieldNameSchema).max(64).optional(),
    archived: z.boolean().optional(),
  })
  .refine((p) => p.set !== undefined || (p.unset?.length ?? 0) > 0 || p.archived !== undefined, {
    message: 'patch changes nothing',
  })
  .refine((p) => !p.unset?.some((f) => p.set !== undefined && f in p.set), {
    message: 'field both set and unset',
    path: ['unset'],
  });
export type PairPatch = z.infer<typeof PairPatchSchema>;

/**
 * A record as fetched, whichever space it came from. The fetch layer fills
 * this in. Its shape doesn't depend on the bilateral or single-space layout.
 */
export const PairRecordSchema = z.object({
  author: DidSchema,
  space: SpaceRefSchema,
  collection: NsidSchema,
  rkey: RkeySchema,
  value: z.unknown(),
});
export type PairRecord = z.infer<typeof PairRecordSchema>;

/** Mint a pair id. 20 base32 chars = 100 bits. */
export function newPairId(random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz234567';
  return Array.from(random(20), (b) => alphabet[b & 31]).join('');
}
