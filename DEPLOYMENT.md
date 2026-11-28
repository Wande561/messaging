# Deploying Engage

Engage is deployed as **one container on one origin**: the FastAPI app serves the built React SPA, the REST API and the WebSocket endpoint. One origin keeps session cookies, CORS and realtime WebSockets simple and reliable.

The repository includes:

- `Dockerfile` — multi-stage build of the frontend and backend.
- `render.yaml` — a Render Blueprint for the single service.
- `backend/Dockerfile` — API-only container if you prefer a split deployment.
- `backend/alembic/` — database migrations, including migration `0010`.

A separate Neon database named `engage-db` is provisioned for Engage on the Free plan in London (`lhr1`). Do not reuse the ServiceConnect database. The local `backend/.env` points at localhost and must not be used for a production migration.

## Recommended: Render single service

1. In Render, create a **Blueprint** from this repository. It reads `render.yaml` and builds the root `Dockerfile`.
2. Set the secret environment variables that `render.yaml` marks as `sync: false`:

   - `DATABASE_URL` — Engage's Neon pooled string, converted to `postgresql+psycopg://…`.
   - `FRONTEND_ORIGINS` — JSON array with the exact public origin, for example `["https://engage.onrender.com"]`.
   - `FRONTEND_BASE_URL` — the same origin, without a trailing slash. Used in verification and password-reset links.
   - `GOOGLE_CLIENT_ID` — the public OAuth client ID. It must match the value embedded in the frontend build (`.env.local`).
   - `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM_EMAIL`, `SMTP_USE_TLS`, `SMTP_USE_SSL`.
   - `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`.
   - `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` if browser push is enabled.

3. The container runs `alembic upgrade head` automatically before starting Uvicorn (`RUN_MIGRATIONS=true` by default). You can also run migrations manually from the Render shell:

   ```bash
   alembic upgrade head
   ```

4. Add the deployed origin to the Google OAuth client's **Authorized JavaScript origins**.
5. Open `/health` and confirm `{"status":"ok","database":"ok"}`.
6. Smoke-test registration, emailed verification, login, direct/group chat, attachment upload/download, avatar upload, and live message delivery.

`render.yaml` sets:

- `ENVIRONMENT=production`
- `SESSION_COOKIE_SAMESITE=lax` (safe because the app is same-origin)
- `ATTACHMENT_STORAGE=r2` (required for persistent attachments **and** avatars)
- `FRONTEND_DIST=/app/static`
- `FRONTEND_ORIGINS` and `FRONTEND_BASE_URL` supplied by you.

## Docker on another host

The root image works on any platform that supports long-lived HTTP and WebSocket connections:

```bash
docker build -t engage .
docker run --env-file production.env -p 10000:10000 engage
```

The container reads `PORT` (default `10000`), connects to `DATABASE_URL`, serves the SPA from `/app/static`, and exposes `/health`.

Deploy one replica while realtime state is in memory. Horizontal scaling requires a shared presence/delivery layer first.

## Google sign-in

The frontend embeds the public client ID from `src/messaging_frontend/.env.local` at build time. The backend reads `GOOGLE_CLIENT_ID` at runtime. Keep both values identical, and add the deployed origin to the OAuth client.

If you change the client ID, update `.env.local`, rebuild/redeploy the container, and update the backend environment variable.

## Persistence

- Database: Neon Postgres.
- Attachments and avatars: Cloudflare R2. Local disk is used only for development and is ephemeral on hosted platforms.
- Sessions: secure HttpOnly cookie, stored in Postgres.

## Optional split deployment

A Vercel frontend plus a separate API is possible, but it requires custom domains on the same registrable site or `SESSION_COOKIE_SAMESITE=none` and careful third-party-cookie handling, plus a backend that supports WebSockets. The single-origin container is the recommended and tested path.
