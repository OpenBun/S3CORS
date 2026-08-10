# Implementation Notes (as-built)

This document records what was actually built, why, and what deviated from `docs/PLAN.md` during implementation. Read this before making further changes — it's meant to save a future session (human or AI) from re-discovering the same gotchas.

## Status

Fully implemented, tested, and deployment-ready. All todos from the implementation plan are complete: scaffolding, encryption, SSRF guard, CORS service, bulk processor, schemas, auth, routes, app assembly, Docker/Compose, unit tests, MinIO integration tests, and a production build/smoke test all pass.

## Tech stack (exact pinned versions)

These were the latest official versions available at implementation time (verified against the npm registry, not assumed from training data):

- `fastify` ^5.11.3, `@fastify/rate-limit` ^11.2.0, `@fastify/swagger` ^9.8.1, `@fastify/swagger-ui` ^6.1.1
- `@aws-sdk/client-s3` ^3.1106.0
- `zod` ^4.4.3 (major v4 — API has breaking changes vs v3, see "Zod v4" below)
- `libsodium-wrappers` ^0.8.4 (no `@types/libsodium-wrappers` — deprecated, the package ships its own types now)
- `p-limit` ^7.3.1, `ipaddr.js` ^2.5.0, `dotenv` ^17.4.2, `pino` ^10.3.1
- `typescript` ^7.0.2 (major v7 — native/Go-ported compiler; CLI usage unchanged for our purposes)
- `@types/node` ^22.20.1 — deliberately pinned to the 22.x line to match the actual Node runtime (22.22.1), not npm's global "latest" (26.x), to avoid type-checking against APIs that don't exist in the runtime actually used.
- `tsx` ^4.23.12, `vitest` ^4.1.10

If bumping any of these later, re-verify peer-compatibility (e.g. `@fastify/*` plugins pin to `fastify ^5.x`) and re-run the full test suite — several of these majors (zod 4, typescript 7) have real breaking changes that were already worked around once (see below).

## Key deviations / discoveries during implementation

### 1. Zod v4 API usage
Written against v4's non-deprecated API: `z.url()` instead of `z.string().url()`, `.superRefine()` (still supported, though `.check()` is the new preferred API — kept `.superRefine()` for reliability since it was directly verified to work). `ZodError` no longer extends `Error` — error handling code checks `instanceof z.ZodError` / reads `err.issues` (not `err.errors`).

### 2. TypeScript 7 / native compiler
`tsc` CLI behavior was unchanged for our use (`--noEmit`, project builds); no code changes were needed beyond normal type fixes.

### 3. Build output layout — two tsconfigs
- `tsconfig.json` — used for `npm run typecheck` and `vitest`; includes `src`, `scripts`, and `test`.
- `tsconfig.build.json` — used only by `npm run build`; extends the base config but sets `rootDir: src`, `include: ["src"]` so the compiled output lands at `dist/server.js` (not `dist/src/server.js`), and test/script files are never shipped into the Docker image.

### 4. AWS SDK v3 checksum defaults break S3-compatible providers
Recent `@aws-sdk/client-s3` versions default to always attaching flexible-checksum headers (`requestChecksumCalculation`/`responseChecksumValidation` = `WHEN_SUPPORTED`). Many S3-compatible providers (confirmed with MinIO) reject these with `NotImplemented: A header you provided implies functionality that is not implemented`. Fixed in `src/services/s3Client.ts` by explicitly setting both to `WHEN_REQUIRED`. **Do not remove this** — it's required for broad provider compatibility, which is the whole point of this service.

### 5. MinIO Community Edition does not support bucket CORS write APIs
Confirmed via research and integration testing: the free `minio/minio` image returns `NotImplemented` for `PutBucketCors`/`DeleteBucketCors` — bucket-level CORS is an Enterprise/AIStor-only feature there. `GetBucketCors` on an unconfigured bucket still works and correctly returns `NoSuchCORSConfiguration`. Because of this:
- `NotImplemented` was added to the non-retryable error code list in `src/utils/errors.ts` (retrying a permanent capability gap is pointless).
- `test/integration/minio.test.ts` is written against this real, confirmed behavior — it verifies connectivity/signing work and that the capability gap surfaces as a clean, normalized, non-retryable error, rather than asserting a full create/read/delete round-trip (which is impossible against community MinIO).
- Full CRUD round-trips need AWS S3, Wasabi, DigitalOcean Spaces, Bunny, Mega S4, or MinIO AIStor/Enterprise — not community MinIO.

### 6. Encryption design actually implemented
Public-key (libsodium sealed box, X25519) encryption as planned — no shared symmetric secret. `GET /api/v1/public-key` returns the active key; callers encrypt `{accessKeyId, secretAccessKey}` client-side and send it as `encryptedCredentials: {keyId, data}`. `ENCRYPTION_REQUIRED` (default should be `true` in production) rejects plaintext credentials. Key rotation is `npm run keygen` + updating `ENCRYPTION_KEYS`/`ACTIVE_ENCRYPTION_KEY_ID` + redeploy — intentionally no dashboard/UI (see `docs/PLAN.md` for the reasoning).

### 7. Deployment target changed mid-project: generic (Easypanel/Dockhand/anywhere), no bundled MinIO
The original scaffold included a MinIO service in `docker-compose.yml` under a `test` profile. This was later split out:
- `docker-compose.yml` — production deployment, app only, reads env vars via `.env`/platform UI, has a Docker-native `HEALTHCHECK` (`wget` against `/health`, busybox already present in `node:22-alpine`).
- `docker-compose.minio.yml` — local/CI-only MinIO instance for integration testing, not part of any deployment path.
- `Dockerfile` — added `HEALTHCHECK` instruction and `ENV PORT=3000` default so any generic Docker host/platform can determine readiness without extra config.
- README documents explicit Easypanel (App-via-Dockerfile or Compose service) and Dockhand (compose stack) deployment steps.

## Project structure (as-built)

```
src/
  server.ts, app.ts
  config/env.ts               — zod-validated env config, frozen singleton
  routes/{health,publicKey,cors}.ts
  schemas/cors.schema.ts      — zod v4 request schemas
  services/
    encryption.ts             — libsodium sealed-box keypair/encrypt/decrypt
    ssrfGuard.ts               — DNS resolution + ipaddr.js private-range check
    s3Client.ts                — S3Client factory (checksum WHEN_REQUIRED fix lives here)
    corsService.ts             — get/put/delete CORS, NoSuchCORSConfiguration handling
    bulkProcessor.ts           — p-limit concurrency, MAX_BULK_BUCKETS enforcement
    credentials.ts             — resolves plaintext vs encryptedCredentials
  middleware/auth.ts           — timing-safe Bearer API key check
  utils/{logger.ts,errors.ts}  — pino redaction, AppError, mapS3Error, retryability
scripts/generate-keypair.ts    — operator CLI for key rotation (run via `npm run keygen`)
test/
  setup.ts                     — seeds a real libsodium test keypair into env vars
                                  *before* config.ts is ever imported (config is a
                                  frozen singleton computed at first import — env vars
                                  set after that point have no effect on tests)
  unit/*.test.ts                — 30 tests: encryption, ssrfGuard, schema, errors, bulkProcessor
  integration/minio.test.ts     — self-skips if MINIO_ENDPOINT unreachable
docs/
  PLAN.md                       — original pre-implementation design plan
  IMPLEMENTATION_NOTES.md        — this file
```

## Testing

```bash
npm run typecheck
npm test              # unit tests always run; MinIO integration test auto-skips if unreachable
npm run build
```

To exercise the MinIO integration suite: `docker compose -f docker-compose.minio.yml up -d`, then `npm test` (default `MINIO_ENDPOINT=http://127.0.0.1:9000`, override via env if needed).

## Known limitations / deferred work

Unchanged from `docs/PLAN.md`'s "Future Enhancements": async bulk jobs, webhook notifications, multiple scoped API keys, Prometheus metrics, provider presets, CORS templates, dry-run mode. None of these are implemented; don't assume they exist.

Single static `API_KEY` only — no multi-tenant key management, by design (would require introducing persistence, which is explicitly out of scope).

## Operating quick-reference

- Generate/rotate encryption keys: `npm run keygen` -> merge output into `ENCRYPTION_KEYS`, keep the old key during a rotation grace period, then flip `ACTIVE_ENCRYPTION_KEY_ID`.
- Local run: `.env` (from `.env.example`) -> `npm run build` -> `npm start`, or `npm run dev` for hot reload.
- Deploy: `docker compose up -d --build` (generic), or see README's Easypanel/Dockhand sections.
- If you see `NotImplemented` errors against a specific provider, check whether that provider actually supports the S3 bucket CORS API before assuming a bug in this service (see MinIO note above).

## 8. Added: public `webapp/` consuming the API (BFF pattern)

A separate, self-contained app was added at `webapp/` -- a public single-page CORS editor with no login. It is a plain Node.js + Fastify backend (no TypeScript, no build step, deliberately minimal) that:

- Reads its own `webapp/.env` (`S3CORS_API_URL`, `S3CORS_API_KEY`, `PORT`) and never exposes `S3CORS_API_KEY` to the browser.
- Serves a static vanilla-HTML/JS/CSS frontend from `webapp/public/` (no framework, no build step).
- Proxies `POST /api/cors/get`, `POST /api/cors`, `POST /api/cors/delete`, `POST /api/cors/bulk`, `POST /api/cors/bulk/delete` to the real API's `/api/v1/*` endpoints.
- Performs the sealed-box encryption of `accessKeyId`/`secretAccessKey` itself (`webapp/lib/upstreamClient.js`, using the same `libsodium-wrappers` sealed-box scheme as the main API), fetching and caching the main API's public key via `GET /api/v1/public-key`, with a one-shot cache-bust retry if the upstream reports `UnknownEncryptionKeyId` (covers key rotation).

This exists specifically to solve a real problem: a pure static frontend calling the main API directly from the browser would either need the manager `API_KEY` baked into public JS (a full auth bypass -- anyone can read it via dev tools) or a separate weaker public auth scheme. Giving the webapp its own tiny backend keeps the manager `API_KEY` and the encryption step entirely server-side, while the webapp itself stays intentionally open (no login) since bucket credentials the end user enters are never persisted anywhere by either service.

Deploy standalone (`webapp/docker-compose.yml`) or as a second service in the root `docker-compose.yml` pointed at the API over the internal Docker network -- see `webapp/README.md`.
