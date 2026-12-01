# Account API Router

## Overview

Dynamic Vercel serverless route dispatcher for `/api/account/*` endpoints. Resolves the target account action from query parameters or the request URL and delegates execution to the corresponding handler.

## Interface

- `[[action].ts:handler]` — Default-exported Vercel handler `(req: VercelRequest, res: VercelResponse) => Promise<void>` that dispatches to `ROUTES[action]` or responds with `404` JSON `{ ok: false, error: 'Account endpoint not found' }`.
- `[[action].ts:resolveAction]` — Extracts the action name from `req.query.action` (array or string) or strips the `/api/account/` prefix from `req.url`.
- `[[action].ts:ROUTES]` — Static route map binding `'change-password'`, `'profile'`, and `'sessions'` to `../_handlers/account/*.js`.

## Invariants

- Unrecognized actions always terminate with HTTP `404` via `sendJson` without invoking any downstream handler `[[action].ts:handler]`.
- Action resolution prioritizes `req.query.action` over `req.url` pathname parsing `[[action].ts:resolveAction]`.

## Side Effects

- Writes HTTP `404` JSON responses on unmatched routes or delegates response writing and account state mutations to the matched handler `[[action].ts:handler]`.

## Verification

Run: `npm run check`
