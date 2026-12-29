import type { INestApplication } from '@nestjs/common';
import { ValidationPipe, VersioningType } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter.js';
import { createRequestLogMiddleware } from './common/logging/request-logger.middleware.js';
import {
  createRateLimitMiddleware,
  resolveRateLimitOptions,
} from './common/security/rate-limit.middleware.js';
import { createSecurityMiddleware } from './common/security/security.middleware.js';
import {
  EnvironmentVariables,
  LogLevel,
  parseCorsOrigins,
} from './config/env.validation.js';

/** Express `trust proxy` accepts a hop count, a keyword or a subnet list. */
function parseTrustProxy(value: string): false | number | string {
  const trimmed = value.trim();
  if (!trimmed || trimmed === 'false' || trimmed === '0') return false;
  if (trimmed === 'true') return 1;
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  return trimmed;
}

function nestLogLevels(
  level: LogLevel,
): Array<'log' | 'error' | 'warn' | 'debug'> {
  switch (level) {
    case LogLevel.Debug:
      return ['log', 'error', 'warn', 'debug'];
    case LogLevel.Warn:
      return ['error', 'warn'];
    case LogLevel.Error:
      return ['error'];
    default:
      return ['log', 'error', 'warn'];
  }
}

/**
 * Application configuration shared between main.ts and the e2e test suite,
 * so tested routes behave exactly like the served application.
 */
export function configureApp(app: INestApplication): void {
  const config = app.get(ConfigService<EnvironmentVariables, true>);
  const nodeEnv = config.get('NODE_ENV', { infer: true });

  // Behind nginx/Caddy the client address arrives in X-Forwarded-For; trust
  // the configured proxy hops so rate limiting and audit logs see the real
  // client IP instead of the proxy's loopback address.
  const trustProxy = parseTrustProxy(config.get('TRUST_PROXY', { infer: true }));
  if (trustProxy !== false) {
    const instance = app.getHttpAdapter().getInstance() as {
      set?: (key: string, value: unknown) => void;
    };
    if (typeof instance.set === 'function') {
      instance.set('trust proxy', trustProxy);
    }
  }

  app.useLogger(nestLogLevels(config.get('LOG_LEVEL', { infer: true })));

  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });

  // Security headers. The API serves JSON and user-uploaded images/files,
  // so the CSP locks documents down completely while CORP allows the web
  // origin to embed images. HSTS is only sent in production (and only over
  // HTTPS, per the browser's rules).
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'none'"],
          baseUri: ["'none'"],
          formAction: ["'none'"],
          frameAncestors: ["'none'"],
        },
      },
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      referrerPolicy: { policy: 'no-referrer' },
      strictTransportSecurity:
        nodeEnv === 'production'
          ? { maxAge: 31536000, includeSubDomains: true, preload: false }
          : false,
    }),
  );

  // Cookie parsing (session + CSRF double-submit cookies).
  app.use(cookieParser());

  // Origin validation + CSRF double-submit for every state-changing
  // request, before routing.
  app.use(createSecurityMiddleware(config));

  // CORS for the web app (comma-separated origins, "*" allows all). The
  // value comes back already normalized (trimmed) from validation, and
  // parseCorsOrigins is the same splitter the validator used — so the
  // runtime list always matches what was validated at boot.
  const corsOrigin = config.get('CORS_ORIGIN', { infer: true });
  const origins = parseCorsOrigins(corsOrigin);
  app.enableCors({
    origin: origins.length === 1 && origins[0] === '*' ? true : origins,
    credentials: true,
  });

  // Per-IP rate limiting (auth, upload and general buckets). Health probes
  // are exempt; see rate-limit.middleware.ts for multi-instance notes.
  app.use(createRateLimitMiddleware(resolveRateLimitOptions(config)));

  // Structured access log without bodies, cookies, headers or query strings.
  app.use(createRequestLogMiddleware());

  // Reject unknown/non-validated request payloads globally.
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    }),
  );

  // Safe error responses: internals never reach the client, logs are redacted.
  app.useGlobalFilters(new AllExceptionsFilter());

  app.enableShutdownHooks();
}
