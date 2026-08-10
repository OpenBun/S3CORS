# S3 CORS API Manager

A stateless HTTP API for managing CORS configuration on S3-compatible buckets (AWS S3, Wasabi, DigitalOcean Spaces, MinIO, Bunny, Mega S4, etc.). Credentials are supplied per-request and are never persisted, logged, or returned. See `docs/PLAN.md` for the original design and `docs/IMPLEMENTATION_NOTES.md` for as-built details, deviations, and operational notes.

## Quick start

```bash
npm install
npm run keygen                # generates an encryption keypair; copy its output
cp .env.example .env           # then fill in API_KEY, ENCRYPTION_KEYS, ACTIVE_ENCRYPTION_KEY_ID
npm run build
npm start                      # or: npm run dev
```

Docs are served at `GET /api/docs` once the server is running.

## Testing

```bash
npm run typecheck
npm test
```

Unit tests run standalone. The MinIO-backed suite in `test/integration/minio.test.ts` auto-skips unless a MinIO instance is reachable at `MINIO_ENDPOINT` (default `http://127.0.0.1:9000`). Start one locally with the standalone testing compose file (not used in production):

```bash
docker compose -f docker-compose.minio.yml up -d
```

### Known provider limitation: MinIO Community Edition

The free `minio/minio` image does **not** implement the bucket-level CORS *write* APIs (`PutBucketCors` / `DeleteBucketCors`) — that's an Enterprise/AIStor-only feature. `GetBucketCors` still works correctly. Against community MinIO, this service correctly surfaces that gap as a normalized, non-retryable `NotImplemented` error rather than failing silently or retrying forever — see the integration tests for confirmation. Full create/update/delete round-trips require AWS S3, Wasabi, DigitalOcean Spaces, Bunny, Mega S4, or MinIO AIStor/Enterprise.

## Docker

```bash
cp .env.example .env   # fill in API_KEY, ENCRYPTION_KEYS, ACTIVE_ENCRYPTION_KEY_ID
docker compose up -d --build
```

`docker compose` automatically reads a `.env` file in the same directory to fill in the `${VAR}` placeholders in `docker-compose.yml`. The image includes a Docker-native `HEALTHCHECK` against `GET /health`, so any platform that reads container health status will show it correctly with no extra config.

This deployment is fully self-contained (no database, no bundled MinIO) — point it at your own S3-compatible bucket(s) by passing credentials/endpoint per request.

### Deploying on Easypanel

Easypanel App services build straight from the `Dockerfile` at the repo root:

1. Create an **App** service, point its source at this repository (Git/GitHub or upload), and leave the builder as **Dockerfile**.
2. Add the environment variables from `.env.example` (at minimum `API_KEY`, `ENCRYPTION_KEYS`, `ACTIVE_ENCRYPTION_KEY_ID`) under **Environment**.
3. Under **Domains**, set the target port to `3000`.
4. Deploy.

Alternatively, use a **Compose** service and paste the contents of `docker-compose.yml`.

### Deploying on Dockhand (or any Compose-based tool)

Deploy `docker-compose.yml` as a stack (Git-based or pasted directly), and supply the same environment variables through Dockhand's stack environment/secrets UI. No additional services or volumes are required.
