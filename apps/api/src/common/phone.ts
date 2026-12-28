/**
 * Phone number normalization for Iranian mobile numbers.
 *
 * Users type phone numbers in many shapes — with Persian or Arabic-Indic
 * digits, spaces, dashes, +98 / 0098 / 09 / bare prefixes. Everything is
 * normalized to the canonical MSISDN-without-plus form "98XXXXXXXXXX"
 * (98 + mobile number without the leading zero, e.g. "989123456789"),
 * which is what is stored in the unique `users.phone` column and used for
 * OTP lookup. OTP delivery uses the "+"-prefixed E.164 form.
 */

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

/** Replaces Persian/Arabic-Indic digits with ASCII digits. */
export function toAsciiDigits(input: string): string {
  let out = '';
  for (const ch of input) {
    const persian = PERSIAN_DIGITS.indexOf(ch);
    if (persian >= 0) {
      out += String(persian);
      continue;
    }
    const arabic = ARABIC_DIGITS.indexOf(ch);
    if (arabic >= 0) {
      out += String(arabic);
      continue;
    }
    out += ch;
  }
  return out;
}

/**
 * Normalizes any user-typed Iranian mobile number to "98XXXXXXXXXX",
 * or returns null when the input cannot be a mobile number.
 *
 * Accepted shapes (digits may be Persian/Arabic, separators may be
 * spaces, dashes, dots or parentheses):
 *   0912 345 6789   +98 912 345 6789   0098-912-345-6789
 *   98 912 345 6789  912 345 6789      (0912) 345-6789
 */
export function normalizeIranianMobile(input: string): string | null {
  if (typeof input !== 'string') return null;

  const digits = toAsciiDigits(input)
    .replace(/[\s\-().]/g, '')
    .replace(/^\+/, '');

  let national: string;
  if (digits.startsWith('0098')) {
    national = digits.slice(4);
  } else if (digits.startsWith('098')) {
    national = digits.slice(3);
  } else if (digits.startsWith('98')) {
    national = digits.slice(2);
  } else if (digits.startsWith('0')) {
    national = digits.slice(1);
  } else {
    national = digits;
  }

  // Iranian mobile: 9XXXXXXXXX — 10 digits starting with 9.
  if (!/^9\d{9}$/.test(national)) return null;

  return `98${national}`;
}

/** Formats a normalized number for display: 0912 345 6789. */
export function formatIranianMobile(normalized: string): string {
  const national = normalized.replace(/^98/, '0');
  return `${national.slice(0, 4)} ${national.slice(4, 7)} ${national.slice(7)}`;
}

/** E.164 form ("+989123456789") for delivery channels. */
export function toE164(normalized: string): string {
  return `+${normalized}`;
}
