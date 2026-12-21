import nodemailer from 'nodemailer';
import { escapeHtml } from './crypto.js';
import { getResendConfig, getSmtpConfig, isProduction } from './env.js';
import { logError, logWarn } from './logger.js';

export type EmailProviderName = 'resend' | 'smtp' | 'none';

export interface EmailPayload {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export interface ActionEmailOptions {
  greeting: string;
  intro: string;
  buttonLabel: string;
  buttonUrl: string;
  footerNote: string;
}

export function getEmailProviderName(): EmailProviderName {
  if (getResendConfig().apiKey) return 'resend';
  if (getSmtpConfig()) return 'smtp';
  return 'none';
}

export function isEmailProviderConfigured(): boolean {
  return getEmailProviderName() !== 'none';
}

export function buildActionEmailHtml(opts: ActionEmailOptions): string {
  const safeGreeting = escapeHtml(opts.greeting);
  const safeIntro = escapeHtml(opts.intro);
  const safeLabel = escapeHtml(opts.buttonLabel);
  const safeUrl = escapeHtml(opts.buttonUrl);
  const safeFooter = escapeHtml(opts.footerNote);

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>MUUMORIA</title>
</head>
<body style="margin:0;padding:24px;background-color:#F4F1EA;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1F2937;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;margin:0 auto;background-color:#FFFFFF;border-radius:16px;overflow:hidden;border:1px solid #E5E0D5;">
    <tr>
      <td style="background-color:#18392B;padding:20px 24px;">
        <div style="font-size:12px;font-weight:700;letter-spacing:0.14em;color:#F8F2DC;text-transform:uppercase;">MUUMORIA</div>
        <div style="font-size:11px;color:#D8CEB3;margin-top:4px;">Gestión ganadera offline-first</div>
      </td>
    </tr>
    <tr>
      <td style="padding:28px 24px;font-size:14px;line-height:1.6;">
        <p style="margin:0 0 12px 0;font-weight:700;color:#111827;">${safeGreeting}</p>
        <p style="margin:0 0 22px 0;color:#374151;">${safeIntro}</p>
        <p style="margin:0 0 24px 0;">
          <a href="${safeUrl}" style="display:inline-block;background-color:#18392B;color:#FFFDF6;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:10px;">
            ${safeLabel}
          </a>
        </p>
        <p style="margin:0 0 8px 0;font-size:12px;color:#6B7280;">Si el botón no funciona, copia y pega este enlace en tu navegador:</p>
        <p style="margin:0 0 20px 0;font-size:12px;word-break:break-all;">
          <a href="${safeUrl}" style="color:#18392B;text-decoration:underline;">${safeUrl}</a>
        </p>
        <p style="margin:0;font-size:12px;color:#6B7280;border-top:1px solid #EFECE4;padding-top:14px;">${safeFooter}</p>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export async function sendTransactionalEmail(
  payload: EmailPayload
): Promise<{ sent: boolean; provider: EmailProviderName }> {
  const provider = getEmailProviderName();

  if (provider === 'none') {
    if (!isProduction()) {
      logWarn('email_provider_missing_dev', { subject: payload.subject });
    } else {
      logWarn('email_provider_missing_prod', { subject: payload.subject });
    }
    return { sent: false, provider: 'none' };
  }

  if (provider === 'resend') {
    const { apiKey, from } = getResendConfig();
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);

      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: [payload.to],
          subject: payload.subject,
          html: payload.html,
          text: payload.text,
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (!response.ok) {
        logError('email_delivery_failed', { provider: 'resend', status: response.status });
        return { sent: false, provider: 'resend' };
      }

      return { sent: true, provider: 'resend' };
    } catch (err) {
      logError('email_delivery_failed', { provider: 'resend', error: err });
      return { sent: false, provider: 'resend' };
    }
  }

  const smtp = getSmtpConfig();
  if (!smtp) {
    return { sent: false, provider: 'none' };
  }

  const transporter = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    auth: {
      user: smtp.user,
      pass: smtp.pass,
    },
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 10000,
  });

  try {
    await transporter.sendMail({
      from: smtp.from,
      to: payload.to,
      subject: payload.subject,
      text: payload.text,
      html: payload.html,
    });
    return { sent: true, provider: 'smtp' };
  } catch (err) {
    logError('email_delivery_failed', { provider: 'smtp', error: err });
    return { sent: false, provider: 'smtp' };
  } finally {
    transporter.close();
  }
}
