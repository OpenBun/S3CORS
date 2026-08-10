# S3 CORS API Manager — Implementation Plan

## Problem Statement
Build a stateless HTTP API that lets a calling application create/read/delete S3 bucket CORS configurations across multiple S3-compatible providers (AWS, Wasabi, DigitalOcean Spaces, MinIO, Bunny, Mega S4), without this service ever persisting credentials, bucket names, or CORS rules. Must support bulk operations across hundreds of buckets with controlled concurrency, and must protect in-flight credentials via public-key encryption rather than a shared secret.

## Current State
`/home/projects/S3CORS` is an empty project with only a `docs/` folder created. No code exists yet. This is a greenfield build.

## Architecture
Single Node.js + TypeScript + Fastify process, horizontally scalable, no database.

```
Caller App --(encrypted creds + plaintext bucket/rules)--> Fastify API --AWS SDK v3--> S3-compatible provider
```

Each request builds a fresh `S3Client` from caller-supplied fields, performs one SDK call (or N calls for bulk), and discards the client. No field is written to disk, DB, cache, or logs.

## Credential Encryption Design
Use asymmetric encryption instead of a shared symmetric key, so the caller never needs to hold a secret in common with this service:

- Library: `libsodium-wrappers` (sealed box: X25519 + XSalsa20-Poly1305).
- This service owns one or more keypairs. Private keys never leave the service (env var / mounted secret). Public keys are exposed via `GET /api/v1/public-key` (returns `{keyId, publicKey}` for the currently active key), protected by the same manager `API_KEY` auth as other endpoints.
- Callers encrypt only the sensitive fields (`accessKeyId`, `secretAccessKey`) into a single `encryptedCredentials` field (base64) using the fetched public key. `endpoint`, `region`, `bucket(s)`, and `rules` stay plaintext JSON since they're not secret.
- Request schema supports both plaintext (`accessKeyId`/`secretAccessKey`) and `encryptedCredentials` for local/dev testing. `ENCRYPTION_REQUIRED=true` (recommended default for prod) rejects plaintext credential fields with `400`.
- Key rotation: a CLI script (`scripts/generate-keypair.ts`) generates a new keypair. Operator adds it to the key store env/secret, sets it as active, and keeps the previous private key for a grace period so in-flight requests (encrypted against the old public key) still decrypt. No admin UI/dashboard needed — rotation is a redeploy, consistent with the stateless, no-DB constraint.
- Key store shape: `ENCRYPTION_KEYS` env var (or mounted secret file) = JSON array of `{keyId, publicKey, privateKey}`; `ACTIVE_ENCRYPTION_KEY_ID` selects which key is handed out by `/public-key` and used for new encryption guidance. Decryption tries the keyId embedded in the request payload against all known keys.

## API Design (refinements over original PRD)
Endpoints (all except `/health` require `Authorization: Bearer API_KEY`):

```
GET    /api/v1/public-key       -> current encryption public key
POST   /api/v1/cors/get         -> read CORS (GetBucketCorsCommand)
POST   /api/v1/cors             -> create/update CORS (PutBucketCorsCommand)
DELETE /api/v1/cors             -> delete CORS (DeleteBucketCorsCommand)
POST   /api/v1/cors/bulk        -> bulk create/update
POST   /api/v1/cors/bulk/delete -> bulk delete
GET    /health                  -> unauthenticated liveness check
GET    /api/docs                -> Swagger UI
```

Kept as originally specified (single-bucket GET-as-POST and DELETE-with-body) — both are supported by standard HTTP clients/servers when not relying on browser `fetch` GET-body restrictions; DELETE-with-body is a well-established pattern (e.g. Elasticsearch API).

Refinements:
- `NoSuchCORSConfiguration` on delete/bulk-delete is treated as a successful no-op, not a failure (idempotent delete).
- Validate `endpoint` is a well-formed URL and `AllowedMethods` values are within `{GET,PUT,POST,DELETE,HEAD}` before calling out to the provider.
- `region` defaults to `us-east-1` when omitted, since many S3-compatible providers ignore/don't require a real region.
- Bulk endpoints pass through unrecognized provider error codes/messages verbatim rather than forcing them into the enumerated AWS error list, since Bunny/Mega S4/etc. may return non-standard codes.

## Security Refinements
- SSRF: resolve the `endpoint` hostname to its IP(s) at request time and check those resolved IPs against private/link-local/loopback ranges — not just the literal hostname string — to close DNS-rebinding gaps. Controlled by `ALLOW_PRIVATE_ENDPOINTS`.
- Retries: use AWS SDK v3's built-in `StandardRetryStrategy` (`maxAttempts` client config) instead of hand-rolled retry logic — it already implements jittered exponential backoff for retryable errors (429/5xx/`SlowDown`/timeouts) and skips non-retryable ones (`AccessDenied`, `InvalidAccessKeyId`, `SignatureDoesNotMatch`, `NoSuchBucket`).
- Rate limiting: `@fastify/rate-limit` with a stricter, separate limit bucket for `/cors/bulk*` routes than single-bucket routes.
- Logging: Pino with a redaction list covering `accessKeyId`, `secretAccessKey`, `encryptedCredentials`, `Authorization`. Bucket names loggable unless `LOG_BUCKET_NAMES=false`.

## Bulk Processing Refinements
- Concurrency via a small worker-pool (e.g. `p-limit`) reading `BULK_CONCURRENCY`.
- Lower default `MAX_BULK_BUCKETS` to 500 (from 1000) to keep worst-case synchronous request duration within typical reverse-proxy timeout windows (~30-60s); document the expected duration formula (`buckets / concurrency * avg_latency`) so operators can tune proxy timeouts or the max.
- `REQUEST_TIMEOUT_MS` env var applied to the Fastify server and documented as needing to be below any upstream load balancer timeout.
- Bulk response always includes per-bucket `success`/`error`, and top-level `success` is `true` only if all buckets succeeded (as originally specified).

## Project Structure
```
S3CORS/
  src/
    server.ts
    app.ts
    config/env.ts
    routes/{cors.ts,health.ts,publicKey.ts}
    schemas/cors.schema.ts
    services/{s3Client.ts,corsService.ts,bulkProcessor.ts,encryption.ts,ssrfGuard.ts}
    middleware/auth.ts
    utils/{errors.ts,logger.ts}
  scripts/generate-keypair.ts
  test/{unit,integration}
  docs/PLAN.md
  Dockerfile
  docker-compose.yml
  package.json / tsconfig.json / .env.example
```

## Environment Variables
```
PORT=3000
NODE_ENV=production
API_KEY=change-me
ENCRYPTION_REQUIRED=true
ENCRYPTION_KEYS=[{"keyId":"k1","publicKey":"...","privateKey":"..."}]
ACTIVE_ENCRYPTION_KEY_ID=k1
BULK_CONCURRENCY=10
MAX_BULK_BUCKETS=500
MAX_RETRIES=3
ALLOW_PRIVATE_ENDPOINTS=false
RATE_LIMIT_MAX=100
RATE_LIMIT_WINDOW=1m
BULK_RATE_LIMIT_MAX=10
LOG_BUCKET_NAMES=true
BODY_LIMIT_BYTES=1048576
REQUEST_TIMEOUT_MS=30000
```

## Testing Strategy
- Unit tests (Vitest/Jest) for schema validation, SSRF guard, encryption/decryption round-trip, error normalization.
- Integration tests spinning up a MinIO container (docker-compose test profile) to exercise real `PutBucketCors`/`GetBucketCors`/`DeleteBucketCors` calls end-to-end for single and bulk endpoints.

## Docker & Deployment
Single-container deployment as originally specified (`docker compose up -d`), with encryption keys supplied via mounted secret or env var rather than baked into the image.

## Key/API Key Management (no dashboard)
Managed entirely via environment variables / secrets manager:
- `API_KEY` rotated by updating the env var and redeploying.
- Encryption keypairs rotated via `scripts/generate-keypair.ts` + redeploy, with a grace-period overlap for the previous private key.
- No admin UI is built for MVP; if multi-tenant self-service key issuance is needed later, revisit as a Future Enhancement (would require introducing minimal persistence, which is currently out of scope).

## Future Enhancements (unchanged from PRD, deferred)
Async bulk jobs, webhook notifications, multiple scoped API keys, Prometheus metrics, provider presets, CORS templates, dry-run mode.
