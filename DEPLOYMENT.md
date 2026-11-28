# Deploying Engage

Engage is live on Vercel as a **single project**:

- **Production:** https://engage-lac-one.vercel.app
- **Project:** `engage` under `wande561s-projects`
- **Database:** `engage-db` (Neon, London) connected through Vercel Storage
- **Migrations:** `0010_engage_hub` applied to production

The project serves the Vite SPA from Vercel’s static build and runs the FastAPI app as a single Vercel Function through `api/index.py`. The browser uses the same origin for `/` and `/api`, so session cookies, CORS and WebSockets stay simple.

## Configuration in the repository

- `vercel.json` — builds `src/messaging_frontend`, publishes `src/messaging_frontend/dist`, routes `/api/*` and `/health` to `api/index.py`, and falls back to the SPA.
- `api/index.py` — Vercel entrypoint that exports the existing FastAPI `app`.
- `requirements.txt` — backend dependencies for the function.
- The `engage-db` Neon resource is connected and injects `DATABASE_URL` and related Postgres variables.
- `backend/app/core/config.py` normalises Neon/Vercel `postgres://` and `postgresql://` URLs to `postgresql+psycopg://`.

Current production environment variables include:

- `ENVIRONMENT=production`
- `SESSION_COOKIE_SAMESITE=lax`
- `ATTACHMENT_STORAGE=r2`
- `FRONTEND_ORIGINS=["https://engage-lac-one.vercel.app"]`
- `FRONTEND_BASE_URL=https://engage-lac-one.vercel.app`
- `GOOGLE_CLIENT_ID` and `VITE_GOOGLE_CLIENT_ID`
- R2 credentials
- VAPID credentials

`VITE_GOOGLE_CLIENT_ID` must be present at build time. It is set in Vercel; `.env.local` is not uploaded to Vercel.

## First use

The production database was freshly migrated and is empty. Create the first account with Google after adding the production origin, or with email after SMTP is configured.

## Remaining account-level setup

1. **SMTP is not configured in production.** Email/password registration creates the account, but verification and password-reset emails cannot be delivered until `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM_EMAIL`, `SMTP_USE_TLS` and `SMTP_USE_SSL` are set in Vercel. Existing Google sign-in is unaffected.
2. **Add the production origin to Google OAuth.** In the Google Cloud console, add `https://engage-lac-one.vercel.app` to the OAuth client’s authorised JavaScript origins. The Google button is visible, but Google will reject sign-in from an unregistered origin.

Once SMTP is configured, redeploy so the function picks up the variables:

```bash
npx vercel deploy --prod
```

## Redeploying

The local directory is linked to the Vercel project (`.vercel`, ignored by Git):

```bash
npx vercel deploy --prod
```

To deploy automatically on Git pushes, connect the GitHub repository:

```bash
npx vercel git connect
```

## Realtime

Vercel supports the FastAPI WebSocket endpoint with function duration limits; the client reconnects automatically. The current realtime manager is in memory, so presence/typing state across multiple function instances is best-effort. For strict multi-instance presence, move the realtime manager to a shared service. Message sending also falls back to the REST endpoint.

## Optional container deployment

The root `Dockerfile`, `backend/Dockerfile` and `render.yaml` remain available for a single-origin persistent container on Render or another Docker host. The Vercel project is the active deployment.
