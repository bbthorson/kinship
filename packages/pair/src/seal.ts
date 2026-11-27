import { z } from 'zod';
import { PAIR_NSID } from './nsid';
import { objectKey } from './objects';
import { type Did, type ObjectRef, ObjectRefSchema, PairIdSchema, type PairRecord, RkeySchema } from './schema';

type Json = z.core.util.JSONType;

/**
 * Sealed until both answer (docs/pairs-use-cases.md, point 2). Each partner
 * writes a `pair.seal` holding a digest of their answer. Once both seals
 * exist, each writes a `pair.unseal` with the answer and salt. Everyone can
 * check the answer matches the digest.
 *
 * The digest covers the pair, the author and the target. So a partner can't
 * copy the other's seal and later "reveal" the same answer as their own.
 * The salt stops guessing short answers ("yes") from the digest.
 *
 * Plain commit-reveal: the PDS host sees answers once they're unsealed, and so
 * does the partner. Revealing only matches needs private set intersection,
 * which is parked.
 */

const b64url = (len: number) => z.string().regex(new RegExp(`^[A-Za-z0-9_-]{${len}}$`), 'not base64url');
const SlotSchema = z.string().regex(/^[a-z][a-z0-9-]{0,31}$/, 'not a slot name');

export const SealSchema = z.object({
  pairId: PairIdSchema,
  target: ObjectRefSchema,
  /** Several sealed answers on one object, e.g. one per question. Defaults to `main`. */
  slot: SlotSchema.optional(),
  /** base64url SHA-256. */
  digest: b64url(43),
});
export type Seal = z.infer<typeof SealSchema>;

export const UnsealSchema = z.object({
  pairId: PairIdSchema,
  /** rkey of the author's own seal. */
  seal: RkeySchema,
  value: z.json(),
  /** base64url of 16 random bytes. */
  salt: b64url(22),
});
export type Unseal = z.infer<typeof UnsealSchema>;

/** JSON with sorted keys, so both sides hash the same bytes. */
export function canonicalJson(v: Json): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(',')}]`;
  return `{${Object.keys(v)
    .sort()
    .flatMap((k) => {
      const x = v[k];
      return x === undefined ? [] : [`${JSON.stringify(k)}:${canonicalJson(x)}`];
    })
    .join(',')}}`;
}

function toB64url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

interface DigestInput {
  pairId: string;
  author: Did;
  target: ObjectRef;
  slot: string;
  value: Json;
  salt: string;
}

export async function sealDigest(i: DigestInput): Promise<string> {
  const body = canonicalJson({ v: 1, pairId: i.pairId, author: i.author, target: i.target, slot: i.slot, value: i.value, salt: i.salt });
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body));
  return toB64url(new Uint8Array(hash));
}

/**
 * Make a seal record. Keep `salt` and `value` on the device until both have
 * sealed. Without them the answer can't be revealed.
 */
export async function sealAnswer(
  args: { pairId: string; author: Did; target: ObjectRef; slot?: string; value: Json },
  random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n)),
): Promise<{ seal: Seal; salt: string }> {
  const slot = args.slot ?? 'main';
  const salt = toB64url(random(16));
  const digest = await sealDigest({ ...args, slot, salt });
  return { seal: { pairId: args.pairId, target: args.target, ...(args.slot && { slot: args.slot }), digest }, salt };
}

export interface SealedSlot {
  target: ObjectRef;
  slot: string;
  /** Each author's seal: the earliest one wins, so an answer can't be changed after sealing. */
  sealed: Map<Did, { rkey: string; digest: string }>;
  /** Verified answers. */
  revealed: Map<Did, Json>;
  /** Unseals that didn't match their seal. */
  invalid: Did[];
  bothSealed: boolean;
}

export const slotKey = (target: ObjectRef, slot = 'main') => `${objectKey(target)} ${slot}`;

/** Collect one pair's seals and verified unseals by target and slot. */
export async function foldSeals(pairId: string, members: readonly [Did, Did], records: readonly PairRecord[]): Promise<Map<string, SealedSlot>> {
  const isMember = (d: string) => d === members[0] || d === members[1];
  const slots = new Map<string, SealedSlot>();
  const sealByRkey = new Map<string, { author: Did; key: string; target: ObjectRef; slot: string }>();

  const sorted = [...records].sort((a, b) => (a.rkey < b.rkey ? -1 : a.rkey > b.rkey ? 1 : 0));
  for (const r of sorted) {
    if (r.collection !== PAIR_NSID.seal || !isMember(r.author)) continue;
    const s = SealSchema.safeParse(r.value);
    if (!s.success || s.data.pairId !== pairId || !isMember(s.data.target.author)) continue;
    const slot = s.data.slot ?? 'main';
    const key = slotKey(s.data.target, slot);
    let entry = slots.get(key);
    if (!entry) {
      entry = { target: s.data.target, slot, sealed: new Map(), revealed: new Map(), invalid: [], bothSealed: false };
      slots.set(key, entry);
    }
    if (entry.sealed.has(r.author)) continue;
    entry.sealed.set(r.author, { rkey: r.rkey, digest: s.data.digest });
    sealByRkey.set(`${r.author} ${r.rkey}`, { author: r.author, key, target: s.data.target, slot });
  }

  for (const r of sorted) {
    if (r.collection !== PAIR_NSID.unseal || !isMember(r.author)) continue;
    const u = UnsealSchema.safeParse(r.value);
    if (!u.success || u.data.pairId !== pairId) continue;
    const ref = sealByRkey.get(`${r.author} ${u.data.seal}`);
    const entry = ref && slots.get(ref.key);
    const sealed = entry?.sealed.get(r.author);
    if (!ref || !entry || !sealed || sealed.rkey !== u.data.seal || entry.revealed.has(r.author)) continue;
    const digest = await sealDigest({ pairId, author: r.author, target: ref.target, slot: ref.slot, value: u.data.value, salt: u.data.salt });
    if (digest === sealed.digest) entry.revealed.set(r.author, u.data.value);
    else if (!entry.invalid.includes(r.author)) entry.invalid.push(r.author);
  }

  for (const e of slots.values()) e.bothSealed = e.sealed.has(members[0]) && e.sealed.has(members[1]);
  return slots;
}
