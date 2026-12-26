import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { type Post, postUrl, recentPosts } from '../accounts/api';
import { capitalize } from '../contacts/format';
import { describeWhen } from '../journal/journal';
import { useJournal } from '../journal/provider';
import { openUrl } from './button';
import { Text } from './text';
import { useTheme } from './theme';

const SHOWN = 2;
const FRESH_MS = 10 * 60_000;
/** Kept while the app is open, so a page that reloads doesn't ask again. */
const asked = new Map<string, { at: number; posts: ReturnType<typeof recentPosts> }>();

function ask(did: string): ReturnType<typeof recentPosts> {
  const before = asked.get(did);
  if (before && Date.now() - before.at < FRESH_MS) return before.posts;
  const posts = recentPosts(did, SHOWN);
  asked.set(did, { at: Date.now(), posts });
  posts.catch(() => asked.delete(did));
  return posts;
}

const ONLY: Record<NonNullable<Post['has']>, string> = { photo: 'Shared a photo', video: 'Shared a video', link: 'Shared a link' };

/** What someone posted lately, for something to talk about. Asked for only when their page is open. */
export function RecentPosts({ did, name }: { did: string; name: string }) {
  const t = useTheme();
  const { state } = useJournal();
  const on = state.status === 'ready' && state.prefs.showPosts;
  const [posts, setPosts] = useState<Post[] | 'private' | 'failed'>();
  useEffect(() => {
    setPosts(undefined);
    if (!on) return;
    let current = true;
    ask(did).then(
      (p) => current && setPosts(p),
      () => current && setPosts('failed'),
    );
    return () => {
      current = false;
    };
  }, [did, on]);

  if (!on || posts === undefined) return null;
  const quiet = (text: string) => <Text style={{ color: t.muted, fontSize: 15, lineHeight: 21 }}>{text}</Text>;
  if (posts === 'failed') return quiet("Couldn't load their posts.");
  if (posts === 'private') return quiet('They only show posts to people signed in to Bluesky. Open their profile to see them.');
  if (posts.length === 0) return quiet('No posts of their own lately.');
  return posts.map((p) => (
    <Pressable
      key={p.uri}
      accessibilityRole="link"
      accessibilityHint={`Opens ${name}'s post on Bluesky`}
      onPress={() => void openUrl(postUrl(did, p.uri))}
      style={({ pressed }) => ({ borderRadius: 16, backgroundColor: t.background, padding: 14, gap: 4, opacity: pressed ? 0.75 : 1 })}
    >
      <Text numberOfLines={4} style={{ lineHeight: 23 }}>{p.text || (p.has ? ONLY[p.has] : '')}</Text>
      <Text style={{ color: t.muted, fontSize: 14 }}>{[capitalize(describeWhen(p.at, Date.now())), p.text && p.has ? `with a ${p.has}` : ''].filter(Boolean).join(', ')}</Text>
    </Pressable>
  ));
}
