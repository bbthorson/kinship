import { z } from 'zod';
import { DidSchema } from './invite';
import { fromBase64Url, toBase64Url } from './sealed-vcf';
import { ShareableSpaceRefSchema } from './space-ref';

/**
 * Matches `MAX_CHANGES` and `com.atproto.memberspace.putMembers`'s
 * 100-members-per-call batch size so one page feeds directly into migration.
 */
export const MAX_ALLOWLIST_LIMIT = 100;

export const MAX_ALLOWLIST_CURSOR_LENGTH = 2048;

export const AllowlistEntrySchema = z.object({
  spaceRef: ShareableSpaceRefSchema,
  did: DidSchema,
  grantedAt: z.number().int().nonnegative(),
});
export type AllowlistEntry = z.infer<typeof AllowlistEntrySchema>;

export const AllowlistCursorSchema = z.object({
  spaceRef: ShareableSpaceRefSchema,
  did: DidSchema,
});
export type AllowlistCursor = z.infer<typeof AllowlistCursorSchema>;

export const AllowlistPageSchema = z.object({
  items: z.array(AllowlistEntrySchema),
  nextCursor: z.string().nullable(),
});
export type AllowlistPage = z.infer<typeof AllowlistPageSchema>;

export function encodeAllowlistCursor(cursor: AllowlistCursor): string {
  const valid = AllowlistCursorSchema.parse(cursor);
  const bytes = new TextEncoder().encode(JSON.stringify({ spaceRef: valid.spaceRef, did: valid.did }));
  return toBase64Url(bytes);
}

export function decodeAllowlistCursor(raw: string): AllowlistCursor | null {
  if (raw.length === 0 || raw.length > MAX_ALLOWLIST_CURSOR_LENGTH || !/^[A-Za-z0-9_-]+$/.test(raw)) {
    return null;
  }
  try {
    const json = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(fromBase64Url(raw));
    const parsed = AllowlistCursorSchema.safeParse(JSON.parse(json));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export const ListAllowlistQuerySchema = z
  .object({
    space: ShareableSpaceRefSchema.optional(),
    did: DidSchema.optional(),
    limit: z
      .string()
      .regex(/^[1-9]\d*$/, 'limit must be a positive integer')
      .transform(Number)
      .pipe(z.number().int().min(1).max(MAX_ALLOWLIST_LIMIT))
      .optional(),
    cursor: z
      .string()
      .min(1)
      .max(MAX_ALLOWLIST_CURSOR_LENGTH)
      .transform((raw, ctx) => {
        const decoded = decodeAllowlistCursor(raw);
        if (!decoded) {
          ctx.addIssue({ code: 'custom', message: 'invalid cursor' });
          return z.NEVER;
        }
        return decoded;
      })
      .optional(),
  })
  .superRefine((q, ctx) => {
    if (q.cursor && q.space && q.cursor.spaceRef !== q.space) {
      ctx.addIssue({ code: 'custom', message: 'cursor does not match space filter', path: ['cursor'] });
    }
    if (q.cursor && q.did && q.cursor.did !== q.did) {
      ctx.addIssue({ code: 'custom', message: 'cursor does not match did filter', path: ['cursor'] });
    }
  });
export type ListAllowlistQuery = z.infer<typeof ListAllowlistQuerySchema>;

export const RevokeSpacesSchema = z.object({
  did: DidSchema,
  spaceRefs: z.array(ShareableSpaceRefSchema).min(1).max(32).transform((r) => [...new Set(r)]),
});
export type RevokeSpaces = z.infer<typeof RevokeSpacesSchema>;
