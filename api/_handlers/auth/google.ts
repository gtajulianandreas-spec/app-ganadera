import type { VercelRequest, VercelResponse } from '@vercel/node';
import * as oauth from 'oauth4webapi';
import { query } from '../../_lib/db.js';
import { generateSecureToken, hashIp, sha256 } from '../../_lib/crypto.js';
import { getAppBaseUrl, getGoogleOAuthConfig, getServerPepper, isProduction } from '../../_lib/env.js';
import {
  appendSetCookie,
  getClientIp,
  isNativeAppClient,
  parseJsonBody,
  sanitizeRedirectPath,
  sendJson,
  serializeCookie,
  verifyCsrfProtection,
} from '../../_lib/http.js';
import { checkRateLimit } from '../../_lib/rateLimit.js';

export const OAUTH_STATE_COOKIE = 'ag_oauth_state';
export const NATIVE_OAUTH_REDIRECT = 'com.muumoria.app://auth-callback';

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'POST') {
    sendJson(res, 405, { error: 'Método no permitido.' });
    return;
  }

  try {
    const isPost = req.method === 'POST';
    if (isPost) {
      const csrf = verifyCsrfProtection(req);
      if (!csrf.ok) {
        sendJson(res, 403, { ok: false, error: 'Solicitud rechazada por política de seguridad.' });
        return;
      }
    }

    const ipHash = hashIp(getClientIp(req), getServerPepper());
    const rate = await checkRateLimit(`oauth_init:${ipHash}`, 20, 300, 600);
    if (!rate.allowed) {
      if (isPost) {
        res.setHeader('Retry-After', String(rate.retryAfterSeconds));
        sendJson(res, 429, { ok: false, error: 'Demasiadas solicitudes seguidas. Espera un momento.' });
      } else {
        res.redirect(302, '/?auth_error=rate_limited');
      }
      return;
    }

    const { clientId, redirectUri } = getGoogleOAuthConfig();

    // Step 2 of native Chrome Custom Tabs OAuth: browser visits this GET URL with native_state
    const nativeStateParam = !isPost && typeof req.query.native_state === 'string' ? req.query.native_state.trim() : '';
    if (nativeStateParam) {
      const stateRes = await query<{
        code_verifier: string;
        nonce: string;
        expires_at: Date;
      }>(
        `SELECT code_verifier, nonce, expires_at
         FROM oauth_states
         WHERE state_hash = $1 AND redirect_to = $2`,
        [sha256(nativeStateParam), NATIVE_OAUTH_REDIRECT]
      );
      if (stateRes.rowCount === 0 || new Date(stateRes.rows[0].expires_at) <= new Date()) {
        res.redirect(302, `${NATIVE_OAUTH_REDIRECT}?auth_error=expired_state`);
        return;
      }

      const { code_verifier: storedVerifier, nonce: storedNonce } = stateRes.rows[0];
      const storedChallenge = await oauth.calculatePKCECodeChallenge(storedVerifier);
      appendSetCookie(
        res,
        serializeCookie(OAUTH_STATE_COOKIE, nativeStateParam, {
          httpOnly: true,
          secure: isProduction(),
          sameSite: 'Lax',
          maxAgeSeconds: 600,
        })
      );

      const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      authUrl.searchParams.set('client_id', clientId);
      authUrl.searchParams.set('redirect_uri', redirectUri);
      authUrl.searchParams.set('response_type', 'code');
      authUrl.searchParams.set('scope', 'openid email profile');
      authUrl.searchParams.set('state', nativeStateParam);
      authUrl.searchParams.set('nonce', storedNonce);
      authUrl.searchParams.set('code_challenge', storedChallenge);
      authUrl.searchParams.set('code_challenge_method', 'S256');
      authUrl.searchParams.set('prompt', 'select_account');
      res.redirect(302, authUrl.toString());
      return;
    }

    const state = generateSecureToken(32);
    const nonce = generateSecureToken(32);
    const codeVerifier = oauth.generateRandomCodeVerifier();
    const codeChallenge = await oauth.calculatePKCECodeChallenge(codeVerifier);

    const body = isPost
      ? parseJsonBody<{ redirect?: unknown; consentAccepted?: unknown; nativeRedirect?: unknown }>(req)
      : {};
    const wantsNativeFlow = isPost && body.nativeRedirect === true && isNativeAppClient(req);
    const redirectTo = wantsNativeFlow
      ? NATIVE_OAUTH_REDIRECT
      : sanitizeRedirectPath(isPost ? body.redirect : req.query.redirect);
    // Consent for new accounts is only trusted from same-origin POST, never from a GET query param
    const consentAccepted = isPost ? body.consentAccepted === true : false;

    await query(
      `INSERT INTO oauth_states (state_hash, code_verifier, nonce, redirect_to, consent_accepted, expires_at)
       VALUES ($1, $2, $3, $4, $5, NOW() + interval '10 minutes')`,
      [sha256(state), codeVerifier, nonce, redirectTo, consentAccepted]
    );

    if (wantsNativeFlow) {
      const bridgeUrl = `${getAppBaseUrl()}/api/auth/google?native_state=${encodeURIComponent(state)}`;
      sendJson(res, 200, { ok: true, authUrl: bridgeUrl });
      return;
    }

    appendSetCookie(
      res,
      serializeCookie(OAUTH_STATE_COOKIE, state, {
        httpOnly: true,
        secure: isProduction(),
        sameSite: 'Lax',
        maxAgeSeconds: 600,
      })
    );

    const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    authUrl.searchParams.set('client_id', clientId);
    authUrl.searchParams.set('redirect_uri', redirectUri);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('scope', 'openid email profile');
    authUrl.searchParams.set('state', state);
    authUrl.searchParams.set('nonce', nonce);
    authUrl.searchParams.set('code_challenge', codeChallenge);
    authUrl.searchParams.set('code_challenge_method', 'S256');
    authUrl.searchParams.set('prompt', 'select_account');

    if (isPost) {
      sendJson(res, 200, { ok: true, authUrl: authUrl.toString() });
      return;
    }
    res.redirect(302, authUrl.toString());
  } catch (err) {
    console.error('[GOOGLE OAUTH INIT ERROR]', err);
    if (req.method === 'POST') {
      sendJson(res, 500, { ok: false, error: 'El inicio de sesión con Google no está disponible en este momento.' });
      return;
    }
    res.redirect(302, '/?auth_error=oauth_unavailable');
  }
}
