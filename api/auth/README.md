# Auth API Router

## Overview

Catch-all Vercel serverless route dispatcher for `/api/auth/*`, mapping authentication slug paths to their corresponding handlers.

## Interface

- `[[...slug].ts:handler]` — Default-exported Vercel handler `(req: VercelRequest, res: VercelResponse) => Promise<void>` dispatching to `ROUTES[routeKey]` or returning `404` JSON `{ ok: false, error: 'Auth endpoint not found' }`.
- `[[...slug].ts:resolveSlug]` — Joins `req.query.slug` array segments with `'/'` (or reads string `req.query.slug` / strips `/api/auth/` from `req.url`) to resolve the route key.
- `[[...slug].ts:ROUTES]` — Static route map binding `'forgot-password'`, `'google'`, `'google/callback'`, `'login'`, `'logout'`, `'register'`, `'reset-password'`, `'session'`, and `'verify-email'` to `../_handlers/auth/*.js`.
- Submodule: [Google OAuth Callback](./google/README.md) — Dedicated `/api/auth/google/callback` route entry point.

## Invariants

- Unknown route keys always return HTTP `404` via `sendJson` without invoking any downstream handler `[[...slug].ts:handler]`.
- Multi-segment `req.query.slug` arrays are joined with `'/'` so nested routes like `'google/callback'` resolve uniformly `[[...slug].ts:resolveSlug]`.

## Side Effects

- Writes HTTP `404` JSON responses on unmatched routes or delegates response writing and authentication/session side effects to the matched handler `[[...slug].ts:handler]`.

## Verification

Run: `npm run check`
