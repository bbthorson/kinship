# Spaces Benchmark Harness (`tools/spaces-bench`)

Standalone end-to-end verification and scaling benchmark pairing the real `@atproto/pds@0.7.3`
server with the real `apps/broker` Hono app over an in-memory local PLC directory. Kept outside
the root npm workspaces so `npm ci`, `npm test`, `npm run typecheck`, and CI stay fast.

## What it runs

1. **1-on-1 end-to-end (`0002`, `0003`, `open-questions.md`):**
   - `getServiceAuth` with custom `lxm = app.kinship.broker.*` accepted by `apps/broker`.
   - Real PDS `atproto-proxy: <brokerDid>#kinship_broker` for `GET` (`listAllowlist`) and `POST`
     (`registerDevice`, `watchSpaces`, `ackChanges`, `unregisterDevice`).
   - 2-bundle (5-space) first-subscribe latency (sequential & concurrent) vs. the 1.5 s target.
   - `@atproto/lex-space@0.2.0` (`createSpace`, `putRecord`, `openSpace` with `notifyRegistrationProvider`,
     MAC-verified `getRecord`).
   - `checkAccess`, `confirmRegistration`, live `repoWrite` relay via `notifySpaceUpdate`,
     `listChanges`, and proxied `ackChanges`.
   - Forced lapsed registration → `registrationExpired` notice delivery and re-subscribe.
   - Revocation (`SpaceNotFound` on next `authorizeSpaceSync`, plus broker `400` watch drop).
2. **Model B+ `M × K` cold-join fan-out (`docs/groups-v1.md` § 6):**
   - `M = 25, 50, 100, 250` members (split across two PDSes) × `K = 3` managed spaces.
   - Local wall-clock, first-10-contacts time, per-space p50/p95, broker `checkAccess` p50/p95,
     and WAN RTT projections (60 ms / 100 ms LTE).
3. **Per-space watch registration scaling (`docs/groups-v1.md` § 6):**
   - `N = 50, 100, 250, 500` watches on one Channel space; active `notifySpaceUpdate` fan-out
     and lapsed `registrationExpired` fan-out timings.
4. **PDS CORS preflight & exposed MAC headers (`docs/groups-v1.md` § 6):**
   - `OPTIONS` preflight + real cross-origin `getRecord` with `Accept-Signature` against local
     `@atproto/pds@0.7.3` (plus non-fatal check against live `morel.us-east.host.bsky.network`).

## Running

Node 22 and npm 12 (from the repo root):

```bash
npm --prefix tools/spaces-bench install
npm --prefix tools/spaces-bench install-scripts approve better-sqlite3
npm --prefix tools/spaces-bench rebuild better-sqlite3
npm --prefix tools/spaces-bench run bench
```

(`better-sqlite3` is a native module required by `@atproto/pds`; npm 12 skips install scripts
by default until approved.)
