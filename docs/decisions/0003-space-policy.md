# 0003: Channel and context spaces are managed spaces, and the broker decides access

Status: accepted (2026-11-19, revised 2026-12-25, verified live on Bluesky mainnet 2026-12-28 via `0002-space-sync.md`). Built in the broker, including composable `pair` and `ring` policies for sibling apps without exposing PII.

> "The broker" here is now the shared Bouncer service (`https://bouncer.phonicfactory.com`). Kinship's own `apps/broker`,
> and the `tools/spaces-bench` harness, were removed on 2026-12-30 (`38f8bb6`) and are in git history. The "Verified"
> sections below are what was measured against that broker, under its old `app.kinship.broker.*` names. They haven't been
> repeated against Bouncer.

| Space | Policy |
|---|---|
| Vault (`skey: self`) | `com.atproto.personalspace.policy` |
| Channel, context | `com.atproto.managedspace.policy`, `managingApp: <broker DID>#bouncer` |

The first version chose member spaces, for two reasons that no longer hold:

- *"The managing-app access check isn't published."* It is now: `com.atproto.managedspace.checkAccess`.
- *"The broker can hold a token that changes membership and nothing else."* No such scope exists.
  `putMembers` needs `manage=update`, which also allows `updateSpace` (including `publicRead`), and every
  scope carries at least `read_self`, which reads the issuer's own records: the phone number itself.

## How it works

The issuer's phone creates each space with the broker as managing app. When a recipient asks the
issuer's PDS for a credential, the PDS calls the broker's `checkAccess` with service auth from the
issuer. The broker answers `read` from its allowlist, and `write: false`, because only the issuer writes
to these spaces and the PDS never asks about the issuer.

- **Auto bundles** work while the issuer's phone is off: redeeming adds the allowlist row.
- **Manual bundles** add the same row when the issuer approves.
- **Revocation** deletes the row. The recipient's current credential still works until it expires, 10
  minutes by default and 60 at most, so UI copy shouldn't promise an instant cut-off. After that the PDS
  tells them `SpaceNotFound`, which the client should read as "no longer shared".

Revoking also stops that person redeeming any earlier auto link that includes a revoked space. A link made
afterwards works, since the issuer chose to share again, and a manual link still asks the issuer.

- **Listing access** uses `GET /xrpc/com.phonicfactory.bouncer.listAllowlist`, scoped to the
  authenticated issuer. Optional `space` and `did` query parameters filter the list; results are
  ordered by `(spaceRef, did)` and cursor-paginated up to 100 entries per page (matching
  `com.atproto.memberspace.putMembers`).

All channel and context spaces use this one policy, because a space can belong to an auto and a manual
bundle at once.

## What it costs

- **The broker must be up when a credential is issued.** If it's down, recipients keep the data they
  have and can't refresh. Registrations survive the outage (decision 0002).
- **A compromised broker could grant itself access** to any channel or context space, and so read
  contact details. Its database alone still reveals none, but the PRD's "a broker breach leaks no
  numbers" now holds only for stolen data, not for control of the running service or its domain. The
  vault is unaffected: it's a personal space, and encrypted.
- **The broker's DID is written into every space.** Changing it means an `updateSpace` per space from
  each issuer's phone, so settle the name first (`docs/open-questions.md` § Naming).

## Alternative: member spaces, changed only by the phone

The broker would have no power to grant access. The price is that auto bundles wait until the issuer's
phone wakes up, which breaks the 5-second handshake (Journey A). It stays available per space: the phone
can switch a space to `memberspace` and add its members, and existing links keep the same space ref.

## Still open

- Listing the allowlist (`GET /xrpc/com.phonicfactory.bouncer.listAllowlist`) is built in the broker; the phone still needs the
  "who can see this" screen and the `memberspace` migration flow once it talks to Spaces.

## Verified 2026-12-27 (`tools/spaces-bench`)

Verified end-to-end against real local `@atproto/pds@0.7.3` instances and `apps/broker` (`MemoryStore`, local PLC):

- `com.atproto.managedspace.checkAccess` called by `@atproto/pds` with authority service auth (`iss` = issuer DID,
  `aud` = `<brokerDid>#kinship_broker`, `lxm = com.atproto.managedspace.checkAccess`) is accepted by `apps/broker`.
- `POST /xrpc/app.kinship.broker.revoke` causes subsequent `authorizeSpaceSync` calls to fail with `SpaceNotFound` (`400`) and
  immediately removes the denied active notify registration on the PDS.
- Verified live on Bluesky mainnet (2026-12-28) against `apps/broker` deployed temporarily on Cloudflare Workers + D1 (`shiitake.us-east` ↔ `phellinus.us-west`, see `0002-space-sync.md` for full details): `checkAccess` (`200`), revocation → `400 SpaceNotFound`, and post-revoke notice cleanup all passed.
- Kinship itself sends no ring lists (removed 2026-12-31): the app tells people only they can see their rings, so sharing them
  would have to be a choice. Sibling apps can also register composable `pair` (`peerDid`) or `ring` (`support` / `sympathy` / `affinity` / `clan`) policies via `putSpacePolicy` / `deleteSpacePolicy` / `listSpacePolicies` and `syncRingMembers`, evaluated by `com.atproto.managedspace.checkAccess` without exposing contact names, notes, or PII.
