# Kinship

A portable contact layer and a relationship-gardening engine on AT Protocol Spaces. The first client
is an Android app that replaces the phone's contacts app. "Kinship" and `app.kinship.*` are working names
(`docs/open-questions.md` § Naming). The brand is in [`docs/brand.md`](docs/brand.md) and the landing page copy in
[`docs/landing-page.md`](docs/landing-page.md).
The product spec is [`docs/prd.md`](docs/prd.md); what it leaves open is
[`docs/open-questions.md`](docs/open-questions.md). Differentiation and go-to-market strategy are in
[`docs/strategy.md`](docs/strategy.md), with the Atmosphere Groups, iOS, and web sketch in
[`docs/decisions/0015-atmosphere-groups-and-web.md`](docs/decisions/0015-atmosphere-groups-and-web.md), and the
v1 engineering design spec in [`docs/groups-v1.md`](docs/groups-v1.md).

| Path | Component (PRD) | State |
|---|---|---|
| `lexicons/` | 1. Card lexicons | Record and space-type lexicons drafted, not published |
| `packages/dunbar` | 4. Dunbar Daemon | Built: rings and caps, garden walk, and replaceable scoring algorithms, interaction types and suggestions |
| `packages/core` | shared | Grant Ledger (reference-counted revocation), invite schemas, sealed vCards, space refs, the NSID map, and Bouncer re-exports (`@phonicfactory/bouncer-shared`) |
| `packages/garden` | shared | Zero-dependency botanical drawing primitives (`drawPlant`, `drawFlower`, `drawBird`), flower catalog, five-petal mark, and day/night palettes shared by mobile and site |
| External: **Bouncer** | 3. Edge Broker | Shared zero-PII Worker at `https://bouncer.bbthorson.workers.dev` (`did:web:bouncer.bbthorson.workers.dev#bouncer`), consumed via `@phonicfactory/bouncer-client` and `@phonicfactory/bouncer-shared`. The standalone local broker has been retired. |
| `apps/mobile` | 2. Mobile client | Android contacts app: browse, add and edit the phone's contacts and merge duplicates, with rings, private labels for what you share, a garden that shows both, a talk log, suggestions and an encrypted backup file. Optional Bluesky sign-in to link contacts to accounts. Messages open in the app you choose for each person. 1-on-1 Spaces + Bouncer XRPC client wired in `apps/mobile/src/spaces/` (`@atproto/lex-space`, `@phonicfactory/bouncer-client`), including incremental Dunbar ring sync to `kinship:{support,sympathy,affinity,clan}` lists. Decisions 0004 to 0014 |
| `apps/site` | | Landing page, draft `/privacy`, D1 early-access waitlist, and AT Protocol OAuth client metadata at `kinship.voxpop.audio` (`noindex` until naming is settled): decision 0007, [`apps/site/README.md`](apps/site/README.md) |

## Commands

Node 22 and npm 12 (`packageManager` pins 12.2.1; npm 10 cannot install this tree).

```bash
npm install
npm test            # vitest, every workspace
npm run typecheck
npm run dev:site    # wrangler dev for the landing page and waitlist Worker
```

npm 12 skips install scripts by default, so before `wrangler dev` run
`npm install-scripts approve esbuild workerd`.

CI (`.github/workflows/ci.yml`) runs typecheck, tests, and dry-run bundles of the site and
Android app as one check named `ci`.

## Calling Bouncer

Kinship uses the shared **Bouncer** service (`https://bouncer.bbthorson.workers.dev`, `did:web:bouncer.bbthorson.workers.dev#bouncer`)
via `@phonicfactory/bouncer-client` and `@phonicfactory/bouncer-shared`. Every authenticated client route is an XRPC endpoint under
`/xrpc/com.phonicfactory.bouncer.*` (`BOUNCER_METHOD`, re-exported from `packages/core/src/nsid.ts`). Successful calls return flat JSON;
errors return `{ error, message }`.

- Most calls go in **1 hop** through the user's PDS with `atproto-proxy: did:web:bouncer.bbthorson.workers.dev#bouncer`.
- Invite bearer-token calls (`createInvite`, `redeemInvite`) go **directly** with a single-use atproto service-auth JWT
  (`Authorization: Bearer <jwt>`) obtained via `com.atproto.server.getServiceAuth`, keeping invite tokens out of PDS proxy logs.
- Dunbar ring memberships for ATProto-linked contacts sync incrementally via `syncList` under the single-colon keys
  `kinship:support`, `kinship:sympathy`, `kinship:affinity`, and `kinship:clan`.
- An OAuth client needs `rpc:<method>?aud=did:web:bouncer.bbthorson.workers.dev%23bouncer` in its scope.
