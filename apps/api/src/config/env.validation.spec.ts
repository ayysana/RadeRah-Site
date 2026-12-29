import { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from './env.validation.js';
import { parseCorsOrigins, validateEnvironment } from './env.validation.js';

const APP_SECRET = 'a'.repeat(64);
const DB = 'postgresql://user:pass@localhost:5432/raderah';
/** Production rejects local storage — every production fixture needs an S3 block. */
const S3 = {
  STORAGE_DRIVER: 's3',
  S3_BUCKET: 'raderah',
  S3_ACCESS_KEY_ID: 'key',
  S3_SECRET_ACCESS_KEY: 'secret',
};

describe('validateEnvironment', () => {
  it('accepts a valid production configuration and coerces types', () => {
    const result = validateEnvironment({
      NODE_ENV: 'production',
      PORT: '4000',
      APP_SECRET,
      DATABASE_URL: DB,
      // Production must not keep uploads on the app container's disk.
      STORAGE_DRIVER: 's3',
      S3_BUCKET: 'raderah',
      S3_ACCESS_KEY_ID: 'key',
      S3_SECRET_ACCESS_KEY: 'secret',
      RATE_LIMIT_MAX: '150',
    });

    expect(result.NODE_ENV).toBe('production');
    expect(result.PORT).toBe(4000);
    expect(result.DATABASE_URL).toBe(DB);
    expect(result.RATE_LIMIT_MAX).toBe(150);
    expect(result.DATABASE_SSL).toBe('require');
  });

  it('refuses local storage in production', () => {
    expect(() =>
      validateEnvironment({ NODE_ENV: 'production', APP_SECRET, DATABASE_URL: DB }),
    ).toThrow(/STORAGE_DRIVER="local"/);
  });

  it('applies safe defaults for optional variables', () => {
    const result = validateEnvironment({
      APP_SECRET,
      DATABASE_URL: DB,
    });

    expect(result.NODE_ENV).toBe('development');
    expect(result.PORT).toBe(4000);
    expect(result.CORS_ORIGIN).toBe('http://localhost:3000');
    expect(result.OTP_DELIVERY).toBe('none');
    expect(result.SESSION_TTL_HOURS).toBe(7 * 24);
  });

  it('rejects a missing DATABASE_URL', () => {
    expect(() => validateEnvironment({ APP_SECRET })).toThrow(/DATABASE_URL/);
  });

  it('rejects an invalid NODE_ENV', () => {
    expect(() =>
      validateEnvironment({
        NODE_ENV: 'staging',
        APP_SECRET,
        DATABASE_URL: DB,
      }),
    ).toThrow(/NODE_ENV/);
  });

  it('rejects an invalid PORT', () => {
    expect(() =>
      validateEnvironment({
        PORT: 'not-a-port',
        APP_SECRET,
        DATABASE_URL: DB,
      }),
    ).toThrow(/PORT/);
  });

  it('rejects an empty DATABASE_URL', () => {
    expect(() => validateEnvironment({ APP_SECRET, DATABASE_URL: '' })).toThrow(
      /DATABASE_URL/,
    );
  });

  it('rejects a non-postgresql DATABASE_URL', () => {
    expect(() =>
      validateEnvironment({
        APP_SECRET,
        DATABASE_URL: 'mysql://user:pass@localhost:3306/raderah',
      }),
    ).toThrow(/DATABASE_URL/);
  });

  it('accepts both postgres:// and postgresql:// schemes', () => {
    const short = validateEnvironment({
      APP_SECRET,
      DATABASE_URL: 'postgres://user:pass@localhost:5432/raderah',
    });
    expect(short.DATABASE_URL).toBe('postgres://user:pass@localhost:5432/raderah');
  });

  it('rejects a missing APP_SECRET', () => {
    expect(() => validateEnvironment({ DATABASE_URL: DB })).toThrow(/APP_SECRET/);
  });

  it('rejects an empty APP_SECRET', () => {
    expect(() =>
      validateEnvironment({ APP_SECRET: '', DATABASE_URL: DB }),
    ).toThrow(/APP_SECRET/);
  });

  it('rejects a short APP_SECRET in production', () => {
    expect(() =>
      validateEnvironment({
        NODE_ENV: 'production',
      ...S3,
        APP_SECRET: 'too-short',
        DATABASE_URL: DB,
      }),
    ).toThrow(/APP_SECRET/);
  });

  it('accepts a short APP_SECRET outside production (e.g. local sandboxes)', () => {
    const result = validateEnvironment({
      NODE_ENV: 'development',
      APP_SECRET: 'dev-secret',
      DATABASE_URL: DB,
    });
    expect(result.APP_SECRET).toBe('dev-secret');
  });

  it('rejects the example secret in production', () => {
    expect(() => validateEnvironment({
      NODE_ENV: 'production',
      ...S3,
      APP_SECRET: 'change-me-generate-with-openssl-rand-hex-32',
      DATABASE_URL: DB,
    })).toThrow(/APP_SECRET/);
  });

  it('rejects OTP_DELIVERY="console" in production', () => {
    expect(() =>
      validateEnvironment({
        NODE_ENV: 'production',
      ...S3,
        APP_SECRET,
        DATABASE_URL: DB,
        OTP_DELIVERY: 'console',
      }),
    ).toThrow(/OTP_DELIVERY/);
  });

  it('allows OTP_DELIVERY="console" outside production', () => {
    const result = validateEnvironment({
      NODE_ENV: 'development',
      APP_SECRET,
      DATABASE_URL: DB,
      OTP_DELIVERY: 'console',
    });
    expect(result.OTP_DELIVERY).toBe('console');
  });

  it('parses explicit boolean strings correctly (including "false")', () => {
    const off = validateEnvironment({
      APP_SECRET,
      DATABASE_URL: DB,
      SPOTPLAYER_ENABLED: 'false',
      PAYMENT_ENABLED: 'false',
      S3_FORCE_PATH_STYLE: 'false',
    });
    expect(off.SPOTPLAYER_ENABLED).toBe(false);
    expect(off.PAYMENT_ENABLED).toBe(false);
    expect(off.S3_FORCE_PATH_STYLE).toBe(false);

    const on = validateEnvironment({
      APP_SECRET,
      DATABASE_URL: DB,
      SPOTPLAYER_ENABLED: 'true',
      SPOTPLAYER_API_KEY: 'real-key',
    });
    expect(on.SPOTPLAYER_ENABLED).toBe(true);
  });

  it('rejects an unknown OTP_DELIVERY value', () => {
    expect(() =>
      validateEnvironment({
        APP_SECRET,
        DATABASE_URL: DB,
        OTP_DELIVERY: 'sms',
      }),
    ).toThrow(/OTP_DELIVERY/);
  });

  it('coerces SESSION_TTL_HOURS and bounds it', () => {
    const result = validateEnvironment({
      APP_SECRET,
      DATABASE_URL: DB,
      SESSION_TTL_HOURS: '48',
    });
    expect(result.SESSION_TTL_HOURS).toBe(48);

    expect(() =>
      validateEnvironment({
        APP_SECRET,
        DATABASE_URL: DB,
        SESSION_TTL_HOURS: '0',
      }),
    ).toThrow(/SESSION_TTL_HOURS/);
  });

  it('rejects CORS_ORIGIN="*" in production', () => {
    expect(() =>
      validateEnvironment({
        NODE_ENV: 'production',
      ...S3,
        CORS_ORIGIN: '*',
        APP_SECRET,
        DATABASE_URL: DB,
      }),
    ).toThrow(/CORS_ORIGIN/);
  });

  it('allows CORS_ORIGIN="*" outside production', () => {
    const result = validateEnvironment({
      NODE_ENV: 'development',
      CORS_ORIGIN: '*',
      APP_SECRET,
      DATABASE_URL: DB,
    });
    expect(result.CORS_ORIGIN).toBe('*');
  });

  it('rejects CORS_ORIGIN=" * " (padded wildcard) in production', () => {
    expect(() =>
      validateEnvironment({
        NODE_ENV: 'production',
      ...S3,
        CORS_ORIGIN: ' * ',
        APP_SECRET,
        DATABASE_URL: DB,
      }),
    ).toThrow(/CORS_ORIGIN/);
  });

  it('rejects a production CORS_ORIGIN list containing a padded wildcard', () => {
    expect(() =>
      validateEnvironment({
        NODE_ENV: 'production',
      ...S3,
        CORS_ORIGIN: 'https://raderah.example, * ',
        APP_SECRET,
        DATABASE_URL: DB,
      }),
    ).toThrow(/CORS_ORIGIN/);
  });

  it('rejects a whitespace-only CORS_ORIGIN', () => {
    expect(() =>
      validateEnvironment({
        CORS_ORIGIN: '   ',
        APP_SECRET,
        DATABASE_URL: DB,
      }),
    ).toThrow(/CORS_ORIGIN/);
  });

  it('normalizes CORS_ORIGIN padding and yields the origin list the app uses', () => {
    const result = validateEnvironment({
      NODE_ENV: 'production',
      ...S3,
      CORS_ORIGIN:
        '  https://raderah.example ,  https://www.raderah.example  ',
      APP_SECRET,
      DATABASE_URL: DB,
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
      APP_SECRET,
      DATABASE_URL: DB,
    });

    expect(result.CORS_ORIGIN).toBe('*');
    expect(parseCorsOrigins(result.CORS_ORIGIN)).toEqual(['*']);
  });
});

describe('SpotPlayer configuration', () => {
  it('defaults to disabled with safe limits', () => {
    const result = validateEnvironment({ APP_SECRET, DATABASE_URL: DB });
    expect(result.SPOTPLAYER_ENABLED).toBe(false);
    expect(result.SPOTPLAYER_DEVICE_LIMIT).toBe(1);
    expect(result.SPOTPLAYER_WEB_DEVICE_LIMIT).toBe(1);
    expect(result.SPOTPLAYER_LICENSE_DAYS).toBe(365);
    expect(result.SPOTPLAYER_WEB_SCRIPT_URL).toContain('app.spotplayer.ir');
  });

  it('requires an API key when enabled', () => {
    expect(() =>
      validateEnvironment({
        APP_SECRET,
        DATABASE_URL: DB,
        SPOTPLAYER_ENABLED: 'true',
      }),
    ).toThrow(/SPOTPLAYER_API_KEY/);
  });

  it('accepts an enabled configuration with a key', () => {
    const result = validateEnvironment({
      APP_SECRET,
      DATABASE_URL: DB,
      SPOTPLAYER_ENABLED: 'true',
      SPOTPLAYER_API_KEY: 'real-key',
      SPOTPLAYER_DEVICE_LIMIT: '2',
    });
    expect(result.SPOTPLAYER_ENABLED).toBe(true);
    expect(result.SPOTPLAYER_DEVICE_LIMIT).toBe(2);
  });

  it('rejects placeholder keys and test licenses in production', () => {
    expect(() =>
      validateEnvironment({
        NODE_ENV: 'production',
      ...S3,
        APP_SECRET,
        DATABASE_URL: DB,
        SPOTPLAYER_ENABLED: 'true',
        SPOTPLAYER_API_KEY: 'change-me-key',
      }),
    ).toThrow(/SPOTPLAYER_API_KEY/);
    expect(() =>
      validateEnvironment({
        NODE_ENV: 'production',
      ...S3,
        APP_SECRET,
        DATABASE_URL: DB,
        SPOTPLAYER_ENABLED: 'true',
        SPOTPLAYER_API_KEY: 'real-key',
        SPOTPLAYER_TEST_LICENSE: 'true',
      }),
    ).toThrow(/SPOTPLAYER_TEST_LICENSE/);
  });
});

describe('Storage configuration', () => {
  it('defaults to local storage with safe limits', () => {
    const result = validateEnvironment({ APP_SECRET, DATABASE_URL: DB });
    expect(result.STORAGE_DRIVER).toBe('local');
    expect(result.STORAGE_MAX_FILE_MB).toBe(50);
    expect(result.STORAGE_DOWNLOAD_TTL_SECONDS).toBe(120);
  });

  it('requires bucket and credentials when s3 is selected', () => {
    expect(() =>
      validateEnvironment({
        APP_SECRET,
        DATABASE_URL: DB,
        STORAGE_DRIVER: 's3',
      }),
    ).toThrow(/S3_BUCKET/);
  });

  it('accepts a complete s3 configuration', () => {
    const result = validateEnvironment({
      APP_SECRET,
      DATABASE_URL: DB,
      STORAGE_DRIVER: 's3',
      S3_BUCKET: 'raderah-content',
      S3_ACCESS_KEY_ID: 'key',
      S3_SECRET_ACCESS_KEY: 'secret',
      S3_ENDPOINT: 'https://s3.ir-thr-at1.arvanstorage.ir',
    });
    expect(result.STORAGE_DRIVER).toBe('s3');
    expect(result.S3_BUCKET).toBe('raderah-content');
  });
});

describe('Payment configuration', () => {
  it('defaults to disabled with no gateway', () => {
    const result = validateEnvironment({ APP_SECRET, DATABASE_URL: DB });
    expect(result.PAYMENT_ENABLED).toBe(false);
    expect(result.PAYMENT_GATEWAY).toBe('none');
    expect(result.PAYMENT_ORDER_TTL_MINUTES).toBe(30);
  });

  it('rejects enabling payments without a gateway', () => {
    expect(() =>
      validateEnvironment({
        APP_SECRET,
        DATABASE_URL: DB,
        PAYMENT_ENABLED: 'true',
      }),
    ).toThrow(/PAYMENT_GATEWAY/);
  });

  it('requires a merchant id for zarinpal', () => {
    expect(() =>
      validateEnvironment({
        APP_SECRET,
        DATABASE_URL: DB,
        PAYMENT_ENABLED: 'true',
        PAYMENT_GATEWAY: 'zarinpal',
      }),
    ).toThrow(/ZARINPAL_MERCHANT_ID/);
  });

  it('requires an api key for idpay', () => {
    expect(() =>
      validateEnvironment({
        APP_SECRET,
        DATABASE_URL: DB,
        PAYMENT_ENABLED: 'true',
        PAYMENT_GATEWAY: 'idpay',
      }),
    ).toThrow(/IDPAY_API_KEY/);
  });

  it('accepts a complete zarinpal configuration', () => {
    const result = validateEnvironment({
      APP_SECRET,
      DATABASE_URL: DB,
      PAYMENT_ENABLED: 'true',
      PAYMENT_GATEWAY: 'zarinpal',
      ZARINPAL_MERCHANT_ID: '00000000-0000-0000-0000-000000000000',
    });
    expect(result.PAYMENT_ENABLED).toBe(true);
    expect(result.PAYMENT_GATEWAY).toBe('zarinpal');
  });

  it('accepts the mock gateway outside production', () => {
    const result = validateEnvironment({
      APP_SECRET,
      DATABASE_URL: DB,
      PAYMENT_ENABLED: 'true',
      PAYMENT_GATEWAY: 'mock',
    });
    expect(result.PAYMENT_GATEWAY).toBe('mock');
  });

  it('rejects the mock gateway and sandbox mode in production', () => {
    expect(() =>
      validateEnvironment({
        NODE_ENV: 'production',
      ...S3,
        APP_SECRET,
        DATABASE_URL: DB,
        PAYMENT_ENABLED: 'true',
        PAYMENT_GATEWAY: 'mock',
      }),
    ).toThrow(/mock/);
    expect(() =>
      validateEnvironment({
        NODE_ENV: 'production',
      ...S3,
        APP_SECRET,
        DATABASE_URL: DB,
        PAYMENT_ENABLED: 'true',
        PAYMENT_GATEWAY: 'zarinpal',
        ZARINPAL_MERCHANT_ID: 'real-merchant',
        PAYMENT_SANDBOX: 'true',
      }),
    ).toThrow(/PAYMENT_SANDBOX/);
  });

  it('rejects placeholder gateway credentials in production', () => {
    expect(() =>
      validateEnvironment({
        NODE_ENV: 'production',
      ...S3,
        APP_SECRET,
        DATABASE_URL: DB,
        PAYMENT_ENABLED: 'true',
        PAYMENT_GATEWAY: 'zarinpal',
        ZARINPAL_MERCHANT_ID: 'change-me-merchant',
      }),
    ).toThrow(/credentials/);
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
