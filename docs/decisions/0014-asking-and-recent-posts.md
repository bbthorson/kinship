# 0014: "Did you talk?", recent posts and new matches

Status: on trial (2026-12-26). Each is separate and can be removed without touching the others.

## "Did you talk?"

After a call or message started from Kinship, it asks once on coming back. One tap logs the talk at the time it started.

- Only for people in a ring, so a call to the dentist never brings it up.
- Not if they came back within 10 seconds (it didn't happen), after 12 hours, or if a talk was already logged since.
- Kinship doesn't read the call log, messages or notifications. It only knows which button was pressed here.
- "Stop asking" is on the question itself, and in Settings.

It's all in `src/follow-up/`. To remove it: that folder, its provider in `_layout.tsx`, `note` in the messaging provider,
and `useCall`.

## Recent posts

A linked person's page shows up to two of their newest posts, for something to talk about.

- Asked for only when that page opens, never in the background, and off in Settings. Bluesky's servers see that this
  phone asked for that account's posts, but not who's asking: no sign-in is sent.
- Only their own posts: no replies or reposts, and none with a content label.
- Someone who asks apps not to show their posts to signed-out people (`!no-unauthenticated`) is respected.
- Text only. Pictures aren't loaded.

Checked against the live service on 2026-12-26: `app.bsky.feed.getAuthorFeed` with `posts_no_replies` still includes
reposts, so posts are kept only if the author is the linked account.

It's in `src/ui/recent-posts.tsx` and `recentPosts` in `src/accounts/api.ts`.

## New matches

If signed in, home says how many people Find Friends matched since the Bluesky screen was last opened. It asks at most
every 12 hours while the app is open, reads only what Bluesky already has, and uploads nothing (decision 0007). It's in
`src/accounts/use-new-matches.ts`.
