# Engage API

FastAPI and PostgreSQL service for the Engage migration. Phases 2 to 4 add authentication, profiles/discovery, conversations, messaging, delivery/read watermarks, WebSocket events, presence, typing indicators, and group conversations. Phase 7 adds privacy controls, blocking, password management and safe account deletion. Phase 8 adds privacy-aware online presence, last-seen timestamps and typing indicators. Phase 9 adds Web Push notifications, attachments (Cloudflare R2 with local development fallback), replies, reactions, forwarding, message deletion, conversation controls, and group administration. Legacy DFX, Motoko, ledger, and canister configuration remain in the repository and are not changed by this service.

## Local setup

Requires Python 3.11+, PostgreSQL 16 (local cluster or Docker Compose), and Node 20.19+ for the frontend. The repository pins Node 22 in `.nvmrc`.

```bash
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -e '.[dev]'
cp .env.example .env
docker compose up -d db   # or use an existing local PostgreSQL 16 cluster
alembic upgrade head
uvicorn app.main:app --reload
```

The API is available at `http://localhost:8000`; OpenAPI docs are at `/docs`. The Vite frontend runs at `http://localhost:3000` and proxies `/api` to the FastAPI service. Set up a Google OAuth web client whose authorized JavaScript origin includes the frontend origin, then set `GOOGLE_CLIENT_ID` in `backend/.env` and the matching public identifier in `src/messaging_frontend/.env.local` as `VITE_GOOGLE_CLIENT_ID`. Google sign-in stays disabled with a clear notice until that identifier is present.

### Local email

Development uses [Mailpit](https://mailpit.axllent.org/) as the SMTP catcher, so verification and reset links never leave the machine:

```bash
mailpit --smtp 127.0.0.1:1025 --listen 127.0.0.1:8025
```

Then set `SMTP_HOST=127.0.0.1`, `SMTP_PORT=1025`, `SMTP_FROM_EMAIL=no-reply@engage.local`, and both TLS flags to `false`. Captured mail is visible at `http://127.0.0.1:8025`. On this workstation Mailpit is installed as the `mailpit.service` user unit (`systemctl --user status mailpit`).

## Authentication endpoints

- `POST /api/auth/register`: create an email/password account and send email verification.
- `POST /api/auth/login`: verify credentials and set an HttpOnly session cookie.
- `POST /api/auth/google`: verify a Google ID token on the server and sign in or create a Google account.
- `POST /api/auth/link/google`: link a verified Google identity to the currently authenticated account. Matching email addresses alone never trigger linking.
- `POST /api/auth/verify-email`: consume a single-use verification token.
- `POST /api/auth/password-reset/request`: send a reset link when an eligible account exists; response does not reveal account existence.
- `POST /api/auth/password-reset/confirm`: consume a single-use reset token, update the Argon2 password hash, and revoke active sessions.
- `GET /api/auth/me`: return the authenticated account; rejects missing, expired, or revoked sessions.
- `PATCH /api/auth/me/profile`: update username and status for the authenticated account to preserve the existing settings form.
- `POST /api/auth/logout`: invalidate the server-side session and clear the cookie.
- `GET /health`: check API and database connectivity.

## Profile and discovery endpoints

- `GET /api/users/me`: return the authenticated user's private profile.
- `PATCH /api/users/me`: update username, display name, bio, or status. Ownership comes from the session; supplied user IDs are rejected.
- `PUT /api/users/me/avatar`: upload a profile picture as multipart form data. JPEG, PNG, GIF, and WebP up to `MAX_AVATAR_BYTES` are accepted, validated by magic bytes and decoded with Pillow, downscaled to at most `AVATAR_MAX_DIMENSION`, and re-encoded as WebP with a random filename.
- `GET /api/users/search?q=...&page=1&page_size=10`: case-insensitive search across username and display name, excluding the caller and suspended accounts.
- `GET /api/users/suggestions?q=...`: up to eight prefix matches for search suggestions.
- `GET /api/users/{username}`: public profile that never includes email, password hash, verification state, or session data.
- `GET /api/users/{username}/avatar`: serve the uploaded avatar, or redirect to the provider picture when no upload exists.
- `DELETE /api/users/me/avatar`: remove the uploaded picture and provider picture.

Profile image binaries live under `UPLOAD_DIR`; `profile_images` stores the storage key, content type, size, dimensions, checksum, and sanitized original filename. Usernames are unique case-insensitively via a functional database index.

## Privacy, blocking and account management

- `GET/PATCH /api/users/me/settings`: discoverability, profile visibility (`everyone` / `registered` / `private`), whether new conversations may include the user, and presence privacy (`show_online_status`, `show_last_seen`).
- `GET /api/users/me/security`: email verification, password availability, Google link status and active session count.
- `POST /api/auth/change-password`: current password required; all sessions are invalidated and a fresh session cookie is issued.
- `GET /api/users/me/blocked`, `POST /api/users/me/blocked`, `DELETE /api/users/me/blocked/{user_id}`: manage blocks.
- `POST /api/attachments`, `DELETE /api/attachments/{id}`, `GET /api/attachments/{id}`: upload (pending), remove pending, and download with conversation-membership checks.
- `GET /api/push/public-key`, `POST/DELETE /api/push/subscribe`: Web Push subscription management.
- `DELETE /api/users/me`: soft-deletes the account. The username/email/profile are anonymised, avatar and identities are removed, and sessions are revoked, while the user row and message history are retained with the sender shown as “Deleted user”.

Privacy is enforced server-side: non-discoverable and blocked users disappear from search/suggestions; private profiles return 404 to other users; registered-only profiles require a session; blocked pairs cannot create direct or group conversations or send messages over REST/WebSocket. Existing conversations stay readable, and conversation DTOs expose `can_send`, `blocked_by_me` and `blocked_me`.

## Conversation and messaging endpoints

- `POST /api/conversations`: body `{participant_id}`. Creates a direct conversation or returns the existing one (201 created, 200 reused). Self-conversations and suspended targets are rejected.
- `POST /api/conversations/group`: body `{title, participant_ids}` (2 to 50 other users). Creates a group conversation.
- `GET /api/conversations`: conversations for the authenticated user, ordered by latest activity. Each item includes all participants, `other_participant` for direct chats, `title` for groups, `last_active_at`, the latest message, and `unread_count`.
- `GET /api/conversations/{id}`: conversation detail; non-members receive 404.
- `GET /api/conversations/{id}/messages?limit=30&before=<ISO>&before_id=<uuid>`: participant-only history in chronological order. Pages return `items`, `has_more`, `next_before`, and `next_before_id`. The composite cursor is deterministic even when two messages share a timestamp.
- `POST /api/conversations/{id}/messages`: body `{content}` (trimmed, 1 to 4000 characters). The sender is always the authenticated user; client-supplied sender IDs are rejected.
- `POST /api/conversations/{id}/read`: marks the conversation read up to now, or up to `{message_id}` when supplied. Updates `last_read_at` (and `last_delivered_at`).
- `GET /api/conversations/unread-count`: total unread plus a per-conversation breakdown.
- `DELETE /api/conversations/{id}/messages/{message_id}`: soft-delete the sender's own message.
- `POST/DELETE /api/conversations/{id}/messages/{message_id}/reactions[/emoji]`: reactions.
- `POST /api/conversations/{id}/messages/{message_id}/forward`: forward to another conversation.
- `POST /api/conversations/{id}/unread`: reset the read watermark to make the latest incoming message unread.
- `PATCH /api/conversations/{id}/mute|archive|pin`: per-participant conversation flags.
- `POST /api/conversations/{id}/clear`: per-user clear (database history retained for others).
- `PATCH /api/conversations/{id}` and `POST/DELETE /api/conversations/{id}/participants[/user]`, `POST /api/conversations/{id}/leave`: group rename, add, remove and leave (admins only where applicable).

Message responses include `is_mine`, `is_delivered`, `is_read`, and `status` (`sent`, `delivered`, `read`). Fetching history or opening a socket advances the recipient's `last_delivered_at`; reading advances `last_read_at`. For outgoing messages the status reflects all other participants; for incoming messages it reflects the current user.

Direct conversations carry a canonical `direct_key` (`lower-uuid:higher-uuid`) with a unique index, so concurrent create requests cannot produce duplicates. Migration `0005_realtime_groups` merges any legacy duplicate direct conversations by moving messages and combining watermarks before deleting the empty duplicate rows.

## Realtime

`GET /api/ws` upgrades to a WebSocket. Authentication uses the same HttpOnly session cookie and the same exact-origin allowlist as CORS; the session expiry is carried into the connection and checked without extra database queries.

Every event uses the same envelope:

```json
{"type": "message.new", "event_id": "<uuid>", "timestamp": "<ISO-8601>", "...": "event-specific fields"}
```

Client → server events:
- `{"type":"message.send","conversation_id":"<uuid>","content":"...","client_message_id":"<1-64 chars>"}`
- `{"type":"conversation.join","conversation_id":"<uuid>"}`
- `{"type":"conversation.leave","conversation_id":"<uuid>"}`
- `{"type":"typing.started","conversation_id":"<uuid>"}`
- `{"type":"typing.stopped","conversation_id":"<uuid>"}`
- `{"type":"ping","timestamp":<client timestamp>}`

Server → client events:
- `connection.established`: `user_id`, auto-joined `conversation_ids`, heartbeat interval.
- `connection.error`: `code`, `detail`, optional `client_message_id`.
- `conversation.joined` / `conversation.left` / `conversation.created`.
- `message.accepted`: the send request passed validation and is being persisted.
- `message.acknowledged`: persistence succeeded; includes `message`, `message_id`, `client_message_id`, `duplicate`.
- `message.new`: persisted message broadcast to authorized room members.
- `message.delivered`: a recipient client received the message or advanced its delivery watermark.
- `message.delivery_failed`: `code` (`invalid_content`, `forbidden`, `rate_limited`, `persistence_failed`), `detail`.
- `message.read`: recipient read watermark advanced.
- `typing.started` / `typing.stopped`, `presence.online` / `presence.offline` / `presence.last_seen`, `pong`.

Sending over the socket validates membership, validates and rate-limits content (30 messages per 60 seconds per connection), sends `message.accepted`, persists in PostgreSQL, then sends `message.acknowledged` and broadcasts `message.new`. Nothing is broadcast before the transaction commits. `client_message_id` is unique per sender, so reconnect retries and REST fallbacks cannot duplicate a message. The REST endpoint accepts the same optional `client_message_id` and returns 200 with the existing message on replay.

Connections are auto-joined to all of the user’s conversations on connect; explicit joins verify membership server-side. A heartbeat task closes sockets that are inactive for 75 seconds (code 4408) or whose session expired (code 4401) without database queries.

Missed messages are recovered with `GET /api/conversations/{id}/messages/recovery?after_id=<message-id>&limit=100`, which returns messages strictly after that ID using the composite `(created_at, id)` cursor. The client keeps the last message ID and calls this after reconnect; replay is idempotent.

Presence is derived from the in-process socket registry: first connection emits `presence.online`, only the final disconnect emits `presence.offline` and persists `users.last_seen_at`, and the disconnect also emits `presence.last_seen` when the user allows it. Stale sockets and expired sessions are closed by the heartbeat task and follow the same cleanup path. Heartbeats do not write to PostgreSQL.

Typing state is memory-only, expires after five seconds server-side, and is cleared when the sender disconnects or leaves the conversation. Presence and typing fan-out exclude blocked relationships, hidden online status suppresses online/offline events and typing (to avoid leaking activity), and hidden last-seen suppresses timestamps.

Presence and fan-out use an in-process registry, which is correct for a single API instance. Running multiple workers requires a shared pub/sub layer (for example Redis); the event contract can stay unchanged.

Sessions, identities, token digests, and database-backed rate-limit events are stored in PostgreSQL. Raw session identifiers and verification/reset tokens are never stored. Passwords use Argon2id hashes. Email is sent through the configurable SMTP provider; no development mode prints reset or verification secrets.

## Configuration

Copy `.env.example` to `.env` and provide:

- `DATABASE_URL`: PostgreSQL SQLAlchemy URL.
- `FRONTEND_ORIGINS`: JSON array of exact browser origins; the default is the local Vite origin. CORS credentials are enabled, and wildcard origins are not used.
- `FRONTEND_BASE_URL`: used to construct verification and reset links.
- `GOOGLE_CLIENT_ID`: Google OAuth audience expected by the server-side token verifier.
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM_EMAIL`, `SMTP_USE_TLS`, `SMTP_USE_SSL`: email provider settings. SMTP must be configured for email registration verification and password-reset delivery.
- `SESSION_TTL_HOURS`, `SESSION_COOKIE_SAMESITE`, and token TTL/rate-limit settings: session and abuse-control policy.
- `UPLOAD_DIR`, `MAX_AVATAR_BYTES`, `AVATAR_MAX_DIMENSION`: where profile pictures are stored and their size limits. The defaults are `uploads`, 5 MB, and 1024 px.
- `ATTACHMENT_STORAGE`, `R2_*`: attachment storage. `auto` uses Cloudflare R2 when all four R2 values are set and local disk otherwise. Attachments are streamed through the authenticated API, so the bucket never needs to be public.
- `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`: Web Push keys. The public key is served to the browser; the private key stays server-side.

In production, set `ENVIRONMENT=production`, serve frontend and API over HTTPS, and configure exact production frontend origins. The session cookie is Secure in production. Use `SameSite=None` only when the deployment genuinely requires cross-site cookies, and keep HTTPS enabled.

The Google client ID is a public OAuth identifier, not a client secret. Do not put Google client secrets, SMTP passwords, or other secrets in frontend variables. Never commit `.env`; `.env.example` contains placeholders only.

## Schema migration

The original `0001_initial_schema` migration and the original Internet Identity user columns remain intact. `0002_authentication` adds nullable email/password fields and auth tables; existing user rows remain present with no email/password credentials and must not be silently linked based on email. `0003_profiles` adds display name, bio, suspension state, a case-insensitive username index, and the `profile_images` metadata table; existing usernames are backfilled as display names. `0004_messaging` adds `conversations.direct_key` with a unique index and `conversation_participants.last_read_at`; existing two-person direct conversations are backfilled with canonical keys. `0005_realtime_groups` adds group titles and `last_delivered_at`, backfills delivery from read state, and merges legacy duplicates. `0006_message_idempotency` adds `messages.client_message_id` with a unique `(sender_id, client_message_id)` constraint for idempotent sends. `0007_account_privacy` adds privacy flags, soft-deletion support and the `user_blocks` table. `0008_presence_privacy` adds the online-status and last-seen visibility flags. `0009_communications` adds message replies/deletion/forwarding, attachments, reactions, push subscriptions, group roles and per-participant mute/archive/pin/clear state. No production database was changed.

Apply migrations with `alembic upgrade head`. Rolling back `0005_realtime_groups` removes group titles and delivery watermarks, but the duplicate-conversation merge is a one-way data repair and cannot split history back into rows.

## Tests

```bash
pytest
```

Tests use an isolated in-memory SQLite database and fake email/Google providers; they do not require SMTP, Google credentials, or a running PostgreSQL service.


## Production deployment

The recommended production setup is the single-origin container at the repository root. It builds the Vite frontend, serves it from FastAPI, and keeps the REST API and WebSockets on the same origin. See [`DEPLOYMENT.md`](../DEPLOYMENT.md) and [`render.yaml`](../render.yaml).

Production uploads use Cloudflare R2 for both attachments and profile avatars. The local `uploads/` directory is only for development.
