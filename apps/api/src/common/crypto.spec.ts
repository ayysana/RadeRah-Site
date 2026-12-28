import {
  base32Decode,
  base32Encode,
  decryptSecret,
  encryptSecret,
  generateOtpCode,
  generateRecoveryCode,
  generateTotpSecret,
  generateToken,
  hmacHex,
  safeEqualStrings,
  sha256Hex,
  totpCode,
  totpUri,
  totpVerify,
} from './crypto.js';

describe('base32', () => {
  it('round-trips RFC 4648 test vectors', () => {
    expect(base32Encode(Buffer.from('foobar'))).toBe('MZXW6YTBOI');
    expect(base32Encode(Buffer.from('fooba'))).toBe('MZXW6YTB');
    expect(base32Encode(Buffer.from('foob'))).toBe('MZXW6YQ');
    expect(base32Encode(Buffer.from('foo'))).toBe('MZXW6');
    expect(base32Encode(Buffer.from('f'))).toBe('MY');
    expect(base32Decode(base32Encode(Buffer.from('hello world'))).toString()).toBe('hello world');
    expect(base32Decode('mzxw6ytboi').toString()).toBe('foobar');
  });

  it('accepts padding and lowercase', () => {
    expect(base32Decode('MZXW6YTBOI=====').toString()).toBe('foobar');
  });

  it('rejects invalid characters', () => {
    expect(() => base32Decode('MZXW6YTBO1')).toThrow(/base32/);
  });
});

describe('digests and tokens', () => {
  it('hmacHex is deterministic and keyed', () => {
    expect(hmacHex('key', 'msg')).toBe(hmacHex('key', 'msg'));
    expect(hmacHex('key', 'msg')).not.toBe(hmacHex('other-key', 'msg'));
  });

  it('sha256Hex matches the known digest', () => {
    expect(sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });

  it('safeEqualStrings compares in constant time and by content', () => {
    expect(safeEqualStrings('aaa', 'aaa')).toBe(true);
    expect(safeEqualStrings('aaa', 'aab')).toBe(false);
    expect(safeEqualStrings('aaa', 'aa')).toBe(false);
  });

  it('generateToken is URL-safe and unique', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 100; i++) seen.add(generateToken(32));
    expect(seen.size).toBe(100);
    expect(generateToken(32)).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it('generateOtpCode is 6 digits', () => {
    for (let i = 0; i < 50; i++) {
      expect(generateOtpCode()).toMatch(/^\d{6}$/);
    }
  });

  it('generateRecoveryCode has the expected shape', () => {
    expect(generateRecoveryCode()).toMatch(/^[A-Z2-7]{4}(?:-[A-Z2-7]{4}){3}$/);
  });

  it('generateTotpSecret is 32 base32 chars (160 bits)', () => {
    expect(generateTotpSecret()).toMatch(/^[A-Z2-7]{32}$/);
  });
});

describe('AES-256-GCM secret encryption', () => {
  it('round-trips and binds to the app secret', () => {
    const { ciphertext } = encryptSecret('app-secret', 'JBSWY3DPEHPK3PXP');
    expect(ciphertext).not.toContain('JBSWY3DPEHPK3PXP');
    expect(decryptSecret('app-secret', ciphertext).plaintext).toBe(
      'JBSWY3DPEHPK3PXP',
    );
    expect(() => decryptSecret('different', ciphertext)).toThrow();
  });

  it('uses a fresh IV every time', () => {
    const a = encryptSecret('k', 'v').ciphertext;
    const b = encryptSecret('k', 'v').ciphertext;
    expect(a).not.toBe(b);
  });
});

describe('TOTP (RFC 6238 / RFC 4226 vectors)', () => {
  // RFC 4226 Appendix D test secret (ASCII "12345678901234567890").
  const secret = base32Encode(Buffer.from('12345678901234567890'));

  it('generates the reference codes at their RFC 6238 epochs', () => {
    // RFC 6238 Appendix B, SHA-1 vectors, truncated to 6 digits:
    //   T = 59 s          → counter 1        → 94287082 → 287082
    //   T = 1111111109 s  → counter 37037036 → 07081804 → 081804
    //   T = 1111111111 s  → counter 37037037 → 14050471 → 050471
    //   T = 1234567890 s  → counter 41152263 → 89005924 → 005924
    expect(totpVerify(secret, '287082', 59_000)).toBe(1);
    expect(totpVerify(secret, '081804', 1_111_111_109_000)).toBe(37_037_036);
    expect(totpVerify(secret, '050471', 1_111_111_111_000)).toBe(37_037_037);
    expect(totpVerify(secret, '005924', 1_234_567_890_000)).toBe(41_152_263);
  });

  it('accepts a code within ±1 step but not beyond', () => {
    const at = 1_000_000_000_000; // counter 33,333,333
    const code = totpCode(secret, at);
    expect(totpVerify(secret, code, at)).toBe(33_333_333);
    // same code 90 s later (3 steps out of window) must fail
    expect(totpVerify(secret, code, at + 90_000)).toBeNull();
    // same code 15 s later (within the +1 step window) still matches
    expect(totpVerify(secret, code, at + 15_000)).not.toBeNull();
  });

  it('rejects malformed codes and reports counters for replay checks', () => {
    expect(totpVerify(secret, '12', 59_000)).toBeNull();
    expect(totpVerify(secret, 'abcdef', 59_000)).toBeNull();
    expect(totpVerify(secret, '000000', 59_000)).not.toBe(1);
  });

  it('builds the otpauth:// URI', () => {
    const uri = totpUri(secret, 'ops@raderah.ir');
    expect(uri).toContain('otpauth://totp/RadeRah%3Aops%40raderah.ir');
    expect(uri).toContain(`secret=${secret}`);
    expect(uri).toContain('period=30');
    expect(uri).toContain('digits=6');
  });
});
