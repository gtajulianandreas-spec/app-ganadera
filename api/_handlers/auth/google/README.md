# Google OAuth Callback Handler (`api/_handlers/auth/google`)

## Overview
Handles the OAuth 2.0 / OIDC authorization code callback from Google, validating PKCE, state, nonce, and Google JWKS ID token signatures before linking or creating a user account and issuing session cookies.

## Interface
- [callback.ts:handler](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_handlers/auth/google/callback.ts#L20-L224) — `GET`: clears `OAUTH_STATE_COOKIE`, validates `state` against cookie and single-use `oauth_states` DB row, exchanges authorization `code` + `code_verifier` at `https://oauth2.googleapis.com/token`, verifies `id_token` via `GOOGLE_JWKS` and `nonce`, resolves or provisions the user/identity (requiring `consent_accepted` for new users), creates session cookies, logs `oauth_google_success` / `oauth_google_failed`, and redirects (`302`) to `redirectTo` or `/?auth_error=...`.

## Invariants
- Only `GET` requests are accepted (`405` otherwise) in [callback.ts:handler](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_handlers/auth/google/callback.ts#L21-L24).
- `OAUTH_STATE_COOKIE` is always cleared on entry and compared with `req.query.state` using [crypto.ts:timingSafeEqualHex](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_lib/crypto.ts#L101-L104) on SHA-256 hashes ([callback.ts:handler](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_handlers/auth/google/callback.ts#L49-L53)).
- `oauth_states` rows are consumed atomically via `DELETE ... RETURNING` and rejected if expired ([callback.ts:handler](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_handlers/auth/google/callback.ts#L62-L72)).
- Requires `email_verified === true` from Google; refuses to link to an existing local account with `email_verified = false`; requires `consentAccepted === true` (Ley 1581/2012) before creating a new user ([callback.ts:handler](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_handlers/auth/google/callback.ts#L130-L186)).
- `redirect_to` is sanitized via [http.ts:sanitizeRedirectPath](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/api/_lib/http.ts#L129-L136) to prevent open redirects.

## Side Effects
- Outbound HTTPS requests to `https://oauth2.googleapis.com/token` and Google JWKS (`https://www.googleapis.com/oauth2/v3/certs`).
- Deletes from `oauth_states` and reads/inserts/updates `users`, `user_identities`, `privacy_consents`, `user_sessions`, and `security_audit_logs`.
- Sets `ag_session` / `ag_csrf` cookies and clears `ag_oauth_state` cookie, then issues a `302` redirect.

## Verification
Run: `npm run check`
