import type { VercelRequest, VercelResponse } from '@vercel/node';
import { query } from './db.js';
import { generateSecureToken, sha256, hashIp } from './crypto.js';
import { appendSetCookie, getClientIp, getUserAgent, parseCookies, serializeCookie } from './http.js';
import { getServerPepper, isProduction } from './env.js';

export const SESSION_COOKIE_NAME = 'ag_session';
export const CSRF_COOKIE_NAME = 'ag_csrf';

export const COOKIE_MAX_AGE_SECONDS = 400 * 24 * 60 * 60; // 400 days (RFC 6265bis / browser max cap)
export const IDLE_TIMEOUT_SECONDS = COOKIE_MAX_AGE_SECONDS; // 400 days sliding inactivity
export const MAX_SESSION_AGE_SECONDS = COOKIE_MAX_AGE_SECONDS; // 400 days rolling session window
export const COOKIE_REFRESH_INTERVAL_MS = 12 * 60 * 60 * 1000; // Re-stamp cookies every 12h
export const COOKIE_RENEW_THRESHOLD_MS = 395 * 24 * 60 * 60 * 1000; // Upgrade/renew if < 395 days left

export interface AuthenticatedSession {
  sessionId: string;
  userId: string;
  email: string | null;
  emailVerified: boolean;
  fullName: string;
  avatarUrl: string | null;
  role: string;
  status: string;
  isDeviceAccount: boolean;
  deviceLabel: string | null;
  mfaEnabled: boolean;
  mfaVerified: boolean;
  csrfTokenHash: string;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
}

export function extractSessionToken(
  req: VercelRequest
): { token: string; source: 'bearer' | 'cookie' } | null {
  const authHeader = req.headers.authorization;
  const authVal = Array.isArray(authHeader) ? authHeader[0] : authHeader;
  if (typeof authVal === 'string' && authVal.startsWith('Bearer ')) {
    const bearer = authVal.slice('Bearer '.length).trim();
    if (bearer.length >= 32) {
      return { token: bearer, source: 'bearer' };
    }
  }
  const cookies = parseCookies(req);
  const rawCookie = cookies[SESSION_COOKIE_NAME];
  if (rawCookie) {
    return { token: rawCookie, source: 'cookie' };
  }
  return null;
}

export async function createSessionCookies(
  req: VercelRequest,
  res: VercelResponse,
  userId: string,
  options?: { mfaVerified?: boolean }
): Promise<{ sessionId: string; csrfToken: string; rawSessionToken: string }> {
  const rawSessionToken = generateSecureToken(32);
  const rawCsrfToken = generateSecureToken(24);
  const sessionId = sha256(rawSessionToken);
  const csrfTokenHash = sha256(rawCsrfToken);
  const ipHash = hashIp(getClientIp(req), getServerPepper());
  const userAgent = getUserAgent(req);
  const mfaVerified = Boolean(options?.mfaVerified);

  await query(
    `INSERT INTO user_sessions (
       id, user_id, csrf_token_hash, ip_hash, user_agent, mfa_verified, idle_expires_at, expires_at
     ) VALUES (
       $1, $2, $3, $4, $5, $6,
       NOW() + ($7 || ' seconds')::interval,
       NOW() + ($8 || ' seconds')::interval
     )`,
    [
      sessionId,
      userId,
      csrfTokenHash,
      ipHash,
      userAgent,
      mfaVerified,
      IDLE_TIMEOUT_SECONDS,
      MAX_SESSION_AGE_SECONDS,
    ]
  );

  appendSetCookie(
    res,
    serializeCookie(SESSION_COOKIE_NAME, rawSessionToken, {
      httpOnly: true,
      secure: isProduction(),
      sameSite: 'Lax',
      maxAgeSeconds: MAX_SESSION_AGE_SECONDS,
    })
  );

  appendSetCookie(
    res,
    serializeCookie(CSRF_COOKIE_NAME, rawCsrfToken, {
      httpOnly: false, // Readable by SPA to attach X-CSRF-Token header
      secure: isProduction(),
      sameSite: 'Lax',
      maxAgeSeconds: MAX_SESSION_AGE_SECONDS,
    })
  );

  return { sessionId, csrfToken: rawCsrfToken, rawSessionToken };
}

export function clearSessionCookies(res: VercelResponse): void {
  appendSetCookie(
    res,
    serializeCookie(SESSION_COOKIE_NAME, '', {
      httpOnly: true,
      secure: isProduction(),
      sameSite: 'Lax',
      maxAgeSeconds: 0,
    })
  );
  appendSetCookie(
    res,
    serializeCookie(CSRF_COOKIE_NAME, '', {
      httpOnly: false,
      secure: isProduction(),
      sameSite: 'Lax',
      maxAgeSeconds: 0,
    })
  );
}

export async function getAuthenticatedSession(req: VercelRequest): Promise<AuthenticatedSession | null> {
  const extracted = extractSessionToken(req);
  if (!extracted) return null;

  const sessionId = sha256(extracted.token);
  const res = await query<{
    session_id: string;
    user_id: string;
    email: string | null;
    email_verified: boolean;
    full_name: string;
    avatar_url: string | null;
    role: string;
    status: string;
    is_device_account: boolean;
    device_label: string | null;
    mfa_enabled: boolean;
    mfa_verified: boolean;
    csrf_token_hash: string;
    created_at: string;
    last_seen_at: string;
    expires_at: string;
  }>(
    `SELECT s.id AS session_id, s.user_id, s.csrf_token_hash, s.mfa_verified, s.created_at, s.last_seen_at, s.expires_at,
            u.email, u.email_verified, u.full_name, u.avatar_url, u.role, u.status,
            u.is_device_account, u.device_label, u.mfa_enabled
     FROM user_sessions s
     INNER JOIN users u ON u.id = s.user_id
     WHERE s.id = $1
       AND s.revoked_at IS NULL
       AND s.expires_at > NOW()
       AND s.idle_expires_at > NOW()
       AND u.status = 'active'
       AND u.deleted_at IS NULL`,
    [sessionId]
  );

  if (res.rowCount === 0) return null;
  const row = res.rows[0];

  // Throttled rolling refresh (max once every 5 minutes per session)
  await query(
    `UPDATE user_sessions
     SET last_seen_at = NOW(),
         idle_expires_at = NOW() + ($2 || ' seconds')::interval,
         expires_at = GREATEST(expires_at, NOW() + ($3 || ' seconds')::interval)
     WHERE id = $1
       AND last_seen_at < NOW() - interval '5 minutes'`,
    [sessionId, IDLE_TIMEOUT_SECONDS, MAX_SESSION_AGE_SECONDS]
  );

  return {
    sessionId: row.session_id,
    userId: row.user_id,
    email: row.email,
    emailVerified: row.email_verified,
    fullName: row.full_name,
    avatarUrl: row.avatar_url,
    role: row.role,
    status: row.status,
    isDeviceAccount: Boolean(row.is_device_account),
    deviceLabel: row.device_label || null,
    mfaEnabled: Boolean(row.mfa_enabled),
    mfaVerified: Boolean(row.mfa_verified),
    csrfTokenHash: row.csrf_token_hash,
    createdAt: row.created_at,
    lastSeenAt: row.last_seen_at,
    expiresAt: row.expires_at,
  };
}

/**
 * Re-stamps `ag_session` and `ag_csrf` with the maximum 400-day rolling lifetime
 * whenever the session hasn't been seen in 12h or its remaining lifetime is < 395 days
 * (which also seamlessly upgrades existing 30-day sessions).
 */
export function refreshSessionCookiesIfNeeded(
  req: VercelRequest,
  res: VercelResponse,
  session: AuthenticatedSession,
  nowMs: number = Date.now()
): boolean {
  const lastSeenMs = Date.parse(session.lastSeenAt);
  const expiresMs = Date.parse(session.expiresAt);
  const needsRefresh =
    !Number.isFinite(lastSeenMs) ||
    nowMs - lastSeenMs >= COOKIE_REFRESH_INTERVAL_MS ||
    !Number.isFinite(expiresMs) ||
    expiresMs - nowMs < COOKIE_RENEW_THRESHOLD_MS;

  if (!needsRefresh) return false;

  const cookies = parseCookies(req);
  const rawSessionToken = cookies[SESSION_COOKIE_NAME];
  if (!rawSessionToken || sha256(rawSessionToken) !== session.sessionId) {
    return false;
  }

  appendSetCookie(
    res,
    serializeCookie(SESSION_COOKIE_NAME, rawSessionToken, {
      httpOnly: true,
      secure: isProduction(),
      sameSite: 'Lax',
      maxAgeSeconds: COOKIE_MAX_AGE_SECONDS,
    })
  );

  const rawCsrfToken = cookies[CSRF_COOKIE_NAME];
  if (rawCsrfToken && sha256(rawCsrfToken) === session.csrfTokenHash) {
    appendSetCookie(
      res,
      serializeCookie(CSRF_COOKIE_NAME, rawCsrfToken, {
        httpOnly: false,
        secure: isProduction(),
        sameSite: 'Lax',
        maxAgeSeconds: COOKIE_MAX_AGE_SECONDS,
      })
    );
  }

  return true;
}

export async function revokeSessionById(sessionId: string): Promise<void> {
  await query(`UPDATE user_sessions SET revoked_at = NOW() WHERE id = $1`, [sessionId]);
}

export async function revokeAllUserSessions(userId: string, exceptSessionId?: string): Promise<void> {
  if (exceptSessionId) {
    await query(
      `UPDATE user_sessions SET revoked_at = NOW() WHERE user_id = $1 AND id <> $2 AND revoked_at IS NULL`,
      [userId, exceptSessionId]
    );
  } else {
    await query(
      `UPDATE user_sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`,
      [userId]
    );
  }
}
