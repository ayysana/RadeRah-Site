import { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from './env.validation.js';
import { parseCorsOrigins, validateEnvironment } from './env.validation.js';

describe('validateEnvironment', () => {
  it('accepts a valid configuration and coerces types', () => {
    const result = validateEnvironment({
      NODE_ENV: 'production',
      PORT: '4000',
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/raderah',
    });

    expect(result.NODE_ENV).toBe('production');
    expect(result.PORT).toBe(4000);
    expect(result.DATABASE_URL).toBe(
      'postgresql://user:pass@localhost:5432/raderah',
    );
  });

  it('applies safe defaults for optional variables', () => {
    const result = validateEnvironment({
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/raderah',
    });

    expect(result.NODE_ENV).toBe('development');
    expect(result.PORT).toBe(4000);
    expect(result.CORS_ORIGIN).toBe('http://localhost:3000');
  });

  it('rejects a missing DATABASE_URL', () => {
    expect(() => validateEnvironment({})).toThrow(/DATABASE_URL/);
  });

  it('rejects an invalid NODE_ENV', () => {
    expect(() =>
      validateEnvironment({
        NODE_ENV: 'staging',
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/raderah',
      }),
    ).toThrow(/NODE_ENV/);
  });

  it('rejects an invalid PORT', () => {
    expect(() =>
      validateEnvironment({
        PORT: 'not-a-port',
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/raderah',
      }),
    ).toThrow(/PORT/);
  });

  it('rejects an empty DATABASE_URL', () => {
    expect(() => validateEnvironment({ DATABASE_URL: '' })).toThrow(
      /DATABASE_URL/,
    );
  });

  it('rejects a non-postgresql DATABASE_URL', () => {
    expect(() =>
      validateEnvironment({
        DATABASE_URL: 'mysql://user:pass@localhost:3306/raderah',
      }),
    ).toThrow(/DATABASE_URL/);
  });

  it('accepts both postgres:// and postgresql:// schemes', () => {
    const short = validateEnvironment({
      DATABASE_URL: 'postgres://user:pass@localhost:5432/raderah',
    });
    expect(short.DATABASE_URL).toBe(
      'postgres://user:pass@localhost:5432/raderah',
    );
  });

  it('rejects CORS_ORIGIN="*" in production', () => {
    expect(() =>
      validateEnvironment({
        NODE_ENV: 'production',
        CORS_ORIGIN: '*',
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/raderah',
      }),
    ).toThrow(/CORS_ORIGIN/);
  });

  it('allows CORS_ORIGIN="*" outside production', () => {
    const result = validateEnvironment({
      NODE_ENV: 'development',
      CORS_ORIGIN: '*',
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/raderah',
    });
    expect(result.CORS_ORIGIN).toBe('*');
  });

  it('rejects CORS_ORIGIN=" * " (padded wildcard) in production', () => {
    expect(() =>
      validateEnvironment({
        NODE_ENV: 'production',
        CORS_ORIGIN: ' * ',
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/raderah',
      }),
    ).toThrow(/CORS_ORIGIN/);
  });

  it('rejects a production CORS_ORIGIN list containing a padded wildcard', () => {
    expect(() =>
      validateEnvironment({
        NODE_ENV: 'production',
        CORS_ORIGIN: 'https://raderah.example, * ',
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/raderah',
      }),
    ).toThrow(/CORS_ORIGIN/);
  });

  it('rejects a whitespace-only CORS_ORIGIN', () => {
    expect(() =>
      validateEnvironment({
        CORS_ORIGIN: '   ',
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/raderah',
      }),
    ).toThrow(/CORS_ORIGIN/);
  });

  it('normalizes CORS_ORIGIN padding and yields the origin list the app uses', () => {
    const result = validateEnvironment({
      NODE_ENV: 'production',
      CORS_ORIGIN:
        '  https://raderah.example ,  https://www.raderah.example  ',
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/raderah',
    });

    // the stored value is the trimmed string …
    expect(result.CORS_ORIGIN).toBe(
      'https://raderah.example ,  https://www.raderah.example',
    );
    // … and the application consumes the normalized list
    expect(parseCorsOrigins(result.CORS_ORIGIN)).toEqual([
      'https://raderah.example',
      'https://www.raderah.example',
    ]);
  });

  it('allows and normalizes a padded wildcard outside production', () => {
    const result = validateEnvironment({
      NODE_ENV: 'development',
      CORS_ORIGIN: ' * ',
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/raderah',
    });

    expect(result.CORS_ORIGIN).toBe('*');
    expect(parseCorsOrigins(result.CORS_ORIGIN)).toEqual(['*']);
  });
});

describe('parseCorsOrigins', () => {
  it('trims whitespace around each origin', () => {
    expect(parseCorsOrigins(' a.example , b.example ')).toEqual([
      'a.example',
      'b.example',
    ]);
  });

  it('drops empty entries', () => {
    expect(parseCorsOrigins('a.example,, ,b.example')).toEqual([
      'a.example',
      'b.example',
    ]);
  });

  it('turns a padded wildcard into the exact wildcard entry', () => {
    expect(parseCorsOrigins(' * ')).toEqual(['*']);
  });
});

// Keep a reference so ConfigService's types are exercised by the compiler.
export type ApiConfig = ConfigService<EnvironmentVariables, true>;
