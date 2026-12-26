# Kinship Site (`@kinship/site`)

Cloudflare Worker serving the Kinship landing page (`/`), draft privacy notes (`/privacy`),
early-access waitlist endpoint (`POST /api/waitlist`), social preview (`/og-image.png`),
`/robots.txt`, and AT Protocol OAuth client metadata (`/oauth-client-metadata.json`).

## Architecture

- **Single bundled Worker:** HTML, CSS, JS, botanical SVGs (from `@kinship/garden`), self-hosted
  variable fonts (`Literata` and `Figtree`), and `og-image.png` are bundled directly inside the
  Worker script instead of Workers Static Assets, so deploys work cleanly through
  credential-swapping proxies.
- **No trackers or external requests:** Strict CSP (`default-src 'none'; style-src 'self';
  script-src 'self'; font-src 'self'; img-src 'self' data:; connect-src 'self'`). HTML responses
  include `Cache-Control: ..., no-transform` so Cloudflare's proxy does not inject third-party
  Web Analytics beacons into the page.
- **Shared artwork:** `src/garden-svg.ts` composes `@kinship/garden` directly so the site and
  Android app share one source of truth for flowers, palettes, and the five-petal mark.
- **OAuth metadata invariant:** `src/oauth-client-metadata.json` is imported by both this Worker
  and `apps/mobile/src/accounts/oauth.ts`. Deploy the site before releasing an app change to it.

## Commands

Run from the repo root (Node 22, npm 12):

```bash
npm run dev:site                               # local wrangler dev
npm run db:migrate:local -w @kinship/site      # apply D1 migrations locally
npm run db:migrate:remote -w @kinship/site     # apply D1 migrations to remote D1
npm run generate:og -w @kinship/site           # regenerate src/og-image.png via headless Chrome
npm run types -w @kinship/site                 # regenerate worker-configuration.d.ts after wrangler.jsonc changes
npm run deploy -w @kinship/site                # deploy to Cloudflare Workers
```

## Self-hosting / rebranding

Non-secret configuration lives in `wrangler.jsonc` under `vars` and is validated by
`src/config.ts`:

| Var | Purpose |
|---|---|
| `SITE_URL` | Public origin used in canonical/Open Graph tags |
| `REPO_URL` | Repository URL linked in header, waitlist, privacy, and footer |
| `ROBOTS_NOINDEX` | Set to `"false"` when ready for search engines to index the site |
| `CONTACT_EMAIL` | Optional email address shown on `/privacy` for waitlist removal requests |

To manage waitlist rows in Cloudflare D1:

```bash
npx -w @kinship/site wrangler d1 execute kinship-site-waitlist --remote --command "SELECT COUNT(*) AS count FROM waitlist;"
npx -w @kinship/site wrangler d1 execute kinship-site-waitlist --remote --command "DELETE FROM waitlist WHERE email_normalized = 'user@example.com';"
```
