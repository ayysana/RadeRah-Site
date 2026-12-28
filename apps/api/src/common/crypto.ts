import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  scryptSync,
  timingSafeEqual,
} from 'node:crypto';

/**
 * Cryptographic helpers shared by the authentication features:
 * - HMAC-SHA256 keyed digests for OTP codes and recovery codes (the raw
 *   value is never stored, and the key never leaves the server)
 * - AES-256-GCM encryption for TOTP secrets at rest
 * - RFC 6238 TOTP generation/verification (SHA-1, 6 digits, 30 s step,
 *   replay-protected by the TOTP counter) implemented directly on top of
 *   node:crypto instead of pulling a third-party authenticator dependency
 */

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** Encodes a buffer as RFC 4648 base32 (A-Z2-7, no padding). */
export function base32Encode(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

/** Decodes an RFC 4648 base32 string (padding optional, case-insensitive). */
export function base32Decode(input: string): Buffer {
  const clean = input.replace(/=+$/, '').toUpperCase().replace(/\s+/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) throw new Error(`Invalid base32 character: ${ch}`);
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

/** SHA-256 hex digest (for session tokens). */
export function sha256Hex(input: string | Buffer): string {
  return createHash('sha256').update(input).digest('hex');
}

/** Constant-time string comparison. */
export function safeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/** HMAC-SHA256 hex digest keyed with the server secret. */
export function hmacHex(secret: string, input: string): string {
  return createHmac('sha256', secret).update(input).digest('hex');
}

/**
 * Generates a 6-digit OTP: uniform over [0, 999999] via rejection-free
 * modulo of crypto random integers (the bias of 2^32 mod 10^6 is
 * negligible, and randomInt below is already unbiased).
 */
export function generateOtpCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, '0');
}

/** Cryptographically secure URL-safe token (default 32 bytes). */
export function generateToken(bytesLength = 32): string {
  return randomBytes(bytesLength).toString('base64url');
}

/** AES-256-GCM encryption of a secret at rest. Key derived via scrypt. */
export function encryptSecret(
  appSecret: string,
  plaintext: string,
): { ciphertext: string } {
  const salt = randomBytes(16);
  const key = scryptSync(appSecret, salt, 32);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return {
    ciphertext: [
      salt.toString('base64url'),
      iv.toString('base64url'),
      tag.toString('base64url'),
      encrypted.toString('base64url'),
    ].join('.'),
  };
}

/** AES-256-GCM decryption of encryptSecret() output. */
export function decryptSecret(
  appSecret: string,
  packed: string,
): { plaintext: string } {
  const [saltB64, ivB64, tagB64, dataB64] = packed.split('.');
  if (!saltB64 || !ivB64 || !tagB64 || !dataB64) {
    throw new Error('Malformed encrypted secret');
  }
  const salt = Buffer.from(saltB64, 'base64url');
  const key = scryptSync(appSecret, salt, 32);
  const decipher = createDecipheriv(
    'aes-256-gcm',
    key,
    Buffer.from(ivB64, 'base64url'),
  );
  decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataB64, 'base64url')),
    decipher.final(),
  ]);
  return { plaintext: decrypted.toString('utf8') };
}

/* ================================ TOTP ================================ */

const TOTP_STEP_SECONDS = 30;
const TOTP_DIGITS = 6;
const TOTP_WINDOW = 1; // ±1 step (30 s each side) for clock drift

/** Raw HOTP (RFC 4226) value for a counter. */
function hotp(
  secretBuffer: Buffer,
  counter: number,
  digits: number,
): string {
  const counterBuffer = Buffer.alloc(8);
  counterBuffer.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac('sha1', secretBuffer).update(counterBuffer).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);
  return String(binary % 10 ** digits).padStart(digits, '0');
}

export function totpCode(secretBase32: string, atMs = Date.now()): string {
  const counter = Math.floor(atMs / 1000 / TOTP_STEP_SECONDS);
  return hotp(base32Decode(secretBase32), counter, TOTP_DIGITS);
}

/**
 * Verifies a TOTP code and — importantly — reports the counter it matched,
 * so the caller can reject codes already used (replay protection).
 * Returns the matched counter, or null when the code is invalid.
 */
export function totpVerify(
  secretBase32: string,
  code: string,
  atMs = Date.now(),
): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const secretBuffer = base32Decode(secretBase32);
  const currentCounter = Math.floor(atMs / 1000 / TOTP_STEP_SECONDS);
  for (
    let counter = currentCounter - TOTP_WINDOW;
    counter <= currentCounter + TOTP_WINDOW;
    counter++
  ) {
    if (counter < 0) continue;
    if (safeEqualStrings(hotp(secretBuffer, counter, TOTP_DIGITS), code)) {
      return counter;
    }
  }
  return null;
}

/**
 * otpauth:// URI for authenticator apps (QR-code payload).
 */
export function totpUri(
  secretBase32: string,
  accountLabel: string,
  issuer = 'RadeRah',
): string {
  const label = encodeURIComponent(`${issuer}:${accountLabel}`);
  const params = new URLSearchParams({
    secret: secretBase32,
    issuer,
    algorithm: 'SHA1',
    digits: String(TOTP_DIGITS),
    period: String(TOTP_STEP_SECONDS),
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}

/** Generates a fresh 160-bit TOTP secret, base32-encoded. */
export function generateTotpSecret(): string {
  return base32Encode(randomBytes(20));
}

/* =========================== Recovery codes =========================== */

/** Generates a human-friendly recovery code: 2 groups of 5 base32 chars. */
export function generateRecoveryCode(): string {
  const raw = base32Encode(randomBytes(10));
  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}-${raw.slice(12, 16)}`;
}
