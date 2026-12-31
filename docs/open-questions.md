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
| 6 | Push delivery architecture | Pluggable provider interface shaped like direct FCM/APNs (so self-hosters can swap providers), using Expo Push API for Kinship's own broker deployment (2026-12-27) |

## Deferred, by choice

- **Opting out of Kinship's lexicons and spaces.** Someone using Vox Pop who doesn't want their
  contacts in `app.kinship.*` spaces. Not now. Keeping the Dunbar engine and the OS-contacts bridge
  free of any Spaces imports keeps this open: a "local-only" mode would use both without publishing.
- **Remote scoring algorithms.** Decision 0001, last section.
- **Atmospheric groups** (the `org.atgrp` spec at `atmospheregroups.org`, formerly `opensocial.group`).
  Reviewed the `atmospheregroups.org` beta spec and `bluesky-social/group-host` on 2026-12-27: a group is its own DID
  with `org.atgrp.meta/self` and `org.atgrp.members/self` spaces governed by `org.atgrp.policy`, plus modality spaces.
  The Model B+ topology (personal Channel/Context spaces + pointer-only `app.kinship.space.directory` space), iOS
  companion sync, scoped web join/admin app, and phased invite-only Quiet PDS are sketched in
  [`decisions/0015-atmosphere-groups-and-web.md`](decisions/0015-atmosphere-groups-and-web.md) (strategy context in
  [`strategy.md`](strategy.md)). Implementation waits on naming, live Spaces validation, and stable Spaces support in
  `@atproto/pds` and `org.atgrp`. A private label (decision 0010) stays private and never becomes a group by itself.
- **Group cohesion / health pulse metrics.** Deferred until core live sharing and group directory workflows are further
  along. Constraints (privacy hard line, small-group de-anonymization, directory hygiene vs. cross-app activity) are
  in [`strategy.md`](strategy.md) § 6 and [`decisions/0015-atmosphere-groups-and-web.md`](decisions/0015-atmosphere-groups-and-web.md).
- **Whether the garden's numbers are right.** Rhythms, resting and growth are guesses. Decision 0010, last section.

## Open

### Naming
It's its own brand, not a Vox Pop feature (decided 2026-12-25, [`brand.md`](brand.md)), but the name is undecided:
`app.kinship.*` and "Kinship" are **working names**. Lexicon ids are permanent once published, so the namespace must be
decided before Phase 1 publishes anything. Until then, code refers to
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
Measured locally in `tools/spaces-bench` (2026-12-27, `@atproto/pds@0.7.3` + `apps/broker` `MemoryStore`):
- **2-bundle (5-space) first subscribe:** `372.5 ms` sequential, `309.1 ms` concurrent (`C = 5`) locally — well under the 1.5 s target (projects to ~500–650 ms on LTE at `C = 5`).
- **Model B+ `M × K` (`K = 3`) cold join across 2 PDSes:** at `C = 10`, `M = 25` (75 spaces) `4.3 s` (`1.8 s` WAN 60 ms / `2.7 s` LTE 100 ms); `M = 50` (150 spaces) `8.6 s` (`3.3 s` / `5.1 s`); `M = 100` (300 spaces) `16.5 s` (`6.6 s` / `10.2 s`, or `2.6 s` / `4.1 s` at `C = 25`); `M = 250` (750 spaces) `41.5 s` (`16.5 s` / `25.5 s`). First 10 contacts finished in ~1.7 s locally across all `M` at `C = 10`; single-space CPU cost (`C = 1`) was `58.7 ms` p50 / `66.1 ms` p95 (broker `checkAccess` `2.2–2.7 ms` p50).
- **Per-space notify registrations:** no hard-coded cap in `@atproto/pds@0.7.3`; `N = 500` watches succeeded with `576.3 ms` active fan-out and `612.3 ms` lapsed `registrationExpired` fan-out.
- **Note for mainnet:** live `morel.us-east.host.bsky.network` advertises `x-ratelimit-limit: 1200, 1200;w=60`. Groups with `M ≤ 100` pass comfortably under Model B+ with lazy/concurrent sync; larger single-PDS clubs (`M = 250+`) should throttle background sync or consider a group-level change relay / Model A ([`groups-v1.md`](groups-v1.md) § 6).

### PDS CORS for browser-direct space reads
Verified (2026-12-27):
- Local `@atproto/pds@0.7.3` (`tools/spaces-bench`): `OPTIONS` returns `204` with `access-control-allow-origin: *` allowing `authorization, atproto-space-audience, signature, signature-input, accept-signature`, and `GET com.atproto.space.getRecord` returns `access-control-expose-headers: atproto-space-record, signature-input, signature` (MAC verified).
- Live `morel.us-east.host.bsky.network`: `OPTIONS` returns `204` with `access-control-allow-origin: *` mirroring those 5 request headers. Browser-direct space reads in `apps/web` are viable without a PII-handling BFF proxy ([`groups-v1.md`](groups-v1.md) § 4, § 6).

### Broker caller auth
*Kinship's own broker was replaced by the shared Bouncer service on 2026-12-30 (`38f8bb6`). `apps/broker`, `tools/spaces-bench`
and the `app.kinship.broker.*` names below are in git history, and these checks haven't been repeated against Bouncer.*

Built (`apps/broker/src/auth/`): service-auth JWTs, ES256K and ES256, checked against the
caller's `#atproto` key from PLC or host-level `did:web`, bound to a method by `lxm`, single use by
`jti`. The broker serves its own `/.well-known/did.json`. Still open:
- Repeating the live checks below against Bouncer, whose DID (`did:web:bouncer.phonicfactory.com`) no longer depends on Kinship's name.
- Verified against local `@atproto/pds@0.7.3` (2026-12-27, `tools/spaces-bench`): `getServiceAuth` accepts custom `lxm = app.kinship.broker.*` with `aud = <brokerDid>`, and `apps/broker` accepts the resulting JWTs. Real PDS `atproto-proxy: <brokerDid>#kinship_broker` works for both `GET` (`listAllowlist`) and `POST` (`registerDevice`, `watchSpaces`, `ackChanges`, `unregisterDevice`), and `@atproto/lex-space@0.2.0` (`createSpace`, `putRecord`, `openSpace` with `notifyRegistrationProvider`, and MAC-verified `getRecord`) passes end-to-end. Adding `rpc:app.kinship.broker.*` and Spaces scopes to `apps/site/src/oauth-client-metadata.json` is intentionally deferred until the site and broker deploy together (decision 0007; listed in `apps/mobile/src/spaces/config.ts`).
- Verified live on Bluesky mainnet (2026-12-28, cross-PDS `shiitake.us-east` ↔ `phellinus.us-west` over OAuth DPoP): direct `getServiceAuth` with custom `lxm = app.kinship.broker.listAllowlist` was accepted (`200`, verified via live PLC); live PDS `atproto-proxy` (`#kinship_broker`) worked for both `GET` (`listAllowlist`) and `POST` (`registerDevice`, `createInvite`, `redeemInvite`, `watchSpaces`, `ackChanges`, `revoke`, `unregisterDevice`); and `bsky.social` granted `space:` OAuth scopes with explicit `collection=` without published `_lexicon.space.*` DNS TXT records.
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
