# 0002: Phones register for changes; Kinship only relays the notice

Status: proposed (2026-11-19, revised 2026-12-25). The broker's half is built. It has **not** been
tried against a live PDS; "Before relying on this" lists what to check.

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
  answers the PDS. On open, the app calls `GET /api/v1/changes`, pulls those spaces, then acks them.
- **Each device registers separately**, so one device's pull never hides a change from another.
- **Revoked recipients drop out.** Revoking deletes their watches, and the broker answers the next
  notice with a 400, which makes the PDS unregister it.

| Broker route | Caller |
|---|---|
| `POST /api/v1/watches`, `GET /api/v1/changes`, `POST /api/v1/changes/ack` | recipient's device, service auth |
| `/xrpc/com.atproto.space.confirmRegistration`, `/xrpc/com.atproto.space.notifySpaceUpdate` | issuer's PDS, notify token |

## Gaps

- While a registration is active (the 10 minutes after a pull), delivery is best effort. A
  change missed then is not noticed until the one after it. The app should compare `spaceRev` when it
  next authorizes, and recheck every space occasionally (monthly, say).
- Sending the push isn't built. Until it is, changes arrive when the app opens.

## Before relying on this

1. Register the broker's endpoint from a phone, on a Bluesky PDS.
2. Let it lapse, change the record, and confirm that one expiry notice arrives.
3. Check for a limit on registrations per space, since each device of each recipient holds one.

If 1 or 2 fails, the fallback is the first version: a server-side sync service, with the sessions and
plaintext that involves.
