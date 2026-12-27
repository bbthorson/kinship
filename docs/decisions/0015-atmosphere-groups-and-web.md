# 0015: Atmosphere Groups, iOS, scoped web, and non-ATProto onboarding

Status: sketch (2026-12-27). Nothing here is built yet. Gated on settling the working name
([`../open-questions.md`](../open-questions.md) § Naming), verifying 1-on-1 Spaces against a live PDS
([`0002-space-sync.md`](0002-space-sync.md), [`0003-space-policy.md`](0003-space-policy.md)), and stable
Spaces support in `@atproto/pds` and `org.atgrp`. Strategy context is in [`../strategy.md`](../strategy.md),
and the draft v1 design spec (schemas, broker extensions, web routes, and live-PDS benchmark plan) is in
[`../groups-v1.md`](../groups-v1.md).

## Group directory topology: Model B+

Personal contact facts should stay single-source-of-truth rather than being copied into every group a
person joins, while discovery should stay open to other AT Protocol apps:

- **Contact facts stay personal (Model B):** Each member's phone, email, address, and context facets
  continue to live in their own `app.kinship.space.channel` and `app.kinship.space.context` spaces
  (`com.atproto.managedspace.policy`). Updating a number once updates 1-on-1 friends and every group.
- **Pointer-only group discovery space:** Each Kinship-enabled `org.atgrp` group adds a zero-PII
  modality space (working NSID `app.kinship.space.directory`) governed by `org.atgrp.policy`. Each
  member writes only opaque `spaceRefs[]` pointers (and optional non-sensitive audience metadata)—no
  contact details. Discovery stays open ATProto and migrates with the group.
- **Role-restricted pointers:** Higher-trust pointers (such as an emergency contact shared only with
  `officer`) live either in a role-restricted space or on the broker so regular members cannot see that
  those extra opaque refs exist.
- **Access checks (`checkAccess`):** One group admin authorizes Kinship once via `org.atgrp`'s two-sided
  OAuth flow (a shared application session scoped strictly to reading `org.atgrp.members/self` and
  receiving `notifySpaceUpdate`). The broker approves `com.atproto.managedspace.checkAccess(space, repo)`
  when `repo` holds a direct allowlist entry **or** an active `(groupDid, role?)` grant satisfied by
  `repo`'s current role in `org.atgrp.members/self`.
- **Grant Ledger:** [`GrantEntry`](../../packages/core/src/grant-ledger.ts) extends to cover
  `(groupDid, role?)` grants alongside `targetDidHash` grants, so leaving a group revokes group-only
  channels while keeping channels still covered by direct 1-on-1 bundles.
- **Private grounds stay separate:** A private label (`0010`) never automatically becomes a shared
  Context Space or Atmosphere Group.

## Surfaces: Android, iOS, and scoped web

- **Android** remains the first primary contacts replacement ([`0004-standalone-android-app.md`](0004-standalone-android-app.md)).
- **iOS** is required for real-world groups (sports teams, condo boards, alumni chapters, families)
  where many members use iPhones. Ship an Expo companion sharing `packages/core`, `packages/dunbar`,
  and `packages/garden` that syncs live Spaces into an iOS Contacts group via `expo-contacts` and
  iOS 18 `ContactAccessButton`—keeping Kinship's servers zero-PII instead of running a plaintext
  server-side CardDAV bridge.
- **Scoped web join & admin app:** Owns group creation, billing, turnkey `group-host` management,
  custom handle setup, membership/role approvals, zero-install invite/join links, and limited
  user-provided contact info (creating and editing plaintext-access-controlled Channel and Context
  spaces via ATProto OAuth). It never touches the mobile-only E2EE Private Vault ([`0005-what-kinship-stores.md`](0005-what-kinship-stores.md)).
  Do not call this web app `entryway`, which in AT Protocol refers to an account-service and OAuth
  authorization server fronting a PDS fleet.

## Non-ATProto onboarding and hosting

A centralized guest PII database or non-ATProto OAuth bridge is rejected: it breaks the broker's
zero-PII posture and leaves members with no incentive to upgrade to an AT Protocol account.

- **Phase A (ATProto-native wedge):** Support existing Spaces-enabled ATProto handles while validating
  live Spaces and `org.atgrp`.
- **Phase B (at stable Spaces PDS):** Run an **invite-only Quiet PDS** triggered by a valid active group
  invite. New members verify an email or passkey and receive a real `did:plc` on Day 1 with no social
  feed onboarding. Storage is sized cheaply for contacts and small profiles (kept alive for free even
  if a group cancels), with a quota nudge and 1-click migration to Bluesky or a full-size PDS if a
  user later uploads heavy media/video blobs.
- **Host-agnostic management, bundled hosting:** Paid group management works against any `org.atgrp`
  host. Turnkey managed `group-host` hosting (wrapping `bluesky-social/group-host`, custom handles,
  and steward PLC recovery keys) is bundled for easy spin-up without blocking host migration.

## Deferred

- **Group cohesion / activity analytics** (`strategy.md` § 6): revisit after core sharing and group
  directory workflows are further along, keeping strict privacy lines and small-group anonymity limits
  in mind.

## Before building

1. Finalize the brand/NSID name and broker DID (`open-questions.md` § Naming).
2. Complete live-PDS verification of 1-on-1 `checkAccess` and `notifySpaceUpdate` (`0002`, `0003`).
3. Benchmark Model B+ `M × K` initial-join `authorizeSpaceSync` latency and PDS per-space
   notify-registration caps (50–250 members × 2–3 spaces × multiple devices) on a live PDS. If PDS
   caps or latency bind, decide between a group-level change relay and a group-owned directory space
   (Model A) for large groups.
4. Target the production Quiet PDS and full group launch for stable Spaces support in `@atproto/pds`
   and `org.atgrp`.
