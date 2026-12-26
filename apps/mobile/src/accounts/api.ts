import { DidSchema } from '@kinship/core';
import { z } from 'zod';

const PUBLIC_API = 'https://public.api.bsky.app';
const PAGE = 100;
const MAX_PAGES = 50;

export const ProfileSchema = z.object({
  did: DidSchema,
  handle: z.string(),
  displayName: z.string().optional().catch(undefined),
  avatar: z.url().optional().catch(undefined),
  /** Set by people who use Germ, the AT Protocol messenger. */
  associated: z
    .object({ germ: z.object({ messageMeUrl: z.string(), showButtonTo: z.string() }).optional().catch(undefined) })
    .optional()
    .catch(undefined),
});
export type Profile = z.infer<typeof ProfileSchema>;

/** A request to a service, by path. */
export type Send = (path: `/${string}`) => Promise<Response>;

export class ServiceError extends Error {
  override name = 'ServiceError';
  constructor(readonly status: number, readonly code: string | undefined) {
    super(`${status} ${code ?? ''}`.trim());
  }
}

/** Public profiles and follows, asked for without saying who's asking. */
export const publicApi: Send = (path) => fetch(`${PUBLIC_API}${path}`);

async function get<T>(send: Send, method: string, params: Record<string, string>, schema: z.ZodType<T>): Promise<T> {
  const res = await send(`/xrpc/${method}?${new URLSearchParams(params).toString()}`);
  const body: unknown = await res.json().catch(() => undefined);
  if (!res.ok) throw new ServiceError(res.status, z.object({ error: z.string() }).safeParse(body).data?.error);
  return schema.parse(body);
}

async function allPages(send: Send, method: string, params: Record<string, string>, key: string): Promise<Profile[]> {
  // One unreadable profile shouldn't hide the rest.
  const Page = z.looseObject({ cursor: z.string().optional(), [key]: z.array(z.unknown()) });
  const out = new Map<string, Profile>();
  let cursor: string | undefined;
  for (let i = 0; i < MAX_PAGES; i++) {
    const page = await get(send, method, { ...params, limit: String(PAGE), ...(cursor ? { cursor } : {}) }, Page);
    for (const row of z.array(z.unknown()).parse(page[key])) {
      const p = ProfileSchema.safeParse(row);
      if (p.success) out.set(p.data.did, p.data);
    }
    const next = z.string().optional().parse(page.cursor);
    if (!next || next === cursor) break;
    cursor = next;
  }
  return [...out.values()];
}

/** What people type or paste: "@nora.example", a profile link, or a name without its ending. */
export function normalizeHandle(typed: string): string | undefined {
  const s = typed.trim().toLowerCase().replace(/^https?:\/\/[^/]+\/profile\//, '').replace(/[/?#].*$/, '').replace(/^@/, '').replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2069]/g, '');
  if (DidSchema.safeParse(s).success) return s;
  const handle = s.includes('.') ? s : `${s}.bsky.social`;
  return /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])?$/.test(handle) && handle.length <= 253 ? handle : undefined;
}

/** Undefined when nobody has that handle. */
export async function lookUp(actor: string, send: Send = publicApi): Promise<Profile | undefined> {
  try {
    return await get(send, 'app.bsky.actor.getProfile', { actor }, ProfileSchema);
  } catch (err) {
    if (err instanceof ServiceError && err.status === 400) return undefined;
    throw err;
  }
}

export const follows = (did: string, send: Send = publicApi): Promise<Profile[]> => allPages(send, 'app.bsky.graph.getFollows', { actor: did }, 'follows');

/** Whether one account follows another. */
export async function isFollowing(did: string, other: string, send: Send = publicApi): Promise<boolean> {
  const Relationships = z.object({ relationships: z.array(z.looseObject({ following: z.string().optional() })) });
  const { relationships } = await get(send, 'app.bsky.graph.getRelationships', { actor: did, others: other }, Relationships);
  return relationships[0]?.following !== undefined;
}

/** Bluesky's Find Friends matches. It only reads what Bluesky already has. */
export const findFriendsMatches = (send: Send): Promise<Profile[]> => allPages(send, 'app.bsky.contact.getMatches', {}, 'matches');

export interface Post {
  uri: string;
  /** Empty for a post that's only a picture or a video. */
  text: string;
  at: number;
  has: 'photo' | 'video' | 'link' | undefined;
}

const Labels = z.array(z.object({ val: z.string() })).optional();
const PostRow = z.object({
  post: z.object({
    uri: z.string(),
    author: z.object({ did: z.string(), labels: Labels }),
    record: z.object({ text: z.string(), createdAt: z.iso.datetime({ offset: true }), embed: z.object({ $type: z.string() }).optional().catch(undefined) }),
    labels: Labels,
  }),
});

const HAS: Record<string, Post['has']> = { 'app.bsky.embed.images': 'photo', 'app.bsky.embed.video': 'video', 'app.bsky.embed.external': 'link' };

/**
 * Someone's newest posts of their own, without replies or reposts. "private"
 * when they've asked not to be shown to people who aren't signed in, which this
 * respects because it asks without saying who's asking. Posts with a content
 * label are left out.
 */
export async function recentPosts(did: string, limit: number, send: Send = publicApi): Promise<Post[] | 'private'> {
  const Feed = z.object({ feed: z.array(z.unknown()) });
  const { feed } = await get(send, 'app.bsky.feed.getAuthorFeed', { actor: did, filter: 'posts_no_replies', limit: '20' }, Feed);
  const own = feed.flatMap((row) => {
    const r = PostRow.safeParse(row);
    return r.success && r.data.post.author.did === did ? [r.data.post] : [];
  });
  if (own.some((p) => p.author.labels?.some((l) => l.val === '!no-unauthenticated'))) return 'private';
  return own
    .filter((p) => !p.labels?.length)
    .map(({ uri, record }) => ({ uri, text: record.text.trim(), at: Date.parse(record.createdAt), has: HAS[record.embed?.$type ?? ''] }))
    .filter((p) => p.text || p.has)
    .sort((a, b) => b.at - a.at)
    .slice(0, limit);
}

export const postUrl = (did: string, uri: string): string => `https://bsky.app/profile/${did}/post/${uri.split('/').at(-1) ?? ''}`;
