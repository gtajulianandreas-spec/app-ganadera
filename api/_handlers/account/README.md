# Account Handlers (`api/_handlers/account`)

## Overview
Authenticated account-management Vercel handlers supporting password changes, profile/consent export and updates, email-change initiation, account deletion/anonymization (Ley 1581 de 2012), and active session inspection/revocation.

## Interface
- [change-password.ts:handler](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_handlers/account/change-password.ts#L15-L92) — `POST`: authenticates session, verifies CSRF, rate-limits (`change_pw:${userId}`), validates `currentPassword` (if local `password` identity exists) and `newPassword`, upserts password identity, revokes all active sessions, issues fresh session cookies, and logs `password_changed`.
- [profile.ts:handler](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_handlers/account/profile.ts#L19-L231) —
  - `GET`: exports account, identities, `privacy_consents`, and `farm_memberships`; logs `account_data_exported`.
  - `PATCH`: updates `fullName`, appends `privacy_consents` for `acceptedMarketing`, or initiates `newEmail` verification token + email after re-authentication and rate-limit (`email_change:${userId}`).
  - `DELETE`: anonymizes user record, deletes solo-owned `farm_entities`, memberships, identities, tokens, and sync idempotency records, revokes sessions, logs `account_deleted`, and clears session cookies.
- [sessions.ts:handler](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_handlers/account/sessions.ts#L13-L91) —
  - `GET`: lists non-revoked, non-expired sessions for the authenticated user with `idPrefix` (12 chars) and `isCurrent`.
  - `DELETE`: verifies CSRF and revokes either all other sessions (`revokeAllOthers`) or a single non-current session by `sessionIdPrefix`; logs `session_revoked`.

## Invariants
- All handlers require a valid [session.ts:getAuthenticatedSession](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_lib/session.ts#L95-L155) (`401` otherwise).
- Mutating endpoints (`POST` in [change-password.ts:handler](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_handlers/account/change-password.ts#L28-L32), all methods in [profile.ts:handler](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_handlers/account/profile.ts#L27-L31), and `DELETE` in [sessions.ts:handler](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_handlers/account/sessions.ts#L50-L54)) enforce [http.ts:verifyCsrfProtection](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_lib/http.ts#L91-L124) with `session.csrfTokenHash`.
- [sessions.ts:handler](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_handlers/account/sessions.ts#L69-L80) prevents revoking the caller's current session (`id <> $3`) and never exposes full session IDs in `GET` responses.
- [profile.ts:handler](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_handlers/account/profile.ts#L188-L196) preserves `farm_entities` on farms shared with other `farm_memberships`.

## Side Effects
- Reads and mutates `users`, `user_identities`, `user_sessions`, `auth_tokens`, `privacy_consents`, `farm_memberships`, `farm_entities`, and `sync_applied_events` in PostgreSQL.
- Sends verification email via [email.ts:sendTransactionalEmail](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_lib/email.ts#L10-L53) on `newEmail` change in [profile.ts:handler](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_handlers/account/profile.ts#L145-L150).
- Writes `security_audit_logs` events (`password_changed`, `account_data_exported`, `email_change_requested`, `account_deleted`, `session_revoked`).
- Sets or clears `ag_session` / `ag_csrf` cookies in [change-password.ts:handler](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_handlers/account/change-password.ts#L84) and [profile.ts:handler](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_handlers/account/profile.ts#L218).

## Verification
Run: `npm run check`
