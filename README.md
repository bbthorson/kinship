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
| `packages/core` | shared | Grant Ledger (reference-counted revocation), invite schemas, sealed vCards, space refs, the NSID map |
| `packages/garden` | shared | Zero-dependency botanical drawing primitives (`drawPlant`, `drawFlower`, `drawBird`), flower catalog, five-petal mark, and day/night palettes shared by mobile and site |
| `apps/broker` | 3. Edge Broker | Hono Worker on D1: XRPC API (`/xrpc/app.kinship.broker.*`) for capped invites, approval queue, revocation, allowlist listing, space watches, and push device registration; PDS callbacks (`/xrpc/com.atproto.*`); plain HTTP one-time sealed-vCard page; atproto service-auth sign-in |
| (part of the broker) | Live updates | Notices are received and listed; pluggable `PushProvider` + `ExpoPushProvider` (`apps/broker/src/push/`) sends background/alert pushes and prunes invalid tokens; mobile `expo-notifications` hook awaits EAS/FCM config: `docs/decisions/0002-space-sync.md` |
| `apps/mobile` | 2. Mobile client | Android contacts app: browse, add and edit the phone's contacts and merge duplicates, with rings, private labels for what you share, a garden that shows both, a talk log, suggestions and an encrypted backup file. Optional Bluesky sign-in to link contacts to accounts. Messages open in the app you choose for each person. 1-on-1 Spaces + XRPC broker client wired in `apps/mobile/src/spaces/` (`@atproto/lex-space`). Decisions 0004 to 0014 |
| `apps/site` | | Landing page, draft `/privacy`, D1 early-access waitlist, and AT Protocol OAuth client metadata at `kinship.voxpop.audio` (`noindex` until naming is settled): decision 0007, [`apps/site/README.md`](apps/site/README.md) |

## Commands

Node 22 and npm 12 (`packageManager` pins 12.2.1; npm 10 cannot install this tree).

```bash
npm install
npm test            # vitest, every workspace
npm run typecheck
npm run dev:broker  # wrangler dev; DEV_AUTH=true in apps/broker/.dev.vars trusts an x-dev-did header instead of service auth
npm run dev:site    # wrangler dev for the landing page and waitlist Worker
```

npm 12 skips install scripts by default, so before `wrangler dev` run
`npm install-scripts approve esbuild workerd`.

CI (`.github/workflows/ci.yml`) runs typecheck, tests, and dry-run bundles of the broker, site, and
Android app as one check named `ci`.

## Calling the broker

Every authenticated client route is an XRPC endpoint under `/xrpc/app.kinship.broker.*` (`BROKER_METHOD` in
`packages/core/src/nsid.ts`). Successful calls return flat JSON; errors return `{ error, message }`. Clients can call
them either in **1 hop** through the user's PDS with `atproto-proxy: <broker DID>#kinship_broker`, or **directly** with
a single-use atproto service-auth JWT (`Authorization: Bearer <jwt>`) obtained via `com.atproto.server.getServiceAuth`
(for keeping invite bearer tokens out of PDS proxy logs). An OAuth client needs
`rpc:<method>?aud=<broker DID>#kinship_broker` in its scope.

The `/xrpc/com.atproto.*` routes are for PDSs, not clients, and follow the protocol's own request and error shapes.
Public/browser routes (`GET /health`, `GET /.well-known/did.json`, `GET /i/:token`, `POST /i/:token/vcf`) remain plain
HTTP (`{ success, data }` / `{ success: false, error: { message, code? } }`).
