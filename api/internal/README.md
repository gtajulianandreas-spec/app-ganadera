# Internal Cleanup API

## Overview

Scheduled/internal Vercel endpoint (`GET` or `POST /api/internal/cleanup`) that purges expired and stale rows from authentication and rate-limiting tables inside a single database transaction.

## Interface

- `[cleanup.ts:handler]` — Default-exported Vercel handler `(req: VercelRequest, res: VercelResponse) => Promise<void>` authenticating via `CRON_SECRET` Bearer token and returning `{ ok: true, purged: { sessions, tokens, oauthStates, rateLimits }, executedAt }`.

## Invariants

- Only `GET` and `POST` HTTP methods are accepted (`405` otherwise) `[cleanup.ts:handler]`.
- Requires `process.env.CRON_SECRET` to be configured (`503` otherwise) and compares `sha256(bearer)` against `sha256(cronSecret)` with `timingSafeEqualHex` (`401` on mismatch) `[cleanup.ts:handler]`.
- All four `DELETE` statements execute atomically inside `withTransaction`; any failure rolls back and returns `500` `[cleanup.ts:handler]`.

## Side Effects

- Deletes expired/revoked rows from `user_sessions`, `auth_tokens`, `oauth_states`, and `rate_limits` in PostgreSQL via `withTransaction` `[cleanup.ts:handler]`.
- Logs errors to `console.error` on transaction failure `[cleanup.ts:handler]`.

## Verification

Run: `npm run check`
