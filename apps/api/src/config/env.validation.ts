// class-transformer/class-validator decorators rely on the Reflect metadata
// polyfill. Imported here so the module also works outside the Nest
// bootstrap (unit tests, scripts) and not only via main.ts.
import 'reflect-metadata';
import { plainToInstance, Transform } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  MaxLength,
  Min,
  validateSync,
} from 'class-validator';

export enum NodeEnvironment {
  Development = 'development',
  Production = 'production',
  Test = 'test',
}

/**
 * Splits a CORS_ORIGIN value into the list of origins the application uses.
 * Single source of truth shared by the boot-time validation and the CORS
 * setup (app.setup.ts), so a padded value like " * " can never bypass the
 * wildcard check yet still act as a wildcard at runtime.
 */
export function parseCorsOrigins(corsOrigin: string): string[] {
  return corsOrigin
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
}

/** Coerces "true"/"1"/"yes" (and real booleans) into a boolean. */
function toBoolean(value: unknown): unknown {
  if (value === undefined || value === null) return value;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (['true', '1', 'yes', 'on'].includes(normalized)) return true;
    if (['false', '0', 'no', 'off', ''].includes(normalized)) return false;
  }
  return value;
}

/**
 * Expected environment variables for the API, validated at boot time.
 * The API refuses to start when the configuration is invalid (fail fast)
 * instead of failing later at runtime with cryptic errors.
 */

export enum OtpDelivery {
  None = 'none',
  Console = 'console',
  Sms = 'sms',
}

export enum SmsProviderName {
  None = 'none',
  Kavenegar = 'kavenegar',
  Console = 'console',
}

export enum EmailProviderName {
  None = 'none',
  Smtp = 'smtp',
  Console = 'console',
}

export enum LogLevel {
  Debug = 'debug',
  Info = 'info',
  Warn = 'warn',
  Error = 'error',
}

export enum StorageDriver {
  Local = 'local',
  S3 = 's3',
}

export enum PaymentGatewayName {
  None = 'none',
  Zarinpal = 'zarinpal',
  Idpay = 'idpay',
  Mock = 'mock',
}

export class EnvironmentVariables {
  @IsEnum(NodeEnvironment)
  @IsOptional()
  NODE_ENV: NodeEnvironment = NodeEnvironment.Development;

  /**
   * API HTTP port (integer 1–65535). The web dev server occupies 3000, so the
   * API defaults to 4000. Explicitly transformed to a number — implicit
   * conversion relies on decorator metadata, which is not emitted by every
   * toolchain (e.g. vitest).
   */
  @IsInt()
  @Min(1)
  @Max(65535)
  @Transform(({ value }) => (value == null ? value : Number(value)))
  @IsOptional()
  PORT: number = 4000;

  /**
   * PostgreSQL connection string. Required — no silent defaults for
   * credentials, and only postgres:// / postgresql:// schemes are accepted.
   */
  @IsString()
  @IsNotEmpty()
  @Matches(/^postgres(ql)?:\/\//, {
    message:
      'DATABASE_URL must be a PostgreSQL connection string (postgres:// or postgresql://…)',
  })
  DATABASE_URL!: string;

  /**
   * Server-side secret used to key the HMACs that hash OTP codes,
   * recovery codes and session-adjacent values, and to derive the key that
   * encrypts TOTP secrets at rest. Required in every environment; at least
   * 32 characters in production. Generate with e.g.
   *   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   */
  @IsString()
  @IsNotEmpty()
  APP_SECRET!: string;

  /**
   * How one-time passwords are delivered. "console" writes the code to the
   * server log (local development only); the default "none" rejects delivery —
   * production must integrate a real SMS gateway before enabling student
   * login. OTP codes are never returned in HTTP responses.
   */
  @IsEnum(OtpDelivery)
  @IsOptional()
  OTP_DELIVERY: OtpDelivery = OtpDelivery.None;

  /**
   * Session lifetime in hours (default 7 days). Applies to the session
   * cookie (Max-Age) and the server-side session record alike.
   */
  @IsInt()
  @Min(1)
  @Max(24 * 30)
  @Transform(({ value }) => (value == null ? value : Number(value)))
  @IsOptional()
  SESSION_TTL_HOURS: number = 7 * 24;

  /**
   * Comma-separated list of allowed browser origins ("*" for development
   * only). Normalized (trimmed) before validation, and the application
   * consumes the same normalized value through parseCorsOrigins().
   */
  @IsString()
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  CORS_ORIGIN: string = 'http://localhost:3000';

  /* --------------------------- SpotPlayer (Phase 3) --------------------------- */

  /**
   * Master switch for the SpotPlayer DRM integration. Kept OFF until a real
   * SpotPlayer account + API key are configured; while off, the player
   * endpoint answers 503 with a clear Persian message instead of faking
   * playback.
   */
  @Transform(({ value }) => toBoolean(value))
  @IsOptional()
  SPOTPLAYER_ENABLED: boolean = false;

  /**
   * SpotPlayer API key (sent in the `$API` header). Server-side only — never
   * exposed to the browser. Required whenever SPOTPLAYER_ENABLED is true.
   */
  @IsString()
  @IsOptional()
  SPOTPLAYER_API_KEY?: string;

  @IsUrl({ require_tld: false })
  @IsOptional()
  SPOTPLAYER_API_BASE: string = 'https://panel.spotplayer.ir';

  /** Origin of the official SpotPlayer web player (cookie sync target). */
  @IsUrl({ require_tld: false })
  @IsOptional()
  SPOTPLAYER_WEB_APP_URL: string = 'https://app.spotplayer.ir';

  /** Official web player script. */
  @IsUrl({ require_tld: false })
  @IsOptional()
  SPOTPLAYER_WEB_SCRIPT_URL: string =
    'https://app.spotplayer.ir/assets/js/app-api.js';

  /**
   * Domain the browser-side `X` cookie is scoped to (e.g. `.raderah.ir`).
   * Leave empty to use a host-only cookie.
   */
  @IsString()
  @IsOptional()
  SPOTPLAYER_COOKIE_DOMAIN?: string;

  /**
   * Watermark text template. Supported placeholders: {phone}, {email},
   * {name}, {userId}. The watermark is burned into the video by SpotPlayer
   * and must be tied to the student to deter sharing.
   */
  @IsString()
  @IsOptional()
  SPOTPLAYER_WATERMARK_TEMPLATE: string = '{phone}';

  /** Total concurrent device limit (SpotPlayer `device.p0`). */
  @IsInt()
  @Min(0)
  @Max(99)
  @Transform(({ value }) => (value == null ? value : Number(value)))
  @IsOptional()
  SPOTPLAYER_DEVICE_LIMIT: number = 1;

  /** Web player device limit (SpotPlayer `device.p6`). */
  @IsInt()
  @Min(0)
  @Max(99)
  @Transform(({ value }) => (value == null ? value : Number(value)))
  @IsOptional()
  SPOTPLAYER_WEB_DEVICE_LIMIT: number = 1;

  /** Desktop + mobile app device limit (SpotPlayer `device.p1..p5`). */
  @IsInt()
  @Min(0)
  @Max(99)
  @Transform(({ value }) => (value == null ? value : Number(value)))
  @IsOptional()
  SPOTPLAYER_APP_DEVICE_LIMIT: number = 0;

  /** License lifetime in days (0 disables expiry). */
  @IsInt()
  @Min(0)
  @Max(3650)
  @Transform(({ value }) => (value == null ? value : Number(value)))
  @IsOptional()
  SPOTPLAYER_LICENSE_DAYS: number = 365;

  /** SpotPlayer test licenses (24h, free) — never enable in production. */
  @Transform(({ value }) => toBoolean(value))
  @IsOptional()
  SPOTPLAYER_TEST_LICENSE: boolean = false;

  /** Offline viewing window in seconds (SpotPlayer `offline`). */
  @IsInt()
  @Min(0)
  @Max(86400)
  @Transform(({ value }) => (value == null ? value : Number(value)))
  @IsOptional()
  SPOTPLAYER_OFFLINE_SECONDS: number = 0;

  /** Watermark placement flags (bitmask, 511 = all positions). */
  @IsInt()
  @Min(1)
  @Max(511)
  @Transform(({ value }) => (value == null ? value : Number(value)))
  @IsOptional()
  SPOTPLAYER_WATERMARK_POSITION: number = 511;

  /** Seconds between watermark relocations (1–3600). */
  @IsInt()
  @Min(1)
  @Max(3600)
  @Transform(({ value }) => (value == null ? value : Number(value)))
  @IsOptional()
  SPOTPLAYER_WATERMARK_REPOSITION: number = 15;

  /** Watermark margin in pixels (0–1000). */
  @IsInt()
  @Min(0)
  @Max(1000)
  @Transform(({ value }) => (value == null ? value : Number(value)))
  @IsOptional()
  SPOTPLAYER_WATERMARK_MARGIN: number = 40;

  /* ---------------------------- Storage (Phase 4) ---------------------------- */

  /**
   * Object storage backend. Production must use `s3` (any S3-compatible
   * provider: ArvanCloud, AWS, MinIO). `local` is for development and tests.
   */
  @IsEnum(StorageDriver)
  @IsOptional()
  STORAGE_DRIVER: StorageDriver = StorageDriver.Local;

  /** Directory used by the local storage driver. */
  @IsString()
  @IsOptional()
  STORAGE_LOCAL_DIR: string = '/tmp/raderah-storage';

  /** Maximum educational file upload size in megabytes. */
  @IsInt()
  @Min(1)
  @Max(200)
  @Transform(({ value }) => (value == null ? value : Number(value)))
  @IsOptional()
  STORAGE_MAX_FILE_MB: number = 50;

  /** Maximum article image upload size in megabytes. */
  @IsInt()
  @Min(1)
  @Max(100)
  @Transform(({ value }) => (value == null ? value : Number(value)))
  @IsOptional()
  STORAGE_IMAGE_MAX_MB: number = 10;

  /** Lifetime of signed download links, in seconds. */
  @IsInt()
  @Min(15)
  @Max(3600)
  @Transform(({ value }) => (value == null ? value : Number(value)))
  @IsOptional()
  STORAGE_DOWNLOAD_TTL_SECONDS: number = 120;

  /** S3-compatible endpoint (e.g. https://s3.ir-thr-at1.arvanstorage.ir). */
  @IsUrl({ require_tld: false })
  @IsOptional()
  S3_ENDPOINT?: string;

  @IsString()
  @IsOptional()
  S3_REGION: string = 'us-east-1';

  @IsString()
  @IsOptional()
  S3_BUCKET?: string;

  @IsString()
  @IsOptional()
  S3_ACCESS_KEY_ID?: string;

  @IsString()
  @IsOptional()
  S3_SECRET_ACCESS_KEY?: string;

  @Transform(({ value }) => toBoolean(value))
  @IsOptional()
  S3_FORCE_PATH_STYLE: boolean = true;

  /** Optional public base URL for stored objects (if the bucket is public). */
  @IsUrl({ require_tld: false })
  @IsOptional()
  S3_PUBLIC_BASE_URL?: string;

  /* ---------------------------- Payments (Phase 5) ---------------------------- */

  /**
   * Master switch for online payments. Kept OFF until the eNAMAD approval
   * and real gateway credentials are available; while off, checkout answers
   * 503 with a clear Persian message instead of faking a successful payment.
   */
  @Transform(({ value }) => toBoolean(value))
  @IsOptional()
  PAYMENT_ENABLED: boolean = false;

  /**
   * Payment gateway driver. `zarinpal` and `idpay` are real Iranian
   * gateways; `mock` exists for automated tests only and is rejected in
   * production.
   */
  @IsEnum(PaymentGatewayName)
  @IsOptional()
  PAYMENT_GATEWAY: PaymentGatewayName = PaymentGatewayName.None;

  /** Zarinpal merchant id (36-char UUID). Required when gateway=zarinpal. */
  @IsString()
  @IsOptional()
  ZARINPAL_MERCHANT_ID?: string;

  /** IDPay API key. Required when gateway=idpay. */
  @IsString()
  @IsOptional()
  IDPAY_API_KEY?: string;

  /**
   * Public origin of the API, used to build the gateway callback URL
   * (`${base}/api/v1/payments/callback/<gateway>`).
   */
  @IsUrl({ require_tld: false })
  @IsOptional()
  PAYMENT_CALLBACK_BASE_URL: string = 'http://localhost:4000';

  /**
   * Web page the API redirects the browser to after verifying a payment.
   * Query params `status`, `order` and `ref` are appended.
   */
  @IsString()
  @IsOptional()
  PAYMENT_RESULT_URL: string = 'http://localhost:3000/#/payment/result';

  /** How long a pending order stays payable before it expires. */
  @IsInt()
  @Min(5)
  @Max(24 * 60)
  @Transform(({ value }) => (value == null ? value : Number(value)))
  @IsOptional()
  PAYMENT_ORDER_TTL_MINUTES: number = 30;

  /** Route gateway requests to the provider's sandbox (never in production). */
  @Transform(({ value }) => toBoolean(value))
  @IsOptional()
  PAYMENT_SANDBOX: boolean = false;

  /* -------------------------- Notifications (Phase 7) -------------------------- */

  /**
   * SMS gateway driver used for notifications (and for OTP delivery when
   * OTP_DELIVERY=sms). `kavenegar` is a real Iranian SMS provider; `console`
   * is for local development only and is rejected in production.
   */
  @IsEnum(SmsProviderName)
  @IsOptional()
  SMS_PROVIDER: SmsProviderName = SmsProviderName.None;

  /** Kavenegar API key — server-side only, never exposed to the browser. */
  @IsString()
  @IsOptional()
  KAVENEGAR_API_KEY?: string;

  /** Kavenegar sender line (e.g. `10004346`). */
  @IsString()
  @IsOptional()
  KAVENEGAR_SENDER?: string;

  @IsUrl({ require_tld: false })
  @IsOptional()
  KAVENEGAR_API_BASE: string = 'https://api.kavenegar.com';

  /** Optional Kavenegar `tag` parameter attached to every SMS. */
  @IsString()
  @IsOptional()
  SMS_DEFAULT_TAG?: string;

  /** Per-request timeout for the SMS gateway, in milliseconds. */
  @IsInt()
  @Min(1000)
  @Max(60000)
  @Transform(({ value }) => (value == null ? value : Number(value)))
  @IsOptional()
  SMS_TIMEOUT_MS: number = 10000;

  /**
   * Email transport for notifications. `smtp` works with any SMTP provider;
   * `console` is for local development only and is rejected in production.
   */
  @IsEnum(EmailProviderName)
  @IsOptional()
  EMAIL_PROVIDER: EmailProviderName = EmailProviderName.None;

  @IsString()
  @IsOptional()
  SMTP_HOST?: string;

  @IsInt()
  @Min(1)
  @Max(65535)
  @Transform(({ value }) => (value == null ? value : Number(value)))
  @IsOptional()
  SMTP_PORT: number = 587;

  @Transform(({ value }) => toBoolean(value))
  @IsOptional()
  SMTP_SECURE: boolean = false;

  @IsString()
  @IsOptional()
  SMTP_USER?: string;

  @IsString()
  @IsOptional()
  SMTP_PASS?: string;

  /** From address for outbound email (e.g. `رَدِ راه <no-reply@raderah.ir>`). */
  @IsString()
  @IsOptional()
  EMAIL_FROM?: string;

  /** Maximum delivery attempts per notification (including the first try). */
  @IsInt()
  @Min(1)
  @Max(10)
  @Transform(({ value }) => (value == null ? value : Number(value)))
  @IsOptional()
  NOTIFICATION_MAX_ATTEMPTS: number = 3;

  /** Base delay before an automatic retry, in milliseconds (exponential). */
  @IsInt()
  @Min(0)
  @Max(3600000)
  @Transform(({ value }) => (value == null ? value : Number(value)))
  @IsOptional()
  NOTIFICATION_RETRY_DELAY_MS: number = 30000;

  /**
   * Whether failed notifications are retried automatically in the
   * background. Disabled in tests so delivery state stays deterministic.
   */
  @Transform(({ value }) => toBoolean(value))
  @IsOptional()
  NOTIFICATION_AUTO_RETRY: boolean = true;

  /* -------------------- Security & infrastructure (Phase 8) -------------------- */

  /**
   * Express `trust proxy` setting. Required behind a reverse proxy (nginx,
   * Caddy, a load balancer) so `req.ip` resolves to the real client address
   * for rate limiting and audit logs. Accepts a hop count ("1"), "true"
   * (trust the first proxy), "loopback", a subnet, or "false"/empty (direct).
   */
  @IsString()
  @MaxLength(200)
  @IsOptional()
  TRUST_PROXY: string = '';

  /** Minimum log level emitted by the API logger. */
  @IsEnum(LogLevel)
  @IsOptional()
  LOG_LEVEL: LogLevel = LogLevel.Info;

  /** Master switch for the in-process HTTP rate limiter. */
  @Transform(({ value }) => toBoolean(value))
  @IsOptional()
  RATE_LIMIT_ENABLED: boolean = true;

  /** Length of a rate-limit window, in seconds. */
  @IsInt()
  @Min(10)
  @Max(3600)
  @Transform(({ value }) => (value == null ? value : Number(value)))
  @IsOptional()
  RATE_LIMIT_WINDOW_SECONDS: number = 60;

  /** General API requests allowed per IP per window. */
  @IsInt()
  @Min(10)
  @Max(100000)
  @Transform(({ value }) => (value == null ? value : Number(value)))
  @IsOptional()
  RATE_LIMIT_MAX: number = 300;

  /** Authentication requests allowed per IP per window (stricter). */
  @IsInt()
  @Min(3)
  @Max(10000)
  @Transform(({ value }) => (value == null ? value : Number(value)))
  @IsOptional()
  RATE_LIMIT_AUTH_MAX: number = 20;

  /** File/image upload requests allowed per IP per window. */
  @IsInt()
  @Min(3)
  @Max(10000)
  @Transform(({ value }) => (value == null ? value : Number(value)))
  @IsOptional()
  RATE_LIMIT_UPLOAD_MAX: number = 30;

  /** Maximum PostgreSQL pool connections per API instance. */
  @IsInt()
  @Min(1)
  @Max(100)
  @Transform(({ value }) => (value == null ? value : Number(value)))
  @IsOptional()
  DATABASE_POOL_MAX: number = 10;

  /** Time to wait for a free database connection before failing, in ms. */
  @IsInt()
  @Min(500)
  @Max(60000)
  @Transform(({ value }) => (value == null ? value : Number(value)))
  @IsOptional()
  DATABASE_CONNECTION_TIMEOUT_MS: number = 10000;
}

/**
 * Validation hook for ConfigModule.forRoot({ validate }).
 * Returns a typed, coerced configuration object.
 */
export function validateEnvironment(
  config: Record<string, unknown>,
): EnvironmentVariables {
  // NOTE: implicit conversion is intentionally disabled. class-transformer
  // coerces the string "false" to boolean `true` (Boolean("false") === true)
  // before our @Transform runs, which would make every boolean flag
  // impossible to switch off from the environment. Numeric fields carry an
  // explicit @Transform(Number) instead.
  const validated = plainToInstance(EnvironmentVariables, config);
  const errors = validateSync(validated, { whitelist: true });

  if (errors.length > 0) {
    const details = errors.map((error) => `  - ${error.toString()}`).join('\n');
    throw new Error(`Environment variable validation failed:\n${details}`);
  }

  // CORS_ORIGIN must resolve to at least one usable origin — a blank or
  // comma-only value would silently disable cross-origin requests.
  const corsOrigins = parseCorsOrigins(validated.CORS_ORIGIN);
  if (corsOrigins.length === 0) {
    throw new Error(
      'Environment variable validation failed:\n' +
        '  - CORS_ORIGIN must list at least one origin (or be omitted to use ' +
        'the default).',
    );
  }

  // A wildcard CORS policy must not leak into production deployments. The
  // check runs on the normalized origin list, so "*", " * " and lists that
  // merely contain a (padded) wildcard entry are all rejected.
  if (
    validated.NODE_ENV === NodeEnvironment.Production &&
    corsOrigins.includes('*')
  ) {
    throw new Error(
      'Environment variable validation failed:\n' +
        '  - CORS_ORIGIN="*" is not allowed in production. ' +
        'List the allowed origins explicitly.',
    );
  }

  // The application secret keys every credential hash and the TOTP-secret
  // encryption; a short or defaulted value must never reach production.
  if (
    validated.NODE_ENV === NodeEnvironment.Production &&
    (validated.APP_SECRET.length < 32 || validated.APP_SECRET.startsWith('change-me-'))
  ) {
    throw new Error(
      'Environment variable validation failed:\n' +
        '  - APP_SECRET must be a non-placeholder secret of at least 32 characters in production ' +
        '(generate with `node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"`).',
    );
  }

  // OTP codes logged to the console are acceptable for local development
  // only; production must not silently fall back to a channel that users
  // cannot be authenticated through safely.
  if (
    validated.NODE_ENV === NodeEnvironment.Production &&
    validated.OTP_DELIVERY === OtpDelivery.Console
  ) {
    throw new Error(
      'Environment variable validation failed:\n' +
        '  - OTP_DELIVERY="console" is not allowed in production. ' +
        'Integrate the SMS gateway first and keep the default "none".',
    );
  }

  // SpotPlayer cannot run without an API key, and placeholder credentials
  // must never reach production.
  if (validated.SPOTPLAYER_ENABLED) {
    if (!validated.SPOTPLAYER_API_KEY || !validated.SPOTPLAYER_API_KEY.trim()) {
      throw new Error(
        'Environment variable validation failed:\n' +
          '  - SPOTPLAYER_ENABLED=true requires SPOTPLAYER_API_KEY to be set.',
      );
    }
    if (
      validated.NODE_ENV === NodeEnvironment.Production &&
      validated.SPOTPLAYER_API_KEY.startsWith('change-me-')
    ) {
      throw new Error(
        'Environment variable validation failed:\n' +
          '  - SPOTPLAYER_API_KEY must be a real SpotPlayer API key in production.',
      );
    }
  }

  if (
    validated.NODE_ENV === NodeEnvironment.Production &&
    validated.SPOTPLAYER_TEST_LICENSE
  ) {
    throw new Error(
      'Environment variable validation failed:\n' +
        '  - SPOTPLAYER_TEST_LICENSE must not be enabled in production.',
    );
  }

  // Object storage: S3 needs bucket + credentials; production must not keep
  // uploads on the app container's ephemeral disk.
  if (validated.STORAGE_DRIVER === StorageDriver.S3) {
    const missing = [
      !validated.S3_BUCKET ? 'S3_BUCKET' : null,
      !validated.S3_ACCESS_KEY_ID ? 'S3_ACCESS_KEY_ID' : null,
      !validated.S3_SECRET_ACCESS_KEY ? 'S3_SECRET_ACCESS_KEY' : null,
    ].filter(Boolean);
    if (missing.length > 0) {
      throw new Error(
        'Environment variable validation failed:\n' +
          `  - STORAGE_DRIVER="s3" requires ${missing.join(', ')}.`,
      );
    }
    if (
      validated.NODE_ENV === NodeEnvironment.Production &&
      ((validated.S3_ACCESS_KEY_ID ?? '').startsWith('change-me-') ||
        (validated.S3_SECRET_ACCESS_KEY ?? '').startsWith('change-me-'))
    ) {
      throw new Error(
        'Environment variable validation failed:\n' +
          '  - S3_ACCESS_KEY_ID / S3_SECRET_ACCESS_KEY must be real credentials in production.',
      );
    }
  }
  // Uploads on the container's ephemeral disk disappear on redeploy and
  // cannot be shared across instances — production must use S3-compatible
  // object storage (ArvanCloud, AWS, MinIO).
  if (
    validated.NODE_ENV === NodeEnvironment.Production &&
    validated.STORAGE_DRIVER !== StorageDriver.S3
  ) {
    throw new Error(
      'Environment variable validation failed:\n' +
        '  - STORAGE_DRIVER="s3" is required in production ' +
        '(local disk is for development and tests only).',
    );
  }

  // Payments: the gateway must be fully configured before it can be enabled,
  // and the fake test gateway must never be reachable in production.
  if (
    validated.NODE_ENV === NodeEnvironment.Production &&
    validated.PAYMENT_GATEWAY === PaymentGatewayName.Mock
  ) {
    throw new Error(
      'Environment variable validation failed:\n' +
        '  - PAYMENT_GATEWAY="mock" is not allowed in production.',
    );
  }
  if (validated.PAYMENT_ENABLED) {
    if (validated.PAYMENT_GATEWAY === PaymentGatewayName.None) {
      throw new Error(
        'Environment variable validation failed:\n' +
          '  - PAYMENT_ENABLED=true requires PAYMENT_GATEWAY to be set ' +
          '(zarinpal or idpay).',
      );
    }
    if (
      validated.PAYMENT_GATEWAY === PaymentGatewayName.Zarinpal &&
      (!validated.ZARINPAL_MERCHANT_ID ||
        !validated.ZARINPAL_MERCHANT_ID.trim())
    ) {
      throw new Error(
        'Environment variable validation failed:\n' +
          '  - PAYMENT_GATEWAY="zarinpal" requires ZARINPAL_MERCHANT_ID.',
      );
    }
    if (
      validated.PAYMENT_GATEWAY === PaymentGatewayName.Idpay &&
      (!validated.IDPAY_API_KEY || !validated.IDPAY_API_KEY.trim())
    ) {
      throw new Error(
        'Environment variable validation failed:\n' +
          '  - PAYMENT_GATEWAY="idpay" requires IDPAY_API_KEY.',
      );
    }
    if (
      validated.NODE_ENV === NodeEnvironment.Production &&
      ((validated.ZARINPAL_MERCHANT_ID ?? '').startsWith('change-me-') ||
        (validated.IDPAY_API_KEY ?? '').startsWith('change-me-'))
    ) {
      throw new Error(
        'Environment variable validation failed:\n' +
          '  - Payment gateway credentials must be real values in production.',
      );
    }
  }
  if (
    validated.NODE_ENV === NodeEnvironment.Production &&
    validated.PAYMENT_SANDBOX
  ) {
    throw new Error(
      'Environment variable validation failed:\n' +
        '  - PAYMENT_SANDBOX must not be enabled in production.',
    );
  }

  // Notifications: console providers are a development convenience only, and
  // a provider must be fully configured before it can be selected.
  if (
    validated.NODE_ENV === NodeEnvironment.Production &&
    validated.SMS_PROVIDER === SmsProviderName.Console
  ) {
    throw new Error(
      'Environment variable validation failed:\n' +
        '  - SMS_PROVIDER="console" is not allowed in production. ' +
        'Configure a real SMS gateway (e.g. kavenegar) or keep "none".',
    );
  }
  if (validated.SMS_PROVIDER === SmsProviderName.Kavenegar) {
    const missing = [
      !validated.KAVENEGAR_API_KEY?.trim() ? 'KAVENEGAR_API_KEY' : null,
      !validated.KAVENEGAR_SENDER?.trim() ? 'KAVENEGAR_SENDER' : null,
    ].filter(Boolean);
    if (missing.length > 0) {
      throw new Error(
        'Environment variable validation failed:\n' +
          `  - SMS_PROVIDER="kavenegar" requires ${missing.join(', ')}.`,
      );
    }
    if (
      validated.NODE_ENV === NodeEnvironment.Production &&
      (validated.KAVENEGAR_API_KEY ?? '').startsWith('change-me-')
    ) {
      throw new Error(
        'Environment variable validation failed:\n' +
          '  - KAVENEGAR_API_KEY must be a real API key in production.',
      );
    }
  }
  if (
    validated.NODE_ENV === NodeEnvironment.Production &&
    validated.EMAIL_PROVIDER === EmailProviderName.Console
  ) {
    throw new Error(
      'Environment variable validation failed:\n' +
        '  - EMAIL_PROVIDER="console" is not allowed in production. ' +
        'Configure SMTP or keep "none".',
    );
  }
  if (validated.EMAIL_PROVIDER === EmailProviderName.Smtp) {
    const missing = [
      !validated.SMTP_HOST?.trim() ? 'SMTP_HOST' : null,
      !validated.EMAIL_FROM?.trim() ? 'EMAIL_FROM' : null,
    ].filter(Boolean);
    if (missing.length > 0) {
      throw new Error(
        'Environment variable validation failed:\n' +
          `  - EMAIL_PROVIDER="smtp" requires ${missing.join(', ')}.`,
      );
    }
    if (Boolean(validated.SMTP_USER) !== Boolean(validated.SMTP_PASS)) {
      throw new Error(
        'Environment variable validation failed:\n' +
          '  - SMTP_USER and SMTP_PASS must be set together (or both omitted).',
      );
    }
    if (
      validated.NODE_ENV === NodeEnvironment.Production &&
      (validated.SMTP_PASS ?? '').startsWith('change-me-')
    ) {
      throw new Error(
        'Environment variable validation failed:\n' +
          '  - SMTP_PASS must be a real credential in production.',
      );
    }
  }
  // OTP delivery through SMS requires an SMS provider to actually be chosen.
  if (validated.OTP_DELIVERY === OtpDelivery.Sms) {
    if (
      validated.SMS_PROVIDER !== SmsProviderName.Kavenegar &&
      validated.SMS_PROVIDER !== SmsProviderName.Console
    ) {
      throw new Error(
        'Environment variable validation failed:\n' +
          '  - OTP_DELIVERY="sms" requires SMS_PROVIDER to be configured ' +
          '(kavenegar in production, console in local development).',
      );
    }
  }
  return validated;
}
