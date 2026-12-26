import { describe, expect, it } from 'vitest';
import { parseSummaries } from '../contacts/model';
import { findFriendsMatches, follows, lookUp, normalizeHandle, type Send, ServiceError, postUrl, recentPosts } from './api';
import { pairAccounts } from './pair';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const profile = (n: number, displayName?: string) => ({ did: `did:plc:p${n}`, handle: `p${n}.example`, displayName });

describe('normalizeHandle', () => {
  it.each([
    ['@Nora.Example', 'nora.example'],
    ['https://bsky.app/profile/nora.example/post/1', 'nora.example'],
    ['nora', 'nora.bsky.social'],
    ['\u202anora.example\u202c', 'nora.example'],
    ['did:plc:abc', 'did:plc:abc'],
    ['Nora Whitfield', undefined],
    ['', undefined],
  ])('%s', (typed, handle) => expect(normalizeHandle(typed)).toBe(handle));
});

describe('api', () => {
  it('reads every page and skips what it cannot read', async () => {
    const asked: string[] = [];
    const send: Send = async (path) => {
      asked.push(path);
      return path.includes('cursor=2') ? json({ follows: [profile(3), profile(1)] }) : json({ cursor: '2', follows: [profile(1), { did: 'nope' }, { ...profile(2), avatar: 7 }] });
    };
    expect((await follows('did:plc:me', send)).map((p) => p.handle)).toEqual(['p1.example', 'p2.example', 'p3.example']);
    expect(asked[0]).toBe('/xrpc/app.bsky.graph.getFollows?actor=did%3Aplc%3Ame&limit=100');
  });

  it('stops if the cursor never moves on', async () => {
    let calls = 0;
    await findFriendsMatches(async () => json({ cursor: 'same', matches: [profile(++calls)] }));
    expect(calls).toBe(2);
  });

  it('tells nobody by that name from a failure', async () => {
    expect(await lookUp('x.example', async () => json({ error: 'InvalidRequest' }, 400))).toBeUndefined();
    await expect(lookUp('x.example', async () => new Response('busy', { status: 503 }))).rejects.toEqual(new ServiceError(503, undefined));
    await expect(findFriendsMatches(async () => json({ error: 'ScopeMissing' }, 403))).rejects.toMatchObject({ status: 403, code: 'ScopeMissing' });
  });
});

describe('pairAccounts', () => {
  const { contacts } = parseSummaries(['Nora Whitfield', 'José Diaz', 'Sam Bell', 'Sam Bell', 'Priya'].map((fullName, i) => ({ id: `c${i}`, fullName, phones: [], emails: [] })));
  const none = { dids: new Set<string>(), contactIds: new Set<string>() };
  const run = (knownContacts: boolean, names: string[], taken = none) => {
    const r = pairAccounts([{ knownContacts, profiles: names.map((n, i) => profile(i, n)) }], contacts, taken);
    return { pairs: r.pairs.map((p) => p.contact.id), unpaired: r.unpaired.map((p) => p.displayName) };
  };

  it('pairs by name, whatever the accents, emoji and brackets', () => expect(run(false, ['nora whitfield 🌻', 'Jose Diaz (he/him)'])).toEqual({ pairs: ['c0', 'c1'], unpaired: [] }));

  it('never guesses between two contacts with the same name', () => {
    expect(run(true, ['Sam Bell'])).toEqual({ pairs: [], unpaired: ['Sam Bell'] });
    expect(run(false, ['Sam Bell'])).toEqual({ pairs: [], unpaired: [] });
  });

  it('trusts a first name only from Find Friends', () => {
    expect(run(true, ['Priya']).pairs).toEqual(['c4']);
    expect(run(false, ['Priya', 'Stranger', '🌻'])).toEqual({ pairs: [], unpaired: [] });
  });

  it('leaves out accounts and contacts already dealt with', () => {
    expect(run(true, ['Nora Whitfield'], { ...none, dids: new Set(['did:plc:p0']) })).toEqual({ pairs: [], unpaired: [] });
    expect(run(false, ['Nora Whitfield'], { ...none, contactIds: new Set(['c0']) })).toEqual({ pairs: [], unpaired: [] });
  });

  it('shows someone found twice once', () => {
    const p = profile(0, 'Nora Whitfield');
    expect(pairAccounts([{ knownContacts: true, profiles: [p] }, { knownContacts: false, profiles: [p] }], contacts, none).pairs).toHaveLength(1);
  });
});

describe('recentPosts', () => {
  const me = 'did:plc:nora';
  const row = (n: number, over: { did?: string; text?: string; embed?: string; labels?: string[]; authorLabels?: string[] } = {}) => ({
    post: {
      uri: `at://${over.did ?? me}/app.bsky.feed.post/p${n}`,
      author: { did: over.did ?? me, labels: (over.authorLabels ?? []).map((val) => ({ val })) },
      record: { text: over.text ?? `Post ${n}`, createdAt: `2026-12-${String(n).padStart(2, '0')}T12:00:00.000Z`, ...(over.embed ? { embed: { $type: over.embed } } : {}) },
      labels: (over.labels ?? []).map((val) => ({ val })),
    },
  });
  const answer = (feed: unknown[]) => recentPosts(me, 2, async () => Response.json({ feed }));

  it('keeps their own newest posts, whatever else is in the feed', async () => {
    // A pinned post comes first, whatever its age. Reposts carry someone else's account.
    const posts = await answer([row(1), row(20, { did: 'did:plc:other' }), { odd: true }, row(12), row(15, { labels: ['graphic-media'] }), row(14, { text: '', embed: 'app.bsky.embed.images' })]);
    expect(posts).toMatchObject([{ text: '', has: 'photo' }, { text: 'Post 12', has: undefined }]);
  });

  it('respects someone who hides posts from people who are not signed in', async () => {
    expect(await answer([row(1, { authorLabels: ['!no-unauthenticated'] })])).toBe('private');
  });

  it('links to the post', () => expect(postUrl(me, `at://${me}/app.bsky.feed.post/abc`)).toBe('https://bsky.app/profile/did:plc:nora/post/abc'));
});
