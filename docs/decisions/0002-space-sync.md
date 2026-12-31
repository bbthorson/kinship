# 0002: Phones register for changes; Kinship only relays the notice

Status: accepted (2026-11-19, revised 2026-12-25, verified live on Bluesky mainnet 2026-12-28 — 10/10 pass, see below). Both Bouncer and `apps/mobile` push registration (`registerDevice`/`unregisterDevice`) and background wake handling (`listChanges`/`ackChanges` via `expo-notifications` + `expo-task-manager`) are built; physical-device push verification waits on EAS/FCM credentials.

> "The broker" here is now the shared Bouncer service (`https://bouncer.phonicfactory.com`). Kinship's own `apps/broker`,
> and the `tools/spaces-bench` harness, were removed on 2026-12-30 (`38f8bb6`) and are in git history. The "Verified"
> sections below are what was measured against that broker, under its old `app.kinship.broker.*` names. They haven't been
> repeated against Bouncer.

The first version had Kinship run a sync service and consume its Jetstream. That needed recipients'
sessions on a server and passed contact records through it in plaintext. The published protocol
allows something smaller.

## What the protocol gives us

- To read a space, an app trades a delegation token for a credential by calling
  `com.atproto.space.authorizeSpaceSync` on the issuer's PDS. The credential lasts 10 minutes by default.
- That call can also register a `notify` endpoint and token. The caller and the endpoint
  don't have to be the same party: the PDS only checks that the endpoint recognises the token
  (`confirmRegistration`).
- When the space changes, the PDS calls `notifySpaceUpdate` on the endpoint. It carries revisions,
  never record data.
- A registration lapses with its credential. At the next change, however much later, the PDS sends
  one "registration expired" notice instead, and retries it for at least 72 hours.

## How Kinship uses it (Journey B)

```
recipient's phone ──1. ask for a notify token──▶ broker
        │
        └──2. authorizeSpaceSync(notify: broker + token)──▶ issuer's PDS ──3. confirmRegistration──▶ broker
                                       ... days later, the issuer moves house ...
issuer's PDS ──4. notifySpaceUpdate──▶ broker ──5. silent push "check space S"──▶ recipient's phone
recipient's phone ──6. authorizeSpaceSync again, pull S──▶ issuer's PDS
```

- **Kinship holds no credentials and sees no records.** It stores a hashed token, the space ref, the
  recipient's DID, a random device id and when the space last changed. It does learn who follows which
  space and when it changes.
- **Lapsing is the normal state.** Contact details change a few times a year, so nothing is renewed on
  a timer. Any notice, "expired" included, means "check this space", and step 6 registers again.
  The number of spaces therefore costs nothing while they're quiet.
- **A push is a hint; the broker's list is the record.** The broker stores the change before it
  answers the PDS. On open, the app calls `GET /xrpc/com.phonicfactory.bouncer.listChanges`, pulls those spaces, saves
  what came back, then acks them. The broker forgets a change once it's acked.
- **Each device registers separately**, so one device's pull never hides a change from another.
- **Revoked recipients drop out.** Revoking deletes their watches, and the broker answers the next
  notice with a 400, which makes the PDS unregister it.

| Broker route | Caller |
|---|---|
| `POST /xrpc/com.phonicfactory.bouncer.watchSpaces`, `GET /xrpc/com.phonicfactory.bouncer.listChanges`, `POST /xrpc/com.phonicfactory.bouncer.ackChanges` | recipient's device, XRPC service auth or PDS `atproto-proxy` |
| `POST /xrpc/com.phonicfactory.bouncer.registerDevice`, `POST /xrpc/com.phonicfactory.bouncer.unregisterDevice` | any user device, XRPC service auth or PDS `atproto-proxy` |
| `/xrpc/com.atproto.space.confirmRegistration`, `/xrpc/com.atproto.space.notifySpaceUpdate` | issuer's PDS, notify token |

## Gaps

- While a registration is active (the 10 minutes after a pull), delivery is best effort. A
  change missed then is not noticed until the one after it. The app should compare `spaceRev` when it
  next authorizes, and recheck every space occasionally (monthly, say).
- Bouncer's push dispatch and `apps/mobile` push registration and background wake
  handling (`src/spaces/push.ts`, `src/spaces/background-wake.ts`, `src/spaces/push-native.ts`, `src/spaces/provider.tsx`)
  are built. End-to-end delivery on a physical phone waits on EAS/FCM credentials (`google-services.json` / FCM v1 key).
  Until then, changes arrive when the app opens.

## Before relying on this

1. Register the broker's endpoint from a phone, on a Bluesky PDS.
2. Let it lapse, change the record, and confirm that one expiry notice arrives.
3. Check for a limit on registrations per space, since each device of each recipient holds one.

If 1 or 2 fails, the fallback is the first version: a server-side sync service, with the sessions and
plaintext that involves.

## Verified 2026-12-27 (`tools/spaces-bench`)

Verified end-to-end against real local `@atproto/pds@0.7.3` instances and `apps/broker` (`MemoryStore`, local PLC):

- Registration, `confirmRegistration`, live `repoWrite` relay (`notifySpaceUpdate` → `listChanges` →
  MAC-verified `getRecord` → proxied `ackChanges`), and lapsed `registrationExpired` delivery all pass.
- PDS `atproto-proxy: <brokerDid>#kinship_broker` works for both `GET` (`listAllowlist`) and `POST`
  (`registerDevice`, `watchSpaces`, `ackChanges`, `unregisterDevice`), and `@atproto/lex-space@0.2.0`
  (`Spaces`, `notifyRegistrationProvider`, MAC-verified `getRecord`) works end-to-end.
- Revocation nuance: `authorizeSpaceSync` returning `SpaceNotFound` drops an **active** registration immediately;
  for a **lapsed** registration, broker `400` on `registrationExpired` triggers `abandonSyncerNotice` and drops it.
  (An active registration returning `400` on a live `notifySpaceUpdate` is only logged by `@atproto/pds@0.7.3`.)
- No hard-coded per-space registration limit exists in `@atproto/pds@0.7.3`: `N = 500` registrations succeeded
  (`576.3 ms` active fan-out, `612.3 ms` lapsed `registrationExpired` fan-out; `SYNCER_NOTIFY_CONCURRENCY = 50`).

## Verified live on Bluesky mainnet (2026-12-28)

Verified end-to-end across two live Bluesky mainnet PDSes (`shiitake.us-east` ↔ `phellinus.us-west`) against `apps/broker` deployed temporarily on Cloudflare Workers + D1 (10 of 10 pass, since torn down):

- `authorizeSpaceSync` fetched `/.well-known/did.json` (`200`), called `com.atproto.managedspace.checkAccess` (`200`), and called `com.atproto.space.confirmRegistration` (`200`).
- Live `repoWrite` delivered `notifySpaceUpdate` (`#repoWrite`, `200`) in ~3.0 s → `listChanges` → MAC-verified v2 `getRecord` → `ackChanges`.
- After the real ~600 s credential TTL lapsed, the v3 write delivered `notifySpaceUpdate` (`#registrationExpired`, `200`) in ~3.75 s → `listChanges` → re-authorized (`checkAccess` `200`) → MAC-verified v3 `getRecord` → `ackChanges`.
- Revoking the recipient caused `checkAccess` (`200`) and live `HTTP 400 SpaceNotFound`; post-revoke cleanup `#repoWrite` and `#spaceDeleted` notices received `400` from the broker as designed.
- Still to confirm on a real phone/mobile client: end-to-end push delivery once EAS/FCM credentials are wired.
