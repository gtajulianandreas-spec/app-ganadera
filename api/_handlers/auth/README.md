# Authentication Handlers (`api/_handlers/auth`)

## Overview
Vercel serverless handlers for user registration, email verification, password login, logout, session inspection, password recovery/reset, and Google OAuth initiation.

## Interface
- Child package: [./google/README.md](./google/README.md) — Google OAuth callback handler.
- [register.ts:handler](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_handlers/auth/register.ts#L30-L166) — `POST`: validates registration payload (including Ley 1581/2012 consents), rate-limits by IP, hashes password before email lookup (anti-enumeration), creates user/identity/consent/verification token, sends verification email (or auto-verifies when email delivery is unavailable), and logs `register_success`.
- [verify-email.ts:handler](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_handlers/auth/verify-email.ts#L15-L119) — `POST`: atomically consumes `email_verification` or `email_change` token, updates `users` / `user_identities`, revokes all sessions on email change, and logs `email_verified` or `email_changed`.
- [login.ts:handler](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_handlers/auth/login.ts#L21-L159) — `POST`: enforces dual rate limits (`login_ip`, `login:${ip}:${emailHash}`), runs Argon2id verification even on unknown accounts (`DUMMY_ARGON2_HASH`), enforces account lockout (`MAX_FAILED_ATTEMPTS = 5`, 15 min lock), checks `email_verified` (auto-verifying if `RESEND_API_KEY` is unset), issues session cookies, and logs `login_success` / `login_failed` / `login_locked`.
- [logout.ts:handler](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_handlers/auth/logout.ts#L6-L31) — `POST`: if authenticated, verifies double-submit CSRF token, revokes current session, logs `logout`, and clears session cookies.
- [session.ts:handler](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_handlers/auth/session.ts#L6-L66) — `GET`: returns `{ authenticated, user, identities, latestConsent }`, or `{ authenticated: false, user: null, backendConfigured: false }` on DB error.
- [forgot-password.ts:handler](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_handlers/auth/forgot-password.ts#L15-L93) — `POST`: dual rate-limits (`forgot_ip`, `forgot_email`), invalidates prior `password_reset` tokens, creates a 30-minute token, sends reset email, logs `password_reset_requested`, and always returns a generic `200` message.
- [reset-password.ts:handler](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_handlers/auth/reset-password.ts#L13-L102) — `POST`: validates new password, atomically consumes `password_reset` token, upserts `password` identity, marks email verified, clears lockout counters, revokes all active sessions, and logs `password_reset_completed`.
- [google.ts:OAUTH_STATE_COOKIE](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_handlers/auth/google.ts#L9) / [google.ts:handler](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_handlers/auth/google.ts#L11-L65) — `GET`: rate-limits (`oauth_init:${ipHash}`), generates PKCE `code_verifier`/`code_challenge`, `state`, and `nonce`, persists `oauth_states` (10 min TTL), sets `ag_oauth_state` cookie, and redirects to Google's OAuth authorization endpoint.

## Invariants
- State-changing `POST` handlers ([register.ts:handler](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_handlers/auth/register.ts#L37-L41), [verify-email.ts:handler](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_handlers/auth/verify-email.ts#L22-L26), [login.ts:handler](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_handlers/auth/login.ts#L28-L32), [forgot-password.ts:handler](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_handlers/auth/forgot-password.ts#L22-L26), [reset-password.ts:handler](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_handlers/auth/reset-password.ts#L20-L24), and authenticated [logout.ts:handler](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_handlers/auth/logout.ts#L15-L19)) enforce [http.ts:verifyCsrfProtection](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_lib/http.ts#L91-L124).
- [register.ts:handler](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_handlers/auth/register.ts#L62-L86) and [forgot-password.ts:handler](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_handlers/auth/forgot-password.ts#L49-L88) return generic `200` responses to prevent account enumeration.
- [login.ts:handler](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_handlers/auth/login.ts#L79-L88) always executes Argon2id verification before checking account lock/status to prevent pre-auth timing leaks.
- All single-use tokens (`email_verification`, `email_change`, `password_reset`) are stored as SHA-256 hashes and consumed atomically via `UPDATE ... WHERE used_at IS NULL AND expires_at > NOW()`.

## Side Effects
- Reads and mutates `users`, `user_identities`, `user_sessions`, `auth_tokens`, `privacy_consents`, `oauth_states`, `rate_limits`, and `security_audit_logs`.
- Sends transactional emails via [email.ts:sendTransactionalEmail](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_lib/email.ts#L10-L53) in `register.ts` and `forgot-password.ts`.
- Sets/clears `ag_session`, `ag_csrf`, and `ag_oauth_state` cookies; issues `302` redirect to `accounts.google.com` in [google.ts:handler](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_handlers/auth/google.ts#L60).

## Verification
Run: `npm run check`
