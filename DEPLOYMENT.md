# Vercel deployment

Engage follows the ServiceConnect deployment layout: create two Vercel projects from this repository, one for the frontend and one for the API. The frontend serves the React single page app and proxies `/api/*` to the API project. A separate Neon database named `engage-db` is already provisioned for Engage on the Free plan in London (`lhr1`). The ServiceConnect database is unrelated and remains untouched.

## Frontend project

Create a Vercel project named `engage-web` from this repository and set its Root Directory to `src/messaging_frontend`. Select Vite. The project-level `vercel.json` runs `vite build` (avoiding the local-only DFX `prebuild` script), publishes `dist`, forwards `/api/*` to `https://engage-api.vercel.app/api/*`, and sends all other routes to the SPA.

Set this build-time environment variable for Preview and Production:

- `VITE_GOOGLE_CLIENT_ID`: the public Google OAuth client ID. It must match the backend value.

No `VITE_API_BASE_URL` is needed when the API is available at `https://engage-api.vercel.app`. If Vercel assigns a different API domain, update the frontend rewrite destination in `src/messaging_frontend/vercel.json` to that exact domain and redeploy.

## API project

Create a second Vercel project named `engage-api` from the same repository and set its Root Directory to `backend`. Vercel's FastAPI support detects `app/main.py` and installs dependencies from `pyproject.toml`.

Set backend variables for Preview and Production:

- `DATABASE_URL`: the connection string for Engage's new Neon database, in SQLAlchemy `postgresql+psycopg://` format.
- `ENVIRONMENT=production`
- `FRONTEND_ORIGINS`: JSON array with the exact deployed frontend origin, such as `["https://engage-web.vercel.app"]`.
- `FRONTEND_BASE_URL`: that same frontend origin, used to build email links.
- `GOOGLE_CLIENT_ID`: same value as `VITE_GOOGLE_CLIENT_ID`.
- SMTP variables from `backend/.env.example` for verification and password reset email.
- `SESSION_COOKIE_SAMESITE=lax` for the Vercel frontend/API domains under `vercel.app`; production cookies are Secure and HttpOnly.
- R2 variables from `backend/.env.example` if uploaded files need persistent storage. Serverless local filesystem uploads are ephemeral.
- VAPID variables from `backend/.env.example` if browser push notifications are enabled.

Keep database, SMTP, R2, and VAPID secrets only in the API project's environment variables. Never add them to frontend variables or commit them to the repository.

## Database migration

Use the provisioned `engage-db` for Engage. Never reuse the ServiceConnect Neon database or point Alembic at a developer's local database. Review the migrations and verify the target database before running `alembic upgrade head`; deployment does not run migrations automatically.

## OAuth and release order

1. Connect `engage-db` to the API Vercel project so Vercel injects its connection settings; use the pooled Postgres URL and convert its scheme to `postgresql+psycopg://` if needed.
2. Create the API Vercel project, configure its environment, then deploy it.
3. Create the frontend Vercel project, set its environment, verify the API rewrite domain, then deploy it.
4. Add the deployed frontend origin to the Google OAuth client's authorized JavaScript origins; keep backend CORS restricted to that exact origin.
5. Configure SMTP before expecting registration verification or password reset emails to deliver.
6. Verify login, email links, cookies, uploads, and WebSocket reconnect behavior on the deployed domains.

Vercel serves FastAPI and WebSocket routes, but each connection is tied to a function instance and has duration limits. The current realtime manager is in-memory; multi-instance production presence and event delivery need shared coordination. The repository also has local uncommitted UI changes: a Git-connected deployment includes only pushed commits, while CLI deployment would upload the working tree.
