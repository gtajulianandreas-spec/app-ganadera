# Sync API Router

## Overview

Dynamic Vercel serverless route dispatcher for `/api/sync/*`, routing `pull` and `push` synchronization requests to their respective handlers.

## Interface

- `[[action].ts:handler]` — Default-exported Vercel handler `(req: VercelRequest, res: VercelResponse) => Promise<void>` dispatching to `ROUTES[action]` (`pull`, `push`) or returning `404` JSON `{ ok: false, error: 'Sync endpoint not found' }`.
- `[[action].ts:resolveAction]` — Extracts the sync action from `req.query.action` (array or string) or strips `/api/sync/` from `req.url`.
- `[[action].ts:ROUTES]` — Static route map binding `'pull'` and `'push'` to `../_handlers/sync/pull.js` and `../_handlers/sync/push.js`.

## Invariants

- Unrecognized actions always terminate with HTTP `404` via `sendJson` without invoking any sync handler `[[action].ts:handler]`.
- Action resolution prioritizes `req.query.action` over `req.url` pathname parsing `[[action].ts:resolveAction]`.

## Side Effects

- Writes HTTP `404` JSON responses on unmatched routes or delegates response writing and database synchronization side effects to `pullHandler` / `pushHandler` `[[action].ts:handler]`.

## Verification

Run: `npm run check`
