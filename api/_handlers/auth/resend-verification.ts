import type { VercelRequest, VercelResponse } from '@vercel/node';
import { z } from 'zod';
import { query, withTransaction } from '../../_lib/db.js';
import { generateSecureToken, hashIp, sha256 } from '../../_lib/crypto.js';
import { getAppBaseUrl, getServerPepper } from '../../_lib/env.js';
import { getClientIp, parseJsonBody, sendJson, verifyCsrfProtection } from '../../_lib/http.js';
import { checkRateLimit } from '../../_lib/rateLimit.js';
import {
  buildActionEmailHtml,
  isEmailProviderConfigured,
  sendTransactionalEmail,
} from '../../_lib/email.js';
import { recordSecurityEvent } from '../../_lib/audit.js';

const ResendSchema = z.object({
  email: z.string().trim().email('Ingresa un correo electrónico válido.').max(254),
});

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Método no permitido.' });
    return;
  }

  try {
    const csrf = verifyCsrfProtection(req);
    if (!csrf.ok) {
      sendJson(res, 403, { error: 'Solicitud rechazada por política de seguridad.' });
      return;
    }

    const parsed = ResendSchema.safeParse(parseJsonBody(req));
    if (!parsed.success) {
      sendJson(res, 400, { error: 'Ingresa un correo electrónico válido.' });
      return;
    }

    const email = parsed.data.email.toLowerCase();
    const emailHash = sha256(email);
    const ipHash = hashIp(getClientIp(req), getServerPepper());

    // Dual rate limiting: prevents both IP flooding and targeted inbox bombing
    const ipRate = await checkRateLimit(`resend_verify_ip:${ipHash}`, 10, 900, 1800);
    const emailRate = await checkRateLimit(`resend_verify_email:${emailHash}`, 3, 900, 1800);

    if (!ipRate.allowed || !emailRate.allowed) {
      const retryAfter = Math.max(ipRate.retryAfterSeconds, emailRate.retryAfterSeconds);
      res.setHeader('Retry-After', String(retryAfter));
      sendJson(res, 429, {
        error: 'Demasiados reenvíos solicitados. Espera unos minutos antes de intentar de nuevo.',
      });
      return;
    }

    if (!isEmailProviderConfigured()) {
      sendJson(res, 503, {
        error: 'El envío de correos aún no está configurado en el servidor.',
      });
      return;
    }

    const genericResponse = {
      ok: true,
      message:
        'Si tu correo está pendiente de confirmación, enviamos un nuevo enlace válido por 24 horas. Revisa también tu carpeta de spam.',
    };

    const userRes = await query<{ id: string; full_name: string }>(
      `SELECT id, full_name
       FROM users
       WHERE LOWER(email) = $1
         AND status = 'active'
         AND deleted_at IS NULL
         AND email_verified = FALSE`,
      [email]
    );

    if (userRes.rowCount && userRes.rowCount > 0) {
      const user = userRes.rows[0];
      const rawToken = generateSecureToken(32);

      await withTransaction(async (client) => {
        await client.query(
          `UPDATE auth_tokens SET used_at = NOW() WHERE user_id = $1 AND type = 'email_verification' AND used_at IS NULL`,
          [user.id]
        );
        await client.query(
          `INSERT INTO auth_tokens (user_id, token_hash, type, expires_at)
           VALUES ($1, $2, 'email_verification', NOW() + interval '24 hours')`,
          [user.id, sha256(rawToken)]
        );
      });

      const verifyUrl = `${getAppBaseUrl()}/#verify_token=${encodeURIComponent(rawToken)}`;
      const emailResult = await sendTransactionalEmail({
        to: email,
        subject: 'Confirma tu correo en MUUMORIA',
        text: `Hola ${user.full_name}, confirma tu correo ingresando a: ${verifyUrl} (expira en 24 horas).`,
        html: buildActionEmailHtml({
          greeting: `Hola ${user.full_name},`,
          intro:
            'Solicitaste un nuevo enlace de confirmación para activar tu cuenta en MUUMORIA. Haz clic en el siguiente botón para verificar tu correo:',
          buttonLabel: 'Confirmar correo electrónico',
          buttonUrl: verifyUrl,
          footerNote:
            'Este enlace es de un solo uso y expira en 24 horas. Si no creaste esta cuenta, puedes ignorar este mensaje.',
        }),
      });

      if (!emailResult.sent) {
        sendJson(res, 503, {
          error:
            'No se pudo enviar el correo de confirmación en este momento. Intenta de nuevo en unos minutos.',
        });
        return;
      }

      await recordSecurityEvent(req, 'verification_email_resent', user.id);
    }

    sendJson(res, 200, genericResponse);
  } catch (err) {
    console.error('[RESEND VERIFICATION ERROR]', err);
    sendJson(res, 500, { error: 'Error interno al reenviar el enlace de confirmación.' });
  }
}
