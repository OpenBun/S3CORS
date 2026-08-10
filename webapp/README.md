# S3 CORS Manager -- Web App

A public single-page app for the S3 CORS API Manager. No login required.
It never sends the manager `API_KEY` or a raw encryption public key to the
browser: this backend holds the key, fetches/caches the encryption public
key, and encrypts bucket credentials server-side before forwarding requests
to the real API.

```
Browser (plaintext creds over HTTPS) -> webapp backend (encrypts, holds API_KEY)
  -> S3 CORS Manager API (encrypted creds) -> S3-compatible bucket
```

## Quick start

```bash
npm install
cp .env.example .env   # set S3CORS_API_URL and S3CORS_API_KEY
npm start
```

Open `http://localhost:4000`.

## Docker

Standalone:
```bash
cp .env.example .env
docker compose up -d --build
```

Or add it as a second service in the main project's root `docker-compose.yml`
(so it can reach the API over the internal Docker network instead of a public
URL) by pointing `S3CORS_API_URL` at `http://s3-cors-manager:3000` and adding:

```yaml
  s3-cors-webapp:
    build: ./webapp
    restart: unless-stopped
    ports:
      - "4000:4000"
    environment:
      S3CORS_API_URL: http://s3-cors-manager:3000
      S3CORS_API_KEY: ${API_KEY}
```

## Security notes

- No authentication on this webapp itself, by design -- anyone with the URL
  can use it. What protects the underlying S3CORS API is that this backend
  (not the browser) holds `S3CORS_API_KEY`.
- Bucket credentials are held only in browser memory (form fields) and this
  backend's request handling -- never written to disk, logs, or any storage.
- Consider putting this webapp behind your own access control (VPN, IP
  allowlist, basic auth at a reverse proxy) if "public" is broader than you
  actually want.
