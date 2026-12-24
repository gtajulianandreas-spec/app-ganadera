import crypto from 'node:crypto';

export function isProduction(): boolean {
  return process.env.NODE_ENV === 'production' || process.env.VERCEL_ENV === 'production';
}

export function getAppBaseUrl(): string {
  const raw = process.env.APP_BASE_URL || (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'http://localhost:3000');
  return raw.replace(/\/+$/, '');
}

export const NATIVE_CAPACITOR_ORIGINS = [
  'https://localhost',
  'capacitor://localhost',
] as const;

export function isNativeCapacitorOrigin(origin: string | undefined | null): boolean {
  if (!origin) return false;
  return (NATIVE_CAPACITOR_ORIGINS as readonly string[]).includes(origin.trim());
}

export function getAllowedOrigins(): string[] {
  const origins = new Set<string>();
  origins.add(new URL(getAppBaseUrl()).origin);
  if (process.env.VERCEL_URL) {
    origins.add(`https://${process.env.VERCEL_URL}`);
  }
  return Array.from(origins);
}

export function getServerPepper(): string {
  const pepper = process.env.AUTH_SERVER_PEPPER;
  if (isProduction() && (!pepper || pepper.length < 32)) {
    throw new Error('AUTH_SERVER_PEPPER must be configured with at least 32 characters in production.');
  }
  return pepper || 'dev-only-insecure-pepper-change-in-production-32bytes';
}

export function getDatabaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error('DATABASE_URL environment variable is not configured.');
  }
  return url;
}

export function getGoogleOAuthConfig(): { clientId: string; clientSecret: string; redirectUri: string } {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error('GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must be configured.');
  }
  return {
    clientId,
    clientSecret,
    redirectUri: `${getAppBaseUrl()}/api/auth/google/callback`,
  };
}

export function getResendConfig(): { apiKey: string | undefined; from: string } {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  return {
    apiKey: apiKey && apiKey.length > 0 ? apiKey : undefined,
    from: process.env.EMAIL_FROM?.trim() || 'MUUMORIA <no-reply@muumoria.vercel.app>',
  };
}

export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
}

export function getSmtpConfig(): SmtpConfig | null {
  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();
  if (!host || !user || !pass) return null;

  const parsedPort = Number(process.env.SMTP_PORT || '465');
  const port = Number.isInteger(parsedPort) && parsedPort > 0 ? parsedPort : 465;
  const secureRaw = process.env.SMTP_SECURE?.trim().toLowerCase();
  const secure =
    secureRaw === 'true' ? true : secureRaw === 'false' ? false : port === 465;
  const from = process.env.EMAIL_FROM?.trim() || `MUUMORIA <${user}>`;

  return { host, port, secure, user, pass, from };
}

export function getPrivacyPolicyVersion(): string {
  return process.env.PRIVACY_POLICY_VERSION || '2026-12-v3';
}

export const SUPER_ADMIN_EMAIL = 'julian.carreno.galvis@gmail.com';

export function getAdminEmails(): string[] {
  const raw = process.env.ADMIN_EMAILS;
  if (raw && raw.trim().length > 0) {
    return raw
      .split(',')
      .map(e => e.trim().toLowerCase())
      .filter(Boolean);
  }
  return [SUPER_ADMIN_EMAIL];
}

export function isSuperAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return getAdminEmails().includes(email.trim().toLowerCase());
}

export function isVerifiedSuperAdmin(
  email: string | null | undefined,
  emailVerified: boolean
): boolean {
  return emailVerified === true && isSuperAdminEmail(email);
}

export function getMfaEncryptionKey(): Buffer {
  const raw =
    process.env.MFA_ENCRYPTION_KEY ||
    `${getServerPepper()}:muumoria_mfa_v1`;
  return crypto.createHash('sha256').update(raw).digest();
}

export function getRevenueCatConfig(): {
  webhookAuthSecret: string | undefined;
  secretApiKey: string | undefined;
} {
  const webhookAuthSecret = process.env.REVENUECAT_WEBHOOK_AUTH_SECRET?.trim();
  const secretApiKey = process.env.REVENUECAT_SECRET_API_KEY?.trim();
  return {
    webhookAuthSecret: webhookAuthSecret && webhookAuthSecret.length > 0 ? webhookAuthSecret : undefined,
    secretApiKey: secretApiKey && secretApiKey.length > 0 ? secretApiKey : undefined,
  };
}
