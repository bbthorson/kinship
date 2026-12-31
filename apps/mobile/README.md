# Kinship for Android

A contacts app for the contacts already on your phone (decision 0004). Browse, search, call, message, email and
map them, add or edit them (decision 0011), and merge duplicates (0012). Kinship adds rings, a log of when you last talked and what to
ask next time, kept encrypted on the phone with a backup file (decision 0005). It asks for permission to read
and change contacts, and changes them only when you save an edit or tap Merge. Contacts are never uploaded. The app talks to
the internet only for the optional Bluesky sign-in and account look-ups (decision 0007), including whether a
linked person takes messages on Germ.

```bash
npm run android -w @kinship/mobile   # needs the Android SDK and a phone or emulator
npm run bundle -w @kinship/mobile    # JavaScript only, as CI does
```

`expo-contacts` is native code, so use a build made with `npm run android`, not Expo Go. The `android/` folder is
generated from `app.json`; don't edit it.

To get an installable APK without the Android SDK, build it on Expo's servers (this uploads the code):
`npx eas-cli build --platform android --profile preview`, from this folder. After any `eas` command, check
that it didn't change `app.json`.

- `src/contacts/`: reading, validating, searching, grouping and editing. `form.ts` decides what a save writes, and `merge.ts` which contacts look like one person. Only
  `native.ts` (reading), `writer.ts` (changing), `permission.ts` and `provider.tsx` touch the phone, so the rest is
  tested without one.
- `modules/contact-store/`: the Android code that saves. Its tests need an emulator **without real contacts**:
  `./gradlew :contact-store:connectedDebugAndroidTest`, from the generated `android/` folder.
- `src/journal/`: what Kinship itself stores. `journal.ts` (rings, talks, suggestions), `match.ts` (finding
  people again), `store.ts` (SQL), `session.ts` (what's saved, and the queue every change goes through) and the
  `*-actions.ts` files (what the app can do, by subject) are tested without a phone; `db.ts`, `backup-file.ts` and
  `provider.tsx` touch it.
- `src/journal/setup.ts`: what can be logged, ring names, and who gets suggested, how often and how. Start here to
  change how Kinship behaves (decision 0006).
- `src/accounts/`: signing in, looking up accounts and pairing them with contacts. `api.ts`, `pair.ts` and
  `sources.ts` are tested without a phone; `oauth.ts` and `provider.tsx` touch it.
- `src/spaces/`: Spaces client, shared Bouncer XRPC client (`@phonicfactory/bouncer-client`), cards received from other people (`received-cards.ts`, in their own encrypted file), push token registration (`registerDevice`/`unregisterDevice`), and background wake sync (`listChanges`/`ackChanges`). `bouncer-client.ts`, `received-cards.ts`, `sync-engine.ts`, `push.ts`, and `background-wake.ts` are tested without a phone; `push-native.ts`, `received-native.ts` and `provider.tsx` wire `expo-notifications` and `expo-task-manager`. EAS/FCM builds need Firebase Android credentials (`google-services.json` supplied via EAS secret / FCM v1 key configured in EAS).
- `src/messaging/`: which app Message opens. Add one in `channels.ts` (decision 0008).
- `src/ui/welcome.tsx`: the first run (decision 0009). It shows until the `welcomed` setting is saved, and never to
  someone who already has saved people. The splash is `assets/splash.svg`; export it to `splash.png` after a change.
- `src/app/`: home (the next birthdays and other dates, favorites, who to say hello to), everyone (search and
  A–Z), a contact, Bluesky accounts, and backup. `src/ui/`: shared pieces.

`expo-contacts` fails a whole request if one contact has a date in an unusual format. So dates are always read
separately, through `read-around.ts`, which skips only the contacts responsible.

React and a few native libraries are pinned by `overrides` in the root `package.json` to the versions Expo
expects. Update them together with `expo`.

## Talking to spaces

Live sharing is unfinished and off. `EXPO_PUBLIC_SPACES=1 npm run android -w @kinship/mobile` builds with it on. Bouncer
will still refuse calls until its scopes are in `apps/site/src/oauth-client-metadata.json` (listed in `src/spaces/config.ts`).

Use `@atproto/lex-space` and `@phonicfactory/bouncer-client` (`https://bouncer.phonicfactory.com`).

- **Create** each channel and context space with `managedspace.policy`, `managingApp` =
  `did:web:bouncer.phonicfactory.com#bouncer` (decision 0003).
- **Subscribe** to a contact's spaces: `bouncer.watchSpaces` with this install's random device id, then open
  each space with the returned endpoint and token as its `notifyRegistrationProvider` (decision 0002).
- **Update** on a push or on app open: `bouncer.listChanges`, pull each space, save what
  came back, and only then `bouncer.ackChanges` with the items exactly as listed. Bouncer forgets a change once it's acked.
- **Revoke** with `bouncer.revoke`. No PDS call is needed. The other person can keep reading for
  about 10 minutes, so don't say "immediately".
- **List who has access** with `bouncer.listAllowlist` (optional `space` / `did` filter, paginated in
  pages of up to 100 via `cursor`) for a "who can see this" screen and migrating a space to `memberspace`.
- **`SpaceNotFound`** on a contact's space means it was revoked or deleted: stop updating that contact.

## Adopting the packages in Vox Pop

Still possible, no longer first:

| From here | Replaces in Vox Pop's `apps/mobile` |
|---|---|
| `@kinship/dunbar` (rings, garden walk, algorithm catalogue) | the CRM's score / cadence / lifecycle |
| Sealed vault records (`app.kinship.vault.contact`) | CRM notes, tags and labels held by the BFF (`/api/v1/people/*`, `crm_enrichment_mirror`) |
| Channel/context spaces + the broker | nothing yet: contacts are device-only today |
| Shadow contacts (`sourceOfTruth = 'native'`) | the existing `expo-contacts` import |
