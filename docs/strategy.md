# Kinship Differentiation & Go-To-Market Strategy

Status: working strategy (2026-12-27). "Kinship" and `app.kinship.*` are working names ([open-questions.md](open-questions.md) § Naming). This is an internal strategy document; public copy follows [brand.md](brand.md) and [research.md](research.md) (no "CRM", "network", "engagement", "relationship management", or claims about unbuilt features).

See [decisions/0015-atmosphere-groups-and-web.md](decisions/0015-atmosphere-groups-and-web.md) for the Atmosphere Groups, iOS, scoped web, and Quiet PDS architectural sketch.

---

## 1. Executive Thesis

Kinship does not win by building a prettier personal CRM or a slightly more private Android dialer. That market is already split between well-funded cloud SaaS apps selling AI reminders at $10–$44/month and brittle open-source utilities that struggle to sustain development.

**Kinship wins with a calm, local-first individual app that upgrades into open, revocable contact sharing and paid group management on AT Protocol Spaces and Atmosphere Groups (`org.atgrp`).**

Every existing personal CRM treats your relationship records as a proprietary database you rent. You create a new account, hand over OAuth scopes to your inbox or social graph, pay a recurring tax to keep your own notes alive, and lose the structure if the vendor pivots, gets acquired, or shuts down.

What Kinship builds instead:
- **Local-first and free for individuals (no account required):** Start with the contacts already on your phone, encrypted locally on device with optional encrypted backup files ([decisions/0005-what-kinship-stores.md](decisions/0005-what-kinship-stores.md)). No subscription, ads, or trial lockout.
- **Portable identity and honest lock-in boundaries:** When users opt into live sharing, their AT Protocol identity (`did:plc` / handle) and single-user encrypted vault (`com.atproto.personalspace.policy`) live on their own PDS and survive Kinship outright. Outbound Channel and Context space access checks are currently mediated by the Kinship broker (`com.atproto.managedspace.policy`, [decisions/0003-space-policy.md](decisions/0003-space-policy.md)) so auto-approved handshakes work while the issuer's phone is offline. If Kinship disappeared, existing credentials would expire after 10–60 minutes until issuers migrated those spaces to `memberspace` using `GET /xrpc/com.phonicfactory.bouncer.listAllowlist`.
- **Open protocol earns trust; product craft is the moat:** Because AT Protocol Spaces and `org.atgrp` are open standards, they protect users from vendor lock-in rather than creating exclusivity against competitors (an incumbent could adopt the same lexicons). Kinship's durable moat is product craft, research honesty, trust posture, and opinionated garden + group directory UX.
- **Calm economics:** Making individual Kinship free turns subscription fatigue into a wedge—while monetization moves up to **group management and directory continuity** on Atmosphere Groups, where clubs, condo/HOA boards, alumni chapters, and cohorts have real budgets and rotating-admin pain, with turnkey managed hosting bundled to make spin-up effortless.

---

## 2. Competitive Landscape & Positioning (Late 2026)

### Personal CRM & Relationship-Gardening Contenders

| App | Status & Platform (Late 2026) | Pricing / Business Model | Data & Sync Model | Where It Wins | Sharpest Gap vs. Kinship |
| --- | --- | --- | --- | --- | --- |
| **[Mesh](https://me.sh/)** (formerly Clay) | Active; acquired by Automattic (Jun 2025), renamed Mar 2026. iOS, [Android (Aug 2026)](https://techcrunch.com/2026/08/12/mesh-automattics-crm-for-everyone-comes-to-android/), macOS, Windows, Vision Pro, web. | Free Personal (up to 1k contacts; card check noted in [Dec 2026 reviews](https://trygrip.io/blog/clay-personal-crm/)); Pro **$10/mo yr ($120/yr)** or $20/mo mo; Team $40/seat/mo yr ([pricing](https://me.sh/pricing)). | Cloud SaaS (SOC 2 Type II, field-level AES-256-GCM, HIPAA BAA on Enterprise). Uses **Beeper** local-first bridges (no msg body text); Public Profiles pull from data partners. | Best mainstream craft, Material You Android widgets, Automattic durability, Nexus AI + MCP. | Proprietary cloud graph; no ATProto/Spaces portability, no research-backed attention budget or replaceable cadence/decay, no revocable context-scoped living cards; slow profile refreshes ("every few months"). |
| **[Dex](https://getdex.com/blog/dex-vs-monica/)** | Active (YC S19, 30k+ users). Web, iOS, Android, Mac, Windows, Chrome ext. | No free plan (7-day trial). Premium **$12/mo yr** ($20/mo mo); Pro **$20/mo yr** ($34/mo mo); Team $40/user/mo. | Cloud SaaS (SOC 2 Type II, ISO 27001). Syncs LinkedIn (2.5k / 9k caps), Gmail, Outlook (Pro), Calendar, WhatsApp/iMessage; 30-day offline mobile cache ([2026 changelog](https://getdex.com/docs/changelog/2026)). | Strong Kanban keep-in-touch resets, custom fields, pre-meeting briefs, mail merge (Pro, 200 contacts). | Networking/outbound tilt, LinkedIn sync caps, metered AI Research credits (10–20/mo), no free tier, cloud-locked. |
| **[Happenstance](https://happenstance.ai/pricing)** | Active. Web + iPhone ($29.99/mo in iOS app per [Omnitwine](https://omnitwine.com/happenstance)); no Android app verified. | Free (limited Chat); Pro **$24/mo yr ($288/yr)** or $30/mo mo; Team $24/seat/mo yr ([G2 Dec 2026](https://www.g2.com/products/happenstance/pricing)). API/MCP billed on separate unpublished credits. | Cloud (AES-256, TLS 1.2+, Apr 2026 pentest). Uses `gmail.metadata`, `Mail.ReadBasic`, and browser-filtered LinkedIn archives ([Trust FAQ](https://trust.happenstance.ai/faq)). | Smart least-privilege metadata ingestion; natural-language warm-intro search across pooled friend/team networks. | Opposite core job (intro search, not relationship care). Pooled team graphs lack per-user isolation; no verified Android app, no attention budget or cadence tracking. |
| **[Goodword](https://www.goodword.com/pricing)** | Active (founded 2024, $4M seed). Web, iOS, Android, SMS + ChatGPT/Claude/Gemini. **US-only** ([FAQs](https://www.goodword.com/faqs)). | No free plan (14-day trial). **$299.99/yr** (~$25/mo) or **$29.99/mo** list (promos to $199.99/yr). | Cloud SaaS; connects multiple email accounts and standard social sources; states data is never sold or shared. | Low-friction AI check-in nudges and conversational outreach drafting inside SMS and AI assistants. | Steep early-stage price, US-only, cloud-locked, no research-backed attention budget or replaceable cadence/decay, no portable/revocable living cards. |
| **[Monica](https://www.monicahq.com/en/pricing/)** | Active AGPL-3.0 (24.8k+ GitHub stars); **hosted registration closed Oct 26, 2026** pending 2026 rewrite ([changelog](https://www.monicahq.com/en/changes/)). Web-only; no official mobile app. | **$0 self-hosted** forever; Hosted historically $9/mo, $90/yr, or $250 lifetime (same features). | Self-hosted on your own hardware; zero tracking, zero ads, no AI. Manual entry only (CalDAV reminder export). | Deepest personal-life records (family trees, pets, gifts, debts, diary) and purest open-source ethos. | No native mobile app, zero inbox/social sync, high manual typing burden, paused hosted sign-ups, no peer-to-peer living card sharing. |
| **[Relatable](https://bemorerelatable.com/)** | Active (built by RogerTen, LLC / Zvi Band, creator of Contactually). iOS, Android, web. | **$44/mo** flat ($528/yr), no long-term contracts, 10-day free trial (no card) ([pricing](https://bemorerelatable.com/pricing)). | Cloud SaaS (encrypted in transit/at rest, 2FA, full export, never sold). Connects Gmail, Outlook, LinkedIn, iMessage, WhatsApp, call tracking, Zapier. | **Closest functional threat:** Flow/Stage *Spheres*, guided 5-min daily *Sphere Sherpa*, *Whiz* AI agent + MCP. | Business-referrer price ($528/yr) excludes everyday consumers; cloud-locked, pulls heavy work/call pipes, no atomic context-scoped living card sharing. |
| **[Covve](https://www.google.com/search?q=https%3A%2F%2Fplay.google.com%2Fstore%2Fapps%2Fdetails%3Fid%3Dcom.covve.android)** | Active (Play updated Nov 17, 2026; [iOS](https://apps.apple.com/us/app/covve-personal-crm-contacts/id958935377)). **Mobile-only** (no web/desktop CRM). | Personal CRM free w/ IAPs (~$9.99–$12.99/mo or $119.99/yr Pro). Separate Covve Scan: $9.92–$16.59/seat/mo yr ([pricing](https://covve.com/pricing)). | **On-device encrypted notes** (user-held key; "not even Covve can read it"). Reads phone contacts; no LinkedIn sync. | Strongest mobile-CRM privacy positioning, weekly stay-in-touch streaks, offline 60+ language card scanning. | Confusing two-app split (CRM vs. Scan), mobile-only, recurring contact-sync complaints, no research-backed attention budget or revocable Spaces sharing. |

*Market exit note:* **UpHabit** shut down in April 2026 ([Grip](https://trygrip.io/blog/best-personal-crm/)). **Intriq** ([Android/iOS](https://www.intriq.app/blog/best-contacts-app-for-android/)) operates as an AI note companion *beside* Google Contacts rather than replacing it.

### Android Contacts & Dialer Replacement Baseline

- **[Fossify Contacts](https://apt.izzysoft.de/fdroid/index/apk/org.fossify.contacts?repo=main) + [DAVx⁵](https://www.davx5.com/):** Active GPL-3.0 fork (v1.6.0, Feb 2026, free, no ads) replacing **Simple Mobile Tools** after its late-2023 sale to **ZipoApps** introduced video ads, trackers, and reports of up to $14.99/week subscriptions ([BigGo Finance](https://finance.biggo.com/news/202506181325_Simple_Mobile_Tools_Becomes_Malware_After_Acquisition)). Fossify wins on auditable local-first vCard control (pairing with DAVx⁵ for CardDAV), but lacks relationship memory, nudges, or sharing UX. *(Notable open-source sibling: [AlRight Contacts / Right Dialer](https://www.goodwy.dev/) by Goodwy.)*
- **[True Phone](https://www.appbrain.com/app/true-phone-dialer-contacts/com.hb.dialer.free) & [ACR Phone](https://nllapps.com/apps/cb/):** Active power-user dialers (True Phone v2.0.24, Jun 2026, 7-day trial then ads/IAP; ACR Phone freemium + SIP). Both excel at T9 speed, dual-SIM polish, and call recording—but Google Play's May 2022 Accessibility Service ban forces ACR Phone to sideload [ACR Phone Helper](https://acr.app/), and neither offers relationship-gardening context.
- **[Truecaller](https://www.truecaller.com/premium) & [Drupe](https://drupe.en.uptodown.com/android):** Caller-ID and cross-app launcher leaders (Truecaller: 1B+ installs, $74.99/yr Premium / $99.99 Family / $249 Gold; Drupe: v3.31.0.2, Dec 2026, free w/ ads & IAPs). Unmatched spam screening and one-tap call/SMS/WhatsApp routing, offset by heavy permissions, ad clutter, upsells, and cloud-directory privacy compromises.
- **Play Store name-collision risk:** Legacy listings like *Simpler Dialer* renamed to *Easy Phone* (LSM Apps, Jul 2026; [TechLila](https://www.techlila.com/best-android-dialer-apps/)), while unrelated ad-supported apps like [`com.rv.dialer.contacts`](https://play.google.com/store/apps/details?id=com.rv.dialer.contacts) (Dec 2026) co-opt the official [Contacts+](https://www.contactsplus.com/pricing/) brand ($10.99/mo yr Pro).

### Everyday Individual Default

For individual acquisition, the real competitor is not a $44/month SaaS app—it is free **Google Contacts** and **Apple Contacts**. Switching friction matters more than CRM subscription fatigue. Kinship earns its place on the home screen through calm daily gardening utility, genuine local privacy, and live-updating cards rather than by beating paid CRMs on price alone.

### Paying-Group Incumbents

For clubs, condo/HOA boards, alumni chapters, and cohorts, the real incumbents are **WhatsApp Communities**, **Spond** (free for sports teams), **TeamSnap**, **Discord**, **Google Groups + shared Sheets**, **WildApricot**, and HOA portals (e.g. **TownSq**). Meanwhile, in the AT Protocol ecosystem, open-source [`bluesky-social/group-host`](https://github.com/bluesky-social/group-host) and live [`group-host.com`](https://group-host.com/) already commoditize raw `org.atgrp` group hosting. Kinship must therefore win paid group budgets on **directory workflows and continuity**, not raw hosting alone.

---

## 3. Structural Differentiation (Reconciled with Repo Architecture)

Cloud CRMs compete on AI prompts and OAuth connectors—features that commoditize quickly as MCP servers let any assistant query any contact list. Kinship differentiates on architecture and trust posture:

1. **No Account Required First; Optional ATProto Identity for Live Sharing**
   - The primary wedge is zero-account local-first contacts ([brand.md](brand.md), [decisions/0007-sign-in-and-finding-accounts.md](decisions/0007-sign-in-and-finding-accounts.md)): browse, edit, merge, group into rings, and log talks without signing in anywhere.
   - When users opt into live sharing or groups, existing AT Protocol users bring their handle (e.g. Bluesky's PDS or a self-hosted PDS). Non-ATProto group joiners onboard via an invite-only Quiet PDS (Section 4) instead of hitting a social-network signup wall.

2. **Research-Backed Attention Budget & Replaceable Cadence (Not Networking Spam)**
   - Where Dex, Happenstance, Goodword, and Relatable pitch founders, investors, and referral velocity, Kinship treats attention as a **finite budget**: UI rings of `5 / 15 / 50` (explicitly *not* claiming 150 as a hard biological cap, per Lindenfors et al. 2021 in [research.md](research.md)).
   - An event-sourced local engine runs in **`expo-sqlite` encrypted with SQLCipher** using a device Keystore key ([decisions/0005-what-kinship-stores.md](decisions/0005-what-kinship-stores.md), not `op-sqlite`).
   - Scoring algorithms, interaction types, and suggestion rules are replaceable ([decisions/0001-replaceable-scoring.md](decisions/0001-replaceable-scoring.md), [decisions/0006-replaceable-interactions-and-suggestions.md](decisions/0006-replaceable-interactions-and-suggestions.md)). The shipped default is **cadence** (how long since you talked, with no visible `[0, 100]` score), with `evergreen` ("Never fades"), per-person/per-label rhythms, and seasonal breaks. A half-life decay formula ships as an optional alternative.
   - **Two independent axes** ([decisions/0010-two-axes.md](decisions/0010-two-axes.md)): closeness (rings) and private labels (**grounds**, e.g. Work, Rugby). A private ground never becomes a shared Context Space or group automatically.

3. **Revocable, Context-Scoped Living Cards**
   - Every competitor only tracks *your* static notes about other people. Kinship flips the direction with a 4-layer AT Protocol Spaces topology:
     - Public base card (`app.kinship.card.profile`)
     - Atomic outbound **Channel Spaces** (`app.kinship.space.channel` / `app.kinship.card.channel` — one Space per fact, e.g. Personal Cell vs. Work Email)
     - Lightweight **Context Spaces** (`app.kinship.space.context` / `app.kinship.card.context` — e.g. Work, Rugby, Condo Board) shared as bundled presets
     - Single-user app-layer E2EE **Private Vault Space** (`app.kinship.space.vault` — `app.kinship.vault.*`, `app.kinship.dunbar.*`)
   - Bilateral subscriptions plus a private **Grant Ledger** ([`packages/core/src/grant-ledger.ts`](../packages/core/src/grant-ledger.ts)) enable **reference-counted revocation** across overlapping bundles: removing someone from *Work* revokes work channels without breaking *Rugby* or *Family*.
   - **Honest revocation and broker trade-offs** ([decisions/0003-space-policy.md](decisions/0003-space-policy.md)): revocation stops future credential issuance after the current 10–60 minute space credential expires (live-update subscriptions, not DRM). Broker compromise or downtime is an explicit trade-off of `com.atproto.managedspace.policy`, with a per-space migration path to `memberspace`.

4. **Clean Separation from Telephony & Spam Filtering**
   - Trying to replace Truecaller or ACR Phone means fighting carrier spam databases, Google Play Accessibility Service bans, and call-recording breakage across every Android OEM update.
   - Aligned with [decisions/0008-messaging-apps.md](decisions/0008-messaging-apps.md), Kinship stays an address book and relationship layer and opens calls/messages in the user's chosen native apps (dialer, SMS, Signal, WhatsApp, Telegram, Germ). Kinship does not plan to build its own dialer or spam-filtering stack.

---

## 4. Business Model: Free for Individuals, Paid Group Management (+ Bundled Hosting)

### Why Individual Kinship Stays Free
- **Acquisition wedge:** Relatable ($528/yr), Goodword ($300/yr), Happenstance ($288/yr), Dex ($144–$240/yr), and Mesh ($120/yr Pro) all charge individuals directly. Free local-first Kinship removes price hesitation on Android and iOS and avoids trial-expired lockouts.
- **Durability signal:** The ZipoApps buyout of Simple Mobile Tools and Monica's paused hosted registration show why users distrust "free now, bait-and-switch later" utilities. Funding Kinship through paid group workflows protects individuals from ads, data brokering, and predatory subscriptions.

### Paid Group Management & Directory Continuity (Host-Agnostic)
Individuals rarely pay $10–$44/month for a personal address book—but **groups with shared identity and rotating leadership will pay for zero-admin directory continuity**:

- **Target buyers:** Sports/social clubs (e.g. rugby teams), condo/HOA boards, alumni chapters, neighborhood mutual-aid groups, professional cohorts, and extended families.
- **Monetize workflows across *any* `org.atgrp` host:** Existing Atmosphere Groups hosted on `group-host.com` or self-hosted hosts should be able to enable Kinship without migrating hosts:
  - Smooth member onboarding (including non-ATProto members)
  - Live OS Contacts sync across Android and iOS so Caller ID stays current automatically
  - Role-scoped directory sharing (e.g. cell to `member`, emergency contact to `officer`) using **Model B+** ([decisions/0015-atmosphere-groups-and-web.md](decisions/0015-atmosphere-groups-and-web.md))
  - Periodic roster verification ("are your details still current?"), officer handoff checklists, and clean directory exports

### Turnkey Bundled Hosting
While the management layer stays host-agnostic, raw hosting should be bundled as an easy default: run managed `group-host` infrastructure (wrapping [`bluesky-social/group-host`](https://github.com/bluesky-social/group-host), custom handles, and steward PLC recovery keys) so non-technical clubs can spin up in a minute—while honestly allowing groups to migrate their group DID off Kinship's host anytime.

### Non-ATProto Member Onboarding (BYO Handle + Invite-Only Quiet PDS)
Real-world clubs routinely include members with no AT Protocol handle. A centralized guest PII database or non-ATProto OAuth bridge is rejected because it breaks the broker's zero-PII posture and creates an upgrade trap (once a guest gets full directory access, they have little incentive to migrate to an ATProto account).

Instead, onboarding rolls out in two phases:
- **Phase A (ATProto-native wedge):** Support existing Spaces-enabled ATProto handles. Zero personal PDS operations while validating live Spaces and `org.atgrp` with early Atmosphere communities.
- **Phase B (Mainstream clubs, targeted alongside stable Spaces support in `@atproto/pds`):** Add an **invite-only Quiet PDS** triggered by a valid active group invite. New members verify an email or passkey and get a real `did:plc` from Day 1—no social feed or Bluesky detour. Storage is sized cheaply for contacts and small profiles (kept alive for free even if a club later cancels), with a fair quota nudge and 1-click migration to Bluesky or a full-size PDS if someone later uploads heavy social media/video blobs.

---

## 5. Surface Split (Android, iOS, Scoped Web) & Launch Sequencing

Building a full desktop clone of the encrypted mobile vault doubles engineering surface area and risks weakening local-first vault security. Keep each surface sharply scoped:

| Surface | Owns | Explicitly Does NOT Own |
| --- | --- | --- |
| **Android App** (`apps/mobile`, [0004](decisions/0004-standalone-android-app.md)) | Primary contacts replacement; E2EE local store (`expo-sqlite` + SQLCipher), rings, grounds, garden, talk log, encrypted backup files, personal Channel/Context Space keys. | Group billing, multi-officer org admin, bulk roster ops. |
| **iOS App** (Expo companion, [0015](decisions/0015-atmosphere-groups-and-web.md)) | Companion garden and live Spaces sync into an iOS Contacts group (`expo-contacts` / iOS 18 `ContactAccessButton`), sharing the core/dunbar/garden packages. | Group billing, multi-officer org admin. |
| **Web Join & Admin App** *(not named `entryway`)* | Group creation, billing, turnkey `group-host` console, custom handle setup, membership/role approvals, zero-install invite/join links, and **limited user-provided contact info** (creating/editing access-controlled Channel and Context spaces via ATProto OAuth). | E2EE Private Vault, personal notes, rings, grounds, talk log. |

*Naming note:* Do **not** call the web join/admin app `entryway`. In AT Protocol (`bsky.social`, `atproto-entryway`), **Entryway** specifically means an account-service and OAuth authorization server fronting a PDS fleet.

*Why web editing of Channel/Context spaces is safe:* Channel and Context spaces are already access-controlled plaintext on the user's PDS. Letting a browser joiner publish a phone or email Channel space via OAuth never touches or exposes the mobile-only E2EE vault key.

### Launch Sequencing
1. **Individual local-first app:** Ship and validate Android (then iOS) and settle the final brand/NSID name independently of Spaces protocol stability.
2. **Beta Spaces validation:** Test 1-on-1 live Spaces (`checkAccess`, `notifySpaceUpdate`) and benchmark Model B+ `M × K` watch/sync limits against the Spaces beta PDS early so any protocol gaps surface before spec freeze.
3. **Full public launch:** Target live sharing, Atmosphere Groups management, turnkey `group-host`, and the invite-only Quiet PDS alongside stable Spaces support in `@atproto/pds` and `org.atgrp`.

---

## 6. Deferred: Group Cohesion Analytics

The original strategy draft proposed aggregate group-health pulse digests (Rhythm & Drift, Onboarding Bridges, Connector Fatigue) with single-nudge prompts. **This is deferred** until core live sharing and group directory workflows are further along.

Constraints to keep when revisiting:
- **Privacy hard line:** Never inspect, index, or summarize private DMs, call logs, or off-group communications, and never rank individual members or expose 1-on-1 graphs.
- **Small-group de-anonymization:** In a 3-officer condo board or 25-person rugby club, "one officer handled 80% of approvals" or "4 of 9 newcomers didn't join a subgroup" immediately identifies specific people even when phrased as percentages.
- **Data source reality:** Kinship does not host group chat, forums, or event posts (those live in other `org.atgrp` modality spaces on members' PDSes). Future signals should likely focus on **directory hygiene** (freshness/verification coverage, officer coverage) rather than cross-app activity.

---

## 7. Key Strategic Guardrails

- **Protect the core identity:** Never drift into inbound-call spam filtering, a custom dialer stack, inbox-scraping OAuth bloat, or LinkedIn automation.
- **Compete on structure, honesty, and craft—not AI prompts:** Keep AI strictly optional and user-initiated; let research-backed gardening, local privacy, portable Spaces, and zero-admin directories carry the product.
- **Keep servers zero-PII:** Never introduce a centralized guest contact database or non-ATProto OAuth bridge.
- **Price where trust meets budget:** Free individuals build trust and adoption; paid group management (with optional turnkey hosting) funds independent, long-term development without ever selling user attention or contact data.
