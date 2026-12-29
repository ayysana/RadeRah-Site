import { maskPhoneForLog, redactForLog } from './redact.js';

describe('redactForLog', () => {
  it('removes credentials from PostgreSQL connection strings', () => {
    const out = redactForLog(
      'connect failed postgresql://raderah:supersecret@db.internal:5432/raderah',
    );
    expect(out).not.toContain('supersecret');
    expect(out).toContain('postgresql://***@db.internal');
  });

  it('redacts bearer tokens', () => {
    const out = redactForLog('Authorization: Bearer abc123.def456-ghi');
    expect(out).not.toContain('abc123');
    expect(out).toContain('***');
  });

  it('redacts key=value secrets', () => {
    const out = redactForLog(
      'password=hunter2 api_key: "sk-live-123" token=abc cookie=xyz',
    );
    expect(out).not.toContain('hunter2');
    expect(out).not.toContain('sk-live-123');
    expect(out).not.toContain('abc');
    expect(out).not.toContain('xyz');
  });

  it('redacts long opaque tokens', () => {
    const token = 'A'.repeat(40);
    const out = redactForLog(`received ${token} from provider`);
    expect(out).not.toContain(token);
    expect(out).toContain('***');
  });

  it('masks Iranian mobile numbers', () => {
    const out = redactForLog('OTP sent to 09123456789');
    expect(out).not.toContain('09123456789');
    expect(out).toContain('091***6789');
  });

  it('normalizes errors to a single redacted line', () => {
    const err = new Error('boom\nwith newline');
    const out = redactForLog(err);
    expect(out).toContain('Error: boom with newline');
    expect(out).not.toContain('\n');
  });

  it('handles non-string, non-error input safely', () => {
    expect(redactForLog({ secret: 'x' })).toBe('unknown');
    expect(redactForLog(null)).toBe('unknown');
  });

  it('caps output length', () => {
    const out = redactForLog('x'.repeat(5000));
    expect(out.length).toBeLessThanOrEqual(1000);
  });
});

describe('maskPhoneForLog', () => {
  it('keeps the prefix and last four digits', () => {
    expect(maskPhoneForLog('+989121234567')).toBe('989***4567');
  });

  it('masks short values completely', () => {
    expect(maskPhoneForLog('123')).toBe('***');
  });
});
