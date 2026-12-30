# CLAUDE.md

Shared rules for every Phonic Factory repo: [engineering standard](https://github.com/phonicfactory/.github/blob/main/FACTORY.md) and [philosophy](https://github.com/phonicfactory/.github/blob/main/PHILOSOPHY.md). Where they disagree with this file, this file wins.

Kinship: contacts on AT Protocol Spaces. Read `README.md`, then `docs/prd.md` and
`docs/open-questions.md` before designing anything.

- npm workspaces, npm 12, Node 26. `npm run verify` runs every CI check; `npm test` and `npm run typecheck` run alone.
- Tests are colocated `*.test.ts`; import `describe`/`it`/`expect` from `vitest`, use `it`.
- Zod for every input and every DB row read. No `any`, no raw casts.
- Kinship uses the shared Bouncer service (`https://bouncer.bbthorson.workers.dev`, `did:web:bouncer.bbthorson.workers.dev#bouncer`) via `@phonicfactory/bouncer-client` and `@phonicfactory/bouncer-shared` (`com.phonicfactory.bouncer.*`). The standalone local broker has been retired.
- Bouncer stores no contact PII: DIDs, opaque space refs, namespaced list keys (`kinship:*`), token hashes, and push tokens only.
- Vault and Dunbar records are sealed on device; their plaintext shapes live in
  `packages/core` and `packages/dunbar`, never in a lexicon.
- Spaces beta details move fast. Check `docs/open-questions.md` before relying on a
  protocol name, and record what you verify there with a date.
