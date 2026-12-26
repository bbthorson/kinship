# 0007: Optional sign-in, and linking contacts to accounts

Status: accepted (2026-12-25).

Live sharing (step 5 of decision 0004) works between AT Protocol accounts, and contacts have phone numbers.
Something has to say which contact is which account.

## Decision

- **Sign-in is optional.** Everything else works without it, including linking a contact by handle.
- **The user confirms every link.** Kinship suggests, on the phone, by comparing names. It never links by itself
  and never guesses between two contacts with the same name.
- **No contacts are uploaded.** Kinship reads the matches Bluesky's Find Friends already made
  (`app.bsky.contact.getMatches`) and the public list of who the user follows. The matches don't say which phone
  number they came from, so some need the user to pick the contact.
- **The least permission.** The only scope besides `atproto` is `rpc:app.bsky.contact.getMatches`, for Bluesky's
  AppView. It can't post, follow or change anything.
- **Places to look are replaceable** (`apps/mobile/src/accounts/sources.ts`), like suggestions in decision 0006.
  Find Friends is Bluesky's own service, not part of the protocol, and could close to other apps.
- A link is `account: { did, handle }` on `VaultContact`, so it's encrypted and backed up with the rest. The DID
  is what counts. The handle is for display and can go stale.

## Not done: uploading numbers

`importContacts` would find more people, but needs the user's number verified again and sends phone numbers to
Bluesky. It takes 1,000 numbers per call. If it's ever added, it's a separate opt-in, for chosen people only.

## The app's identity

An AT Protocol app is identified by a public metadata file. Ours is
`https://kinship.voxpop.audio/oauth-client-metadata.json`, served by `apps/site`, and the app reads the same file
from the repository. Deploy the site before releasing an app that changes it. Moving to another address changes
the app's identity: a new build with a new link scheme, and signing in again.

## Consequences

- `@atproto/oauth-client-expo` keeps the sign-in tokens in the app's private storage without Kinship's own
  encryption. Android keeps other apps out, and the token can only read matches. Revisit before asking for more.
- Bluesky learns which handles the user looks up and that this phone asked for a public follows list.
