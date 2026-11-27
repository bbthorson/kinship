# 0004: Pairs, a primitive for two people sharing on Spaces

Status: proposed (2026-11-27). Prompted by a draft "Bilateral Household Ledger" PRD. The ledger
itself is out of scope here. This records the general primitive it needs.

## What it is

A **pair** is two DIDs who have both agreed to share, plus the shared objects they write. Apps
(a household ledger, a shared calendar, a gift list) build on it. It lives in `packages/pair` and
imports nothing from the rest of Kinship. Kinship may use it later, for example by delivering
the pairing handshake through a broker invite. Pairs must also work without Kinship.

Two equal partners, no admin. Either partner can dissolve the pair alone. Each partner's records
stay on their own PDS when it ends.

## Topology is a transport detail

There are two candidate layouts, and we don't yet know which the beta allows:

- **Bilateral.** Each partner is the authority of their own member space and adds the other as
  a member. Clients read both spaces.
- **Single shared space.** One partner is the authority and the other is a member. Both write
  records from their own repos into it. This only works if member spaces accept writes from
  members. Space-sync events carry the record's *author* (decision 0002), which suggests they do.
  With two people, the authority's one extra power is removing the other, which is the same as
  dissolving the pair. So the asymmetry doesn't matter.

The package doesn't care which one is used. It works on `PairRecord`s, which carry
`{ author, space, collection, rkey, value }`, however they were fetched. Only the fetch layer
(not written yet) depends on the topology. **Verify after 2026-12-01:** can a member-space member
write into it?

## The pair id

Pairing creates a random `pairId` that both link records carry. Shared objects reference the
pair by `pairId`, not by a person or a space URI. That's how a goal, list or calendar is "tied
to the bilateral space": it belongs to the pair. It's also why we store no URIs: space URI
formats are expected to change (`docs/open-questions.md`). Re-pairing after a dissolution mints
a new `pairId`, so the old pair's objects stay readable as history and aren't merged into the
new pair.

## Handshake

1. A writes `pair.link { pairId, partnerDid: B, partnerSpace? }` and gives B read access.
2. B reads A's link (B learns A's space ref out of band, through an invite or a QR code),
   then writes the mirror link with the same `pairId` and `partnerDid: A`.
3. A client treats the pair as **paired** only when both links exist, share a `pairId` and name
   each other.

`partnerSpace` is set in the bilateral layout and left out when both links are in one shared
space.

## Pair state

`derivePairState` is a pure function. Its inputs are my link, the outcome of fetching the
partner's link (`found`, `absent`, `forbidden`, `unreachable`), and the last `pairId` this device
saw confirmed. It returns one of:

| State | Meaning | UI |
|---|---|---|
| `unpaired` | No link from me, none from them | Offer to pair |
| `invited` | Their link names me, I haven't written mine | Accept or decline |
| `pending` | My link exists, theirs doesn't yet | Waiting for partner |
| `paired` | Both links match | Merged view |
| `stale` | Was paired, partner unreachable now | Cached merged view, marked stale |
| `dissolved` | Was paired, link gone or access revoked | Single-ledger mode, history kept |
| `mismatch` | Links disagree (`pairId` or DIDs) | Treated as not paired |

A failed fetch alone never dissolves a pair: being offline isn't revocation. Only `absent` or
`forbidden` after a confirmation does.

## Shared objects

Neither partner can edit the other's records, so shared state is event-sourced:

- `pair.object`: the root. Its fields are `{ pairId, kind, fields, createdAt }`. `kind` is an
  app's NSID (for example a future `app.ledger.goal`). `fields` is a JSON map.
- `pair.patch`: appended by either partner. Its fields are
  `{ pairId, target: { author, rkey }, seq, set?, unset?, archived? }`.

Folding: every field is a last-writer-wins register. Writes are ordered by
`(seq, rkey, author)`, where `seq` is a Lamport counter: 1 + the highest `seq` the writer has
seen on that object. Two devices with skewed clocks still order causally related edits
correctly. Concurrent edits get a deterministic winner on both sides. Records whose author isn't
one of the pair, or whose `pairId` belongs to another pair, are ignored. A patch whose root
hasn't arrived yet is kept as an orphan, not an error. `archived` is a register too, so an
object can be un-archived. Roots are never deleted, only archived.

## Sealed answers

`pair.seal { pairId, target, slot?, digest }` commits to an answer. `pair.unseal { pairId, seal,
value, salt }` reveals it, once both partners have sealed (`src/seal.ts`). The digest is SHA-256
over canonical JSON of the pair, author, target, slot, answer and a 16-byte salt. Binding the
author stops a partner copying the other's seal and then "revealing" the same answer. The earliest
seal per author wins, so an answer can't be changed after sealing. Clients hold back the
partner's answer until their own seal exists. This is plain commit-reveal: everything is visible
once revealed. Revealing only matches needs private set intersection, which is parked.

Parked: counters (point contributions to a goal) and propose/confirm commitments. Both fit as
new patch ops later. Last-writer-wins is wrong for counters, so they will need their own op.

## Not decided here

- NSIDs. `pair.*` below the working namespace in `src/nsid.ts`. Lexicon JSON waits until the
  topology question is answered, since lexicons are permanent once published.
- Confidentiality. v1 is the Spaces access perimeter, in plaintext. Records should be shaped so
  they can be sealed with a pair key later.
- The fetch layer and OAuth scopes. They wait on the beta SDK.
- **Several pairs per couple** (from `docs/pairs-use-cases.md`). Co-parenting must outlive a
  romantic pair, so the same two people may need several pairs scoped by purpose, each dissolved
  on its own. That would move the link into its own space type, shared by every app, while each
  app keeps its data in its own space type for per-app consent.
- **Safety under coercive control** (same doc). `forbidden` currently produces `dissolved`, which
  tells the other partner the moment access is revoked. Decide whether leaving should be able to
  look like `stale`. Also decide on no activity signals, an always-visible list of what is
  shared, and honest wording about cached copies.
