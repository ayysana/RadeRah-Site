/**
 * Removes or masks values that must never reach logs or the audit trail:
 * passwords, one-time codes, tokens, hashes, cookies and auth headers —
 * whatever key they hide under (camelCase, snake_case or kebab-case).
 */
const SENSITIVE_KEY = /(pass(word|wd)?|secret|token|otp|code$|totp|hash|cookie|authorization|api[-_]?key|csrf|recovery|license[-_]?key|private[-_]?key)/i;
const BEARER = /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi;
const LONG_SECRET = /\b[A-Fa-f0-9]{40,}\b/g; // sha256/hex blobs, TOTP secrets

export function isSensitiveKey(key: string): boolean {
  return SENSITIVE_KEY.test(key);
}

export function redact<T>(value: T, depth = 0): T {
  if (depth > 8) return value;
  if (Array.isArray(value)) {
    return value.map((item) => redact(item, depth + 1)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, inner] of Object.entries(value as Record<string, unknown>)) {
      out[key] = isSensitiveKey(key) ? '[redacted]' : redact(inner, depth + 1);
    }
    return out as T;
  }
  if (typeof value === 'string') {
    return value.replace(BEARER, 'Bearer [redacted]').replace(LONG_SECRET, '[redacted]') as unknown as T;
  }
  return value;
}

/** One-line, length-capped description of an error for logs (no stack). */
export function describeError(error: unknown): string {
  if (error instanceof Error) return `${error.name}: ${error.message}`.slice(0, 500);
  return String(error).slice(0, 500);
}
