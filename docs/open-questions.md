# Open questions

Status as of 2026-11-19, except where a section gives a later date. Spaces facts there come from Vox Pop's `specs/organizations.md` § 5
(checked 2026-11-14) and the [space sync](https://atproto.com/blog/space-sync) post;
"Beta specifics" below has the post-beta check.

## Settled

| # | Question | Answer |
|---|---|---|
| 1 | Kinship vs. Vox Pop's mobile contacts | Kinship **replaces** Vox Pop's contact management. See `apps/mobile/README.md` |
| 2 | Which Spaces model to build against | The 2026-12-01 beta. Live-sync users are on a Bluesky PDS that supports it. Policy choice: decision 0003 |
| 3 | `.vcf` fallback vs. zero PII | A sealed vCard: the issuer's phone encrypts it, the key travels in the URL fragment, the broker serves the ciphertext once. Built (`packages/core/src/sealed-vcf.ts`, `POST /i/:token/vcf`) |
| 4 | Is there a Jetstream for spaces? | Yes, through a sync service using delegated read access. Design: decision 0002 |
| 5 | Decay and impulse formulas | Replaceable algorithms, like Bluesky feeds. Built. Decision 0001 |

## Deferred, by choice

- **Opting out of Kinship's lexicons and spaces.** Someone using Vox Pop who doesn't want their
  contacts in `app.kinship.*` spaces. Not now. Keeping the Dunbar engine and the OS-contacts bridge
  free of any Spaces imports keeps this open: a "local-only" mode would use both without publishing.
- **Remote scoring algorithms.** Decision 0001, last section.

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

Two decisions rest on assumptions these change. Neither has been revised yet:
- **0003, auto bundles.** The scope it hopes for ("change the membership ... and nothing else")
  doesn't exist. The narrowest, `space:app.kinship.space.channel?action=read_self&manage=update`, would
  let the broker read the issuer's phone number or make the space public. The managing-app check it
  called unpublished now is: `com.atproto.managedspace.checkAccess`, service auth from the
  authority, returns `{ read, write }`. The broker would hold no issuer token, but must be up
  whenever a credential is issued.
- **0002, sync service.** An expired registration still gets one reliably delivered "expired"
  notice at the next update, so rarely edited spaces needn't be kept alive. The phone could
  call `authorizeSpaceSync` itself with Kinship's endpoint in `notify`; Kinship would then turn notices
  into silent pushes and hold no credentials or contact data. Inferred from the spec; try it first.

### Space count
One space per channel plus one per context means a two-bundle grant is perhaps 4–6 spaces per
contact. Across 150 contacts, that's a lot of credentials for the sync service to hold and refresh.
Check per-authority space limits and refresh cost against the 1.5 s QR-to-live target.

### Broker caller auth
Built (`apps/broker/src/auth/`): service-auth JWTs, ES256K and ES256, checked against the
caller's `#atproto` key from PLC or host-level `did:web`, bound to a method by `lxm`, single use by
`jti`. The broker serves its own `/.well-known/did.json`. Still open:
- Its DID (`did:web:kinship.app` in `wrangler.jsonc`) follows the naming decision.
- Check after 2026-12-01 that the Bluesky PDS issues `getServiceAuth` tokens for a non-XRPC
  `lxm` like `app.kinship.broker.createInvite` under an OAuth `rpc:` scope. If it insists on
  methods a lexicon defines, publish procedure lexicons for the five broker methods.
- Only `Multikey` verification methods are read. Legacy `EcdsaSecp256k1VerificationKey2019`
  documents are refused, not half-supported.

### Vault key recovery
A recovery phrase as the floor. Passkey PRF wrapping needs PRF support from both platforms' passkey
providers.

### Sealed vCard on React Native
`sealVcf` uses WebCrypto, which Hermes lacks. It needs `react-native-quick-crypto`, which Vox
Pop's mobile app would take on as a dependency.
