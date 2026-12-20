const REDACTED_KEY_RE =
  /pass(word)?|token|secret|pepper|cookie|authorization|apikey|api_key|email|phone|mfa/i;
const INLINE_EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;

export function sanitizeLogValue(value: unknown, depth: number = 0): unknown {
  if (depth > 4) return '[TRUNCATED]';
  if (value === null || value === undefined) return value;
  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message.replace(INLINE_EMAIL_RE, '[email_redacted]').slice(0, 300),
    };
  }
  if (typeof value === 'string') {
    return value.replace(INLINE_EMAIL_RE, '[email_redacted]').slice(0, 500);
  }
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) {
    return value.slice(0, 20).map(item => sanitizeLogValue(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = REDACTED_KEY_RE.test(k) ? '[REDACTED]' : sanitizeLogValue(v, depth + 1);
    }
    return out;
  }
  return String(value);
}

function emit(level: 'info' | 'warn' | 'error', event: string, data?: Record<string, unknown>): void {
  const entry = {
    ts: new Date().toISOString(),
    level,
    event,
    ...(data ? (sanitizeLogValue(data) as Record<string, unknown>) : {}),
  };
  const line = JSON.stringify(entry);
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.info(line);
}

export function logInfo(event: string, meta?: Record<string, unknown>): void {
  emit('info', event, meta);
}

export function logWarn(event: string, meta?: Record<string, unknown>): void {
  emit('warn', event, meta);
}

export function logError(event: string, err?: unknown, meta?: Record<string, unknown>): void {
  emit('error', event, {
    ...(meta || {}),
    ...(err !== undefined ? { err: sanitizeLogValue(err) } : {}),
  });
}
