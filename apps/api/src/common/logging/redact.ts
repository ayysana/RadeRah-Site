/**
 * Log redaction helpers. Anything written to stdout/stderr goes through
 * these functions so connection strings, bearer tokens, API keys, cookies
 * and phone numbers never end up in log aggregation.
 */

const CONNECTION_STRING = /(postgres(?:ql)?:\/\/)[^\s@/]+@/gi;
const BEARER_TOKEN = /Bearer\s+[A-Za-z0-9._~+/=-]+/gi;
const KEY_VALUE =
  /\b(password|passwd|pwd|secret|token|api[_-]?key|authorization|cookie|x-csrf-token)\b\s*[:=]\s*("[^"]*"|'[^']*'|\S+)/gi;
const LONG_TOKEN = /[A-Za-z0-9_-]{32,}/g;
const IRAN_MOBILE = /(?:\+?98|0)9\d{9}/g;

function maskPhoneMatch(match: string): string {
  const digits = match.replace(/\D/g, '');
  if (digits.length < 8) return '***';
  return `${digits.slice(0, 3)}***${digits.slice(-4)}`;
}

/** Converts any thrown value into a single-line, redacted string. */
export function redactForLog(input: unknown): string {
  let text: string;
  if (typeof input === 'string') {
    text = input;
  } else if (input instanceof Error) {
    text = `${input.name}: ${input.message}`;
  } else {
    text = 'unknown';
  }

  return text
    .replace(CONNECTION_STRING, '$1***@')
    .replace(BEARER_TOKEN, 'Bearer ***')
    .replace(KEY_VALUE, '$1=***')
    .replace(LONG_TOKEN, '***')
    .replace(IRAN_MOBILE, maskPhoneMatch)
    .replace(/[\r\n\t]+/g, ' ')
    .slice(0, 1000);
}

/** Masks an Iranian mobile number for display in logs. */
export function maskPhoneForLog(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 8) return '***';
  return `${digits.slice(0, 3)}***${digits.slice(-4)}`;
}
