/** Privacy helpers shared by notification providers, logs and API output. */

export function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length <= 4) return '***';
  return `${digits.slice(0, 3)}***${digits.slice(-4)}`;
}

export function maskEmail(email: string): string {
  const at = email.indexOf('@');
  if (at <= 0) return '***';
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  const head = local.slice(0, 2);
  return `${head}***@${domain}`;
}

export function maskRecipient(
  channel: string,
  recipient: string,
): string {
  return channel === 'SMS' ? maskPhone(recipient) : maskEmail(recipient);
}

const LONG_TOKEN = /[A-Za-z0-9_-]{24,}/g;

/**
 * Turns an arbitrary provider error into a short, single-line message that
 * is safe to persist and display: newlines removed, long token-like
 * substrings (API keys, bearer tokens) redacted, and length capped.
 */
export function sanitizeProviderError(error: unknown): string {
  let raw: string;
  if (error instanceof Error) {
    const prefix =
      error.name && error.name !== 'Error' ? `${error.name}: ` : '';
    const code = (error as { code?: unknown }).code;
    const codePrefix =
      typeof code === 'string' && /^[A-Za-z0-9_]{1,60}$/.test(code)
        ? `[${code}] `
        : '';
    raw = `${prefix}${codePrefix}${error.message}`;
  } else {
    raw = 'unknown_error';
  }
  return raw
    .replace(/[\r\n\t]+/g, ' ')
    .replace(LONG_TOKEN, '***')
    .slice(0, 300);
}

/** Formats a Toman amount with Persian thousands separators. */
export function formatToman(amount: number): string {
  try {
    return new Intl.NumberFormat('fa-IR').format(amount);
  } catch {
    return String(amount);
  }
}

/** Formats a date for a Persian SMS/email message. */
export function formatPersianDate(date: Date): string {
  try {
    return new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium' }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

/** Joins a user's first/last name, falling back to a friendly label. */
export function displayName(
  user: { firstName?: string | null; lastName?: string | null } | null | undefined,
  fallback = 'دانش‌آموز',
): string {
  const name = [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim();
  return name || fallback;
}
