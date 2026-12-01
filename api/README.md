# Backend Serverless API (`api/`) Blueprint

## System Overview
Vercel Serverless Functions backend for MUUMORIA providing cookie-based authentication (Argon2id + Google OAuth 2.0/OIDC), account & Ley 1581/GDPR lifecycle management, RLS-enforced multi-tenant cloud sync, Gemini AI assistant proxy, super-admin oversight, and scheduled database cleanup.

## Local Interface & Invariants
- `handler` ([health.ts:handler]): `GET /api/health` endpoint checking `DATABASE_URL` availability and executing `SELECT 1` to report `healthy` (200), `unconfigured` (503), or `degraded` (503) with latency.
- **Local Invariants**:
  - Only `GET` is permitted on `/api/health`; non-`GET` requests return HTTP `405` ([health.ts:handler]).
- **Local Side Effects**:
  - Executes `SELECT 1` against PostgreSQL via `db.ts:query` and logs errors to `console.error` ([health.ts:handler]).

## Subdirectories & System Boundaries
- [_handlers](./_handlers/README.md) - Shared domain handler implementations for `account`, `auth`, and `sync` invoked by route dispatchers.
- [_lib](./_lib/README.md) - Shared backend utilities for PostgreSQL pooling/RLS transactions, Argon2id/SHA-256 cryptography, session/CSRF cookies, atomic rate limiting, HTTP helpers, Resend email delivery, environment config, and security audit logging.
- [account](./account/README.md) - Dynamic route dispatcher for `/api/account/*` (`change-password`, `profile`, `sessions`).
- [admin](./admin/README.md) - Super-admin endpoint for `/api/admin/*` (`overview` and `user-action`).
- [ai](./ai/README.md) - `POST /api/ai/chat` Gemini 2.5 Flash proxy with CSRF, rate limiting, and prompt-injection guards.
- [auth](./auth/README.md) - Catch-all route dispatcher for `/api/auth/*` and Google OAuth callback.
- [internal](./internal/README.md) - Cron-authenticated `/api/internal/cleanup` endpoint purging expired tokens, sessions, OAuth states, and rate-limit windows.
- [sync](./sync/README.md) - Dynamic route dispatcher for `/api/sync/*` (`pull` and `push`).

## Global Invariants
- Mutating endpoints validate Origin/Referer and double-submit `X-CSRF-Token` against `session.csrfTokenHash` via `http.ts:verifyCsrfProtection`.
- Sessions use opaque high-entropy tokens hashed with SHA-256 (`user_sessions`) and delivered in `HttpOnly`, `SameSite=Lax`, `Secure` (prod) cookies.
- Domain sync (`farm_entities`, `farm_memberships`, `sync_applied_events`) executes inside `db.ts:withUserTransaction` setting `app.current_user_id` for PostgreSQL `FORCE ROW LEVEL SECURITY`.
- Production environments require `AUTH_SERVER_PEPPER` (`>= 32` chars) via `env.ts:getServerPepper`.

## Global Side Effects
- Reads and mutates Neon/PostgreSQL tables (`users`, `user_identities`, `user_sessions`, `auth_tokens`, `oauth_states`, `privacy_consents`, `security_audit_logs`, `rate_limits`, `farm_memberships`, `farm_entities`, `sync_applied_events`).
- Outbound HTTPS calls to `oauth2.googleapis.com`, Google JWKS, `api.pwnedpasswords.com`, `api.resend.com`, and `generativelanguage.googleapis.com`.
- Mutates HTTP `Set-Cookie`, `Cache-Control: no-store`, and `X-Content-Type-Options: nosniff` headers.

## System Verification
- Run: `npm run check`
