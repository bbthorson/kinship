# Kinship

A portable contact layer and a relationship-gardening engine on AT Protocol Spaces. The first client
is an Android app that replaces the phone's contacts app. "Kinship" and `app.kinship.*` are working names
(`docs/open-questions.md` § Naming). The brand is in [`docs/brand.md`](docs/brand.md) and the landing page copy in
[`docs/landing-page.md`](docs/landing-page.md).
The product spec is [`docs/prd.md`](docs/prd.md); what it leaves open is
[`docs/open-questions.md`](docs/open-questions.md).

| Path | Component (PRD) | State |
|---|---|---|
| `lexicons/` | 1. Card lexicons | Record and space-type lexicons drafted, not published |
| `packages/dunbar` | 4. Dunbar Daemon | Built: rings and caps, garden walk, and replaceable scoring algorithms, interaction types and suggestions |
| `packages/core` | shared | Grant Ledger (reference-counted revocation), invite schemas, sealed vCards, space refs, the NSID map |
| `packages/garden` | shared | Zero-dependency botanical drawing primitives (`drawPlant`, `drawFlower`, `drawBird`), flower catalog, five-petal mark, and day/night palettes shared by mobile and site |
| `apps/broker` | 3. Edge Broker | Hono Worker on D1: capped invites, approval queue, revocation, allowlist listing, the space access check, change notices, the one-time sealed-vCard page, atproto service-auth sign-in |
| (part of the broker) | Live updates | Notices are received and listed; sending the push isn't built: `docs/decisions/0002-space-sync.md` |
| `apps/mobile` | 2. Mobile client | Android contacts app: browse, add and edit the phone's contacts and merge duplicates, with rings, private labels for what you share, a garden that shows both, a talk log, suggestions and an encrypted backup file. Optional Bluesky sign-in to link contacts to accounts. Messages open in the app you choose for each person. Decisions 0004 to 0014 |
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

Every authenticated `/api` and `/i` route takes an atproto **service-auth** token:
`Authorization: Bearer <jwt>`. The client gets one from its own PDS with
`com.atproto.server.getServiceAuth`, passing `aud` = the broker's DID and `lxm` = the method in
`BROKER_METHOD` (`packages/core/src/nsid.ts`). Tokens are single-use, bound to one method, and live
at most an hour. An OAuth client needs `rpc:<method>?aud=<broker DID>` in its scope.

The `/xrpc/com.atproto.*` routes are for PDSs, not clients. They follow the protocol's own request and
error shapes instead of the `{ success, data }` envelope.
