# Open questions

Status as of 2026-11-19, except where a section gives a later date. Spaces facts there come from
Vox Pop's `specs/organizations.md` § 5 (checked 2026-11-14) and the [space sync](https://atproto.com/blog/space-sync) post;
"Beta specifics" below has the post-beta check.

## Settled

| # | Question | Answer |
|---|---|---|
| 1 | Kinship vs. Vox Pop's mobile contacts | A standalone Android app comes first (decision 0004). Vox Pop can adopt the packages later |
| 2 | Which Spaces model to build against | The 2026-12-01 beta. Live-sync users are on a Bluesky PDS that supports it. Policy choice: decision 0003 |
| 3 | `.vcf` fallback vs. zero PII | A sealed vCard: the issuer's phone encrypts it, the key travels in the URL fragment, the broker serves the ciphertext once. Built (`packages/core/src/sealed-vcf.ts`, `POST /i/:token/vcf`) |
| 4 | Is there a Jetstream for spaces? | Yes, but Kinship doesn't need it: phones register for change notices and the broker relays them. Decision 0002 |
| 5 | Decay and impulse formulas | Replaceable algorithms, like Bluesky feeds. Built. Decision 0001 |

## Deferred, by choice

- **Opting out of Kinship's lexicons and spaces.** Someone using Vox Pop who doesn't want their
  contacts in `app.kinship.*` spaces. Not now. Keeping the Dunbar engine and the OS-contacts bridge
  free of any Spaces imports keeps this open: a "local-only" mode would use both without publishing.
- **Remote scoring algorithms.** Decision 0001, last section.
- **Atmospheric groups** (the `opensocial.group` proposal). Read in atproto.com's introduction on 2026-12-25, not in the
  spec itself: a group is a DID with spaces under it, one of them holding the members and roles. Joining takes a record from
  both sides, and an app adds its own space under the same DID. Grain uses an early revision. It could later be a source for a
  label's people, or a place to share a card with a whole club. A label (decision 0010) stays private and never becomes a group
  by itself. Look again with live sharing, and read the spec first.
- **Whether the garden's numbers are right.** Rhythms, resting and growth are guesses. Decision 0010, last section.

## Open

### Naming
Undecided, and this may become a Vox Pop feature rather than its own brand. `app.kinship.*` and
"Kinship" are **working names**. Lexicon ids are permanent once published, so the namespace must be
decided before Phase 1 publishes anything. If this becomes part of Vox Pop, the natural namespace
is `audio.voxpop.contact.*` under the domain Vox Pop already holds. Until then, code refers to
NSIDs only through `packages/core/src/nsid.ts`, so a rename touches that file and the lexicon JSON.

### Beta specifics, checked 2026-12-25
Read from the source, not tested against a live PDS:
[Bulletin](https://github.com/bluesky-social/bulletin) at `d2988c4` (Bluesky's example app),
[proposal 0016](https://github.com/bluesky-social/proposals/tree/main/0016-permissioned-data) and
`bluesky-social/atproto` at `6470e09`.

- **Space URI:** `at:space/<authority>/<type>/<skey>`; a record adds `/<author>/<collection>/<rkey>`.
- **Space-type lexicon:** `defs.main` is `{ "type": "space", "key", "title", "description", "collections" }`.
  `lexicons/README.md` was waiting for this.
- **100 members is per call** (`putMembers`, `removeMembers`). No per-space limit is stated.
- **Lifetimes:** delegation token 60 s, single use. Space credential 10 min by default, 60 max. A
  removed member can therefore keep reading for about 10 minutes, unless the host sends
  `notifyCredentialsRevoked`, which is optional.
- **Sync:** `com.atproto.space.authorizeSpaceSync` returns the credential and can register a notify
  endpoint; `notifySpaceUpdate` reports revisions, never record data; `listWriters` takes the last
  space revision (a TID) as its cursor, good for 72 hours.
- **Membership scope:** `manage=update` allows `putMembers` / `removeMembers`, but also `updateSpace`
  (which can set `publicRead`) and `removeWriter`. A scope always carries an `action` too, and the
  narrowest, `read_self`, reads the issuer's own records.

- **Refusals look like absence:** a PDS answers a recipient without access `SpaceNotFound`.
- **Expired registrations** get one notice at the next update, retried for at least 72 hours.

Decisions 0002 and 0003 were revised on these facts. 0002 lists what to try on a live PDS first.

### Space count
Mostly settled by decision 0002: a quiet space costs nothing, because registrations are left to lapse.
Still to measure: the first subscribe, which is 4–6 `authorizeSpaceSync` calls for a two-bundle grant,
against the 1.5 s QR-to-live target. No per-account limit on spaces is stated.

### Broker caller auth
Built (`apps/broker/src/auth/`): service-auth JWTs, ES256K and ES256, checked against the
caller's `#atproto` key from PLC or host-level `did:web`, bound to a method by `lxm`, single use by
`jti`. The broker serves its own `/.well-known/did.json`. Still open:
- Its DID (`did:web:kinship.app` in `wrangler.jsonc`) follows the naming decision.
- The reference PDS's `getServiceAuth` has no check that a lexicon defines the `lxm` (read
  2026-12-25), so `app.kinship.broker.*` should work. Confirm on a live PDS.
- Only `Multikey` verification methods are read. Legacy `EcdsaSecp256k1VerificationKey2019`
  documents are refused, not half-supported.

### Find Friends from another app
Read from Bluesky's source and lexicons on 2026-12-25, decision 0007. `bsky.social` accepted a pushed
authorization request for our client and `rpc:app.bsky.contact.getMatches`. Still to confirm with a real account:
- That `getMatches` answers an app other than Bluesky's own.
- Whether people you already follow are left out of it. They are left out of `matchesCount`.

### Vault key recovery
Backup files use a generated 24-character recovery code (decision 0005). Whether the synced vault uses the
same code is still open. A recovery phrase as the floor. Passkey PRF wrapping needs PRF support from both platforms' passkey
providers.

### Sealed vCard on React Native
`sealVcf` uses WebCrypto, which Hermes lacks. It needs `react-native-quick-crypto`, which Vox
Pop's mobile app would take on as a dependency.
