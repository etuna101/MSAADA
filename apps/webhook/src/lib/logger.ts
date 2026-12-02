/**
 * Privacy-safe logger for MSaada.
 * NEVER logs raw phone numbers, wa_ids, or message bodies.
 */

export function maskId(value: string | null | undefined): string {
  if (!value) return 'none';
  if (value.length <= 8) return '***';
  return `***${value.slice(-6)}`;
}

export function scrubPii(text: string): string {
  // Mask any E.164 or Kenyan-style phone digit sequence
  return text.replace(/(?:\+?\d[\d\s-]{6,16}\d)/g, '[REDACTED_PHONE]');
}

function writeLog(level: 'info' | 'warn' | 'error', event: string, meta?: Record<string, unknown>) {
  const safeMeta: Record<string, unknown> = {};
  if (meta) {
    for (const [k, v] of Object.entries(meta)) {
      // Drop any accidentally passed sensitive keys
      if (['phone', 'phone_e164', 'from', 'body', 'message', 'text', 'secret'].includes(k)) {
        safeMeta[k] = '[OMITTED]';
      } else if (typeof v === 'string') {
        safeMeta[k] = scrubPii(v);
      } else {
        safeMeta[k] = v;
      }
    }
  }

  const entry = JSON.stringify({
    ts: new Date().toISOString(),
    level,
    event: scrubPii(event),
    ...safeMeta,
  });

  if (level === 'error') {
    console.error(entry);
  } else if (level === 'warn') {
    console.warn(entry);
  } else {
    console.log(entry);
  }
}

export const logger = {
  info: (event: string, meta?: Record<string, unknown>) => writeLog('info', event, meta),
  warn: (event: string, meta?: Record<string, unknown>) => writeLog('warn', event, meta),
  error: (event: string, meta?: Record<string, unknown>) => writeLog('error', event, meta),
};
