# Atmosphere Groups & Scoped Web — v1 Design Spec

Status: draft design (2026-12-27). Nothing here is built yet. "Kinship" and `app.kinship.*` are working names
([`open-questions.md`](open-questions.md) § Naming). Implementation is gated on settling the namespace/broker DID,
live-PDS verification of 1-on-1 Spaces ([`decisions/0002-space-sync.md`](decisions/0002-space-sync.md),
[`decisions/0003-space-policy.md`](decisions/0003-space-policy.md)), the Model B+ scaling benchmark below, and stable
Spaces support in `@atproto/pds` and `org.atgrp`.

> "The broker" is the shared Bouncer service, so its tables, methods and access checks would be built in that repo. The
> benchmark in § 6 was run against Kinship's former `apps/broker`, with a harness that's now only in git history (before
> `38f8bb6`).

Architectural rationale lives in [`decisions/0015-atmosphere-groups-and-web.md`](decisions/0015-atmosphere-groups-and-web.md)
and business context in [`strategy.md`](strategy.md).

---

## 1. System boundaries

Four surfaces keep personal vault encryption, zero-PII brokering, static marketing, and group admin cleanly separated:

| Surface | Runtime | Owns | Explicitly does NOT own |
| --- | --- | --- | --- |
| **`apps/site`** (existing) | Static Cloudflare Worker | Marketing page, waitlist, `/privacy`, and mobile `/oauth-client-metadata.json` | Authenticated sessions, billing, group state, or contact cards |
| **Bouncer** (existing shared service, its own repo, extended) | Cloudflare Worker + D1 | Zero-PII access control: DIDs, opaque space refs, role slugs, hashed invite tokens, watches, and encrypted/scoped group session refs. Evaluates `com.atproto.managedspace.checkAccess` locally against D1 with zero external network calls on the hot path | Phone numbers, emails, addresses, notes, or decrypted directory records |
| **`apps/web`** (new, separate origin e.g. `groups.<domain>`) | Cloudflare Worker + Hono | Confidential ATProto OAuth client (`private_key_jwt` + DPoP + `HttpOnly` session cookie); group admin console, billing, turnkey `group-host` management, zero-install `/join/:token`, limited Channel/Context card authoring, read-only web directory view, and `.vcf` snapshot download | Mobile E2EE Private Vault (`space:app.kinship.space.vault` is **never** requested), private notes, rings, grounds, or talk log |
| **Managed hosts** (optional convenience, separate from broker) | [`bluesky-social/group-host`](https://github.com/bluesky-social/group-host) (Rust) and, in Phase B, invite-only `@atproto/pds` ("Quiet PDS") | Turnkey club spin-up (group DIDs, wildcard/custom handles, backups, steward PLC recovery keys) and Phase B email/passkey personal accounts gated strictly to valid active group invites | Proprietary lock-in: `apps/web` and Bouncer work identically with any external `org.atgrp` host |

*Naming rule:* Do **not** call `apps/web` `entryway`. In AT Protocol (`bsky.social`, `atproto-entryway`), Entryway specifically means an account service and OAuth authorization server fronting a PDS fleet.

*OAuth trust boundary:* Because `apps/web` never requests `space:app.kinship.space.vault`, the AT Protocol OAuth consent screen itself proves the web app cannot access a member's encrypted personal vault.

---

## 2. Draft lexicons & `@kinship/core` contracts

> Do **not** add `.json` files under `lexicons/` until the working name settles ([`open-questions.md`](open-questions.md) § Naming; `packages/core/src/nsid.test.ts` enforces parity between `lexicons/` and `packages/core/src/nsid.ts`).

### Draft space and record types (working NSIDs)

- **`app.kinship.space.directory`** (skey `self`, under `groupDid` with `org.atgrp.policy`):
  - Collections: `["app.kinship.directory.entry", "app.kinship.directory.template"]`.
  - Contains **zero contact PII**. Readable by members (or configured roles) so discovery stays open ATProto and migrates with the group.
- **`app.kinship.directory.entry`** (`key: "literal:self"`, authored by each member in their own PDS repo for the group space):
  - `{ spaceRefs: string[], contextRef?: string, updatedAt: string (datetime) }`.
  - Lists **only** opaque refs shared with the general `member` role. Role-restricted refs (e.g. an emergency contact shared only with `officer`) live in a role-restricted directory space or in broker-side role pointers so regular members cannot enumerate that those extra opaque refs exist.
- **`app.kinship.directory.template`** (`key: "literal:self"`, authored by the group DID):
  - `{ recommendedChannels: [{ kind, label, audienceRole, optional }], verifyIntervalDays?: number }`.
  - Advisory onboarding hint only; never prevents a member from sharing fewer fields.

### Draft `packages/core/src/nsid.ts` additions

- `NSID`: `spaceDirectory`, `directoryEntry`, `directoryTemplate`.
- Bouncer methods (in `@phonicfactory/bouncer-shared`, not here): `connectGroup`, `disconnectGroup`, `grantGroup`, `revokeGroup`, `listGroupGrants`, `listRolePointers`, `createGroupInvite`, `redeemGroupInvite`.

### Grant Ledger extension (`packages/core/src/grant-ledger.ts`)

Extend [`GrantEntry`](../packages/core/src/grant-ledger.ts) (or add a companion `GroupGrantEntry`) to track `(groupDid, role?)` audiences alongside `targetDidHash`:

- Leaving or unsharing a group removes the group audience from reference counting.
- A personal Channel space is revoked for a given audience only when no remaining bundle or active group grant still covers it—so close friends from a club keep direct 1-on-1 access when someone leaves the club.
- Private labels (`grounds`, [`decisions/0010-two-axes.md`](decisions/0010-two-axes.md)) remain completely separate and never generate group grants automatically.

---

## 3. Broker data model & access-check semantics

### Draft migration: a Bouncer migration

All tables remain strictly zero contact PII and Zod-validated on every read per `CLAUDE.md`:

```sql
CREATE TABLE groups (
  group_did    TEXT PRIMARY KEY,
  group_host   TEXT NOT NULL,
  session_ref  TEXT NOT NULL,
  members_rev  TEXT,
  synced_at    INTEGER NOT NULL,
  status       TEXT NOT NULL CHECK (status IN ('active', 'disconnected'))
);

CREATE TABLE group_members (
  group_did   TEXT NOT NULL,
  member_did  TEXT NOT NULL,
  role_id     TEXT NOT NULL,
  PRIMARY KEY (group_did, member_did, role_id)
);
CREATE INDEX idx_group_members_member ON group_members (member_did, group_did);

CREATE TABLE group_grants (
  issuer_did     TEXT NOT NULL,
  space_ref      TEXT NOT NULL,
  group_did      TEXT NOT NULL,
  required_role  TEXT NOT NULL, -- '*' for any confirmed member role, or a role slug e.g. 'officer'
  granted_at     INTEGER NOT NULL,
  PRIMARY KEY (issuer_did, space_ref, group_did, required_role)
);
CREATE INDEX idx_group_grants_issuer_space ON group_grants (issuer_did, space_ref);

CREATE TABLE group_invites (
  token_hash     TEXT PRIMARY KEY,
  group_did      TEXT NOT NULL,
  issuer_did     TEXT NOT NULL,
  target_roles   TEXT NOT NULL, -- JSON array of role slugs
  max_uses       INTEGER NOT NULL,
  uses           INTEGER NOT NULL DEFAULT 0,
  approval_mode  TEXT NOT NULL CHECK (approval_mode IN ('auto', 'manual')),
  created_at     INTEGER NOT NULL,
  expires_at     INTEGER NOT NULL
);
```

### Hot-path `com.atproto.managedspace.checkAccess(space, repo)`

1. Evaluate locally in D1 with no outbound network call.
2. Return `{ read: true, write: false }` iff `repo` is defined **and** either:
   - a direct row exists in `allowlist` for `(authority, space, repo)`, **or**
   - a matching `group_grants` row joins an active `groups` row (`status = 'active'`) and a `group_members` row for `(group_did, repo)` where `required_role = '*'` or `group_members.role_id = group_grants.required_role` (with no overriding revocation preventing that grant).
3. **Fail closed on disconnect:** if a group's shared admin OAuth session is revoked or expires, mark `groups.status = 'disconnected'`. Group-granted reads stop minting new credentials immediately (existing credentials expire in 10–60 minutes), while direct 1-on-1 `allowlist` entries continue working unaffected.

### Membership sync & removal

- The broker registers `notifySpaceUpdate` on `org.atgrp.members/self` using the group's shared read-only session.
- A scheduled sweep reconciles any active group whose `synced_at` is older than 15 minutes (catching missed notices).
- When a member leaves or drops a role, the broker deletes the corresponding `group_members` rows and prunes `space_watches` for any `space_ref` no longer covered by `allowlist` or remaining group grants. The next PDS update receives `400` so the PDS drops the watch ([`decisions/0002-space-sync.md`](decisions/0002-space-sync.md)).

### Inspection & escape hatch

- Keep `GET /xrpc/com.phonicfactory.bouncer.listAllowlist` for direct 1-on-1 grants.
- Add `GET /xrpc/com.phonicfactory.bouncer.listGroupGrants` so mobile and web "who can see this" screens and `memberspace` migration flows display both direct and group grants.

---

## 4. Scoped web app (`apps/web`)

### Route map

| Route | Purpose |
| --- | --- |
| `GET /.well-known/oauth-client-metadata.json` | Confidential OAuth client metadata (`private_key_jwt`) |
| `GET /join/:token` | Zero-install group invite preview (group `about` card + advisory template) |
| `POST /join/:token/complete` | Completes join, broker `group_grants` registration, and `app.kinship.directory.entry` write |
| `GET /g/:handle` | Member directory view, self-service Channel/Context editor, `.vcf` snapshot download, leave/unshare actions |
| `GET /admin` | Admin home for connected and turnkey-hosted groups |
| `POST /admin/groups/connect` | Connects an existing `org.atgrp` group via two-sided OAuth |
| `POST /admin/groups/create` | Spins up a group on turnkey managed `group-host` (Milestone 2) |
| `GET /admin/g/:did/invites` | Create/revoke capped group invite links |
| `GET /admin/g/:did/requests` | Approve/deny pending join requests |
| `GET /admin/g/:did/template` | Edit advisory `app.kinship.directory.template` |
| `GET /admin/g/:did/handoff` | Officer-handoff checklist (2+ admins, steward PLC recovery keys) |
| `GET /admin/g/:did/billing` | Group subscription and managed-hosting status (Milestone 2) |

### Three core journeys

1. **Admin connect / spin-up**
   - *Connect existing `org.atgrp` group:* two-sided OAuth grants Kinship a shared read-only session on `org.atgrp.members/self` and creates `app.kinship.space.directory/self` (role-restricted spaces created only if needed).
   - *Turnkey spin-up (Milestone 2):* provisions a group on managed `bluesky-social/group-host` with a custom or host handle, then immediately prompts stewards to add offline PLC recovery keys.

2. **Member `/join/:token` (target ≤ 60 seconds)**
   - *Phase A:* Sign in with an existing ATProto handle (`bsky.social` or any Spaces PDS) requesting only:
     `space:app.kinship.space.channel`, `space:app.kinship.space.context`, `space:org.atgrp.members`, `space:app.kinship.space.directory`, and `rpc:com.phonicfactory.bouncer.grantGroup?aud=<brokerDid>` (never `space:app.kinship.space.vault`).
   - Review the group's `about` card and advisory template; pick existing personal Channel spaces (single source of truth) or create 1–2 atomic Channel spaces on the member's PDS with `managedspace.policy` naming the broker.
   - Submit: writes `org.atgrp.confirmation` (or `org.atgrp.requestJoin`), registers `group_grants` on the broker, and writes the zero-PII `app.kinship.directory.entry` pointer record.
   - Confirmation screen renders the read-only directory plus Android/iOS install links for live OS Contacts sync.
   - *Phase B (Milestone 3, at stable Spaces PDS):* Adds *"New here? Continue with email or passkey"* beside handle sign-in **only** for valid active paid-group invites. Provisions a real `did:plc` on the Quiet PDS (contacts-sized blob quota, e.g. 50 MB, kept free if the group cancels, 1-click migration out for heavy media users) before re-entering the same flow.

3. **Web directory view & self-service controls (`/g/:handle`)**
   - Displays synced member cards in-session without storing contact PII in D1 or application logs.
   - **Transport check (gate #4 below):** prefer **browser-direct PDS reads** using an ephemeral WebCrypto P-256 credential key; if target PDSs reject CORS preflight for `Atproto-Space-Credential`, `Atproto-Space-Audience`, or RFC 9421 `Signature`, use a **stateless BFF pass-through** that streams responses with zero persistence and stripped logs.
   - Members edit their own Channel spaces once (updates every group and 1-on-1 friend), revoke a group grant, or leave the group (`org.atgrp.leaveGroup` + delete pointer + revoke broker grant).

---

## 5. iOS companion sync contract

- Lives inside `apps/mobile` (Expo), reusing `@kinship/core`, `@kinship/dunbar`, and `@kinship/garden`.
- **One-way OS sync only:** pushes live synced ATProto Spaces into a dedicated iOS Contacts group via `expo-contacts` plus iOS 18 `ContactAccessButton` / `presentAccessPicker()` (preserving PRD § 3.2 split ownership—never bidirectional).
- **Zero-PII preservation:** client-side sync eliminates the need for a server-side CardDAV bridge that would decrypt or assemble plaintext contact rosters on Kinship servers.
- **Refresh path:** APNs silent push via Bouncer, backed by `GET /xrpc/com.phonicfactory.bouncer.listChanges` catch-up on app open (same contract as Android, [`decisions/0002-space-sync.md`](decisions/0002-space-sync.md)).

---

## 6. Pre-build live-PDS benchmark harness (ADR 0015 gate #3)

Run locally against `vivarium` + `bluesky-social/group-host`, then against a live Spaces beta PDS before building Milestone 1:

1. **1-on-1 end-to-end:** verify `checkAccess`, `confirmRegistration`, `notifySpaceUpdate`, and the lapsed-registration expiry notice (`0002`, `0003`).
2. **Cold-join fan-out:** measure `authorizeSpaceSync` + record-fetch latency and rate limits for `M = 25, 50, 100, 250` members × `K = 3` spaces, comparing eager fetch vs. lazy background dribble (names/avatars first).
3. **Per-space watch registration limits:** test `50, 100, 250, 500` active/lapsed registrations on a single PDS space.
4. **PDS CORS headers:** verify browser CORS preflight allows `Atproto-Space-Credential`, `Atproto-Space-Audience`, and RFC 9421 `Signature` headers (decides browser-direct vs. stateless BFF reads in `apps/web`).

**Decision threshold:** If `M = 100` hits PDS registration caps or exceeds ~10 s cold-join even with lazy background sync, adopt either:
- a **group-level broker change relay** (one watch per personal Channel space on the broker, fanned out to watching group members' `listChanges` queues), or
- **Model A** (group-owned directory space containing member-published contact records) for large directories (> ~50 members).

### Benchmark results (2026-12-27, `tools/spaces-bench`)

Measured locally against two `@atproto/pds@0.7.3` instances and the real `apps/broker` (`MemoryStore`, local PLC).
All 4 suites passed with **0 errors**:

- **1-on-1 end-to-end:** `getServiceAuth(app.kinship.broker.*)`, auto invite/redeem, 5-space first subscribe (`372.5 ms` seq / `309.1 ms` conc `C = 5`), live `repoWrite` relay + MAC-verified read + ack, lapsed `registrationExpired`, and revocation (`SpaceNotFound` drops active registration; broker `400` on `registrationExpired` drops lapsed registration).
- **Per-space watches:** `N = 500` watches registered with zero errors (`22.7 s` cumulative); `576.3 ms` active fan-out (`broker p50 = 2.2 ms, p95 = 3.3 ms`) and `612.3 ms` lapsed `registrationExpired` fan-out (`broker p50 = 2.4 ms, p95 = 5.4 ms`). No hard-coded cap in `@atproto/pds@0.7.3`.
- **PDS CORS:** local `OPTIONS` (`204`, `allow-origin: *`) + `GET getRecord` (`access-control-expose-headers: atproto-space-record, signature-input, signature`); live `morel.us-east.host.bsky.network` `OPTIONS` (`204`, `allow-origin: *`, mirroring all 5 requested headers).

| `M` | `C` | Spaces (`K = 3`) | Local total | 1st-10 members | Space p50 / p95 | `checkAccess` p50 / p95 | WAN 60 ms | LTE 100 ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 25 | 10 | 75 | 4,310.6 ms | 1,751.6 ms | 563.3 / 614.4 ms | 2.7 / 28.4 ms | 1.8 s | 2.7 s |
| 50 | 10 | 150 | 8,603.7 ms | 1,671.9 ms | 565.1 / 618.5 ms | 2.3 / 37.1 ms | 3.3 s | 5.1 s |
| 100 | 1 | 300 | 17,981.9 ms | 1,808.3 ms | 58.7 / 66.1 ms | 2.3 / 3.2 ms | 66.0 s | 102.0 s |
| 100 | 10 | 300 | 16,530.7 ms | 1,743.0 ms | 544.2 / 595.4 ms | 2.2 / 2.6 ms | 6.6 s | 10.2 s |
| 100 | 25 | 300 | 17,609.0 ms | 2,588.1 ms | 1,427.1 / 1,688.7 ms | 2.3 / 3.4 ms | 2.6 s | 4.1 s |
| 250 | 10 | 750 | 41,464.9 ms | 1,702.9 ms | 546.1 / 622.4 ms | 2.3 / 44.0 ms | 16.5 s | 25.5 s |

*Note:* Local `C = 10/25` totals are CPU-bound inside one Node process (two PDSes + broker); WAN/LTE columns project `(spaces / C) × (3 × clientRtt + 20 ms × 2)` across distributed PDSes.

**Verdict:**
- **Keep Model B+ for v1** (groups `M ≤ 100`): lazy background sync (`C = 10–25`) clears the threshold comfortably (`~2.6–6.6 s` WAN, `~4.1–10.2 s` LTE, first 10 contacts immediately).
- **Guard large single-PDS groups (`M = 250+`):** live `morel.us-east.host.bsky.network` advertises `x-ratelimit-limit: 1200, 1200;w=60` per IP, so `250 × 3` cold joins (`1,500` requests on one PDS if unsharded) require throttled background sync—and keep a group-level change relay or Model A fallback in reserve if real clubs exceed ~100–150 members on one host.
- **Browser-direct reads in `apps/web`:** viable over CORS with zero server-side PII pass-through.
- **Still pending before Milestone 1:** repeat the 1-on-1 check with a real Bluesky mainnet user account once ready.

---

## 7. Phased build order

| Milestone | Scope | Exit criteria |
| --- | --- | --- |
| **0 — Gates first** | Settle final brand/NSID/broker DID; run Section 6 benchmark harness; wire 1-on-1 Spaces in `apps/mobile` (`@atproto/lex-space`) plus push (`IssuerNotifier` / `ChangePusher`) | Naming locked; `0002`/`0003` and `M × K` scaling decision recorded in `open-questions.md` |
| **1 — v1 (Host-agnostic, Phase A)** | Add `app.kinship.space.directory` lexicons; extend `packages/core` `nsid.ts` + Grant Ledger; Bouncer group tables + `checkAccess` join + `group-grants`; `apps/web` (connect existing `org.atgrp` group, `/join/:token`, limited card editor, read-only directory); iOS Contacts sync in `apps/mobile` | Real ATProto-native club joins via browser and syncs live contacts to Android + iOS with zero contact PII in broker D1 |
| **2 — v2 (Turnkey hosting & billing)** | Managed `bluesky-social/group-host` spin-up, custom handles, steward PLC recovery-key checklist, paid group billing, annual "are your details still current?" verification nudges, officer-handoff checklist, consented CSV/vCard export | Non-technical club creates a group in < 60 s and can migrate its DID off Kinship's host cleanly |
| **3 — v3 (Mainstream onboarding at stable Spaces PDS)** | Invite-only Quiet PDS (email/passkey, contacts-sized blob quota, free retention if a club cancels, 1-click migration out); revisit deferred directory-hygiene / cohesion insights ([`strategy.md`](strategy.md) § 6) | Non-ATProto club members join in one flow with no Bluesky detour and zero guest PII database |
