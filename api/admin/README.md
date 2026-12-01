# Admin API Router

## Overview

Super-admin Vercel serverless endpoint for `/api/admin/*`, providing system overview metrics (`GET /api/admin/overview`) and administrative user account actions (`POST /api/admin/user-action`).

## Interface

- `[[action].ts:handler]` — Default-exported Vercel handler `(req: VercelRequest, res: VercelResponse) => Promise<void>` enforcing session authentication and super-admin authorization before dispatching `overview` (`GET`) and `user-action` (`POST`).
- `[[action].ts:resolveAction]` — Extracts the admin action from `req.query.action` or strips `/api/admin/` from `req.url`.
- `[[action].ts:AdminActionSchema]` — Zod schema validating `{ userId: uuid, operation: 'revoke_sessions' | 'suspend' | 'activate' | 'verify_email' }`.
- `[[action].ts:SUPER_ADMIN_EMAIL]` — Hardcoded authorized administrator email (`julian.carreno.galvis@gmail.com`).

## Invariants

- Every request requires a valid authenticated session (`401`) whose lowercase email matches `SUPER_ADMIN_EMAIL` (`403`) before any action executes `[[action].ts:handler]`.
- `POST user-action` requires CSRF verification (`verifyCsrfProtection`) and valid `AdminActionSchema` input `[[action].ts:handler]`.
- An administrator cannot suspend their own account (`userId === auth.userId && operation === 'suspend'` returns `400`) `[[action].ts:handler]`.
- Unmatched routes/methods return `404`; unhandled exceptions return `500` `[[action].ts:handler]`.

## Side Effects

- Queries PostgreSQL (`users`, `user_identities`, `user_sessions`, `farm_memberships`, `farm_entities`, `security_audit_logs`) on `GET overview` `[[action].ts:handler]`.
- Updates `user_sessions`, `users`, and `user_identities` tables depending on `operation` on `POST user-action` `[[action].ts:handler]`.
- Records security audit events (`admin_access_denied`, `admin_user_action`) via `recordSecurityEvent` and logs errors to `console.error` `[[action].ts:handler]`.

## Verification

Run: `npm run check`
