import type { INestApplication } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AllExceptionsFilter } from './common/errors/all-exceptions.filter.js';
import { createRateLimitMiddleware } from './common/security/rate-limit.middleware.js';
import { createRequestLogger } from './common/logging/request-logger.middleware.js';
import { ValidationPipe, VersioningType } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import {
  EnvironmentVariables,
  parseCorsOrigins,
} from './config/env.validation.js';
import { createSecurityMiddleware } from './common/security/security.middleware.js';
import { AdminSettingsService } from './admin/admin-settings.service.js';

/**
 * Application configuration shared between main.ts and the e2e test suite,
 * so tested routes behave exactly like the served application.
 */
export function configureApp(app: INestApplication): void {
  const config = app.get(ConfigService<EnvironmentVariables, true>);

  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });

  const isProduction = config.get('NODE_ENV', { infer: true }) === 'production';

  // Reverse proxy: only trust X-Forwarded-* when configured, so client IPs
  // used by rate limiting and the audit log cannot be spoofed.
  if (config.get('TRUST_PROXY', { infer: true })) {
    const httpAdapter = app.getHttpAdapter().getInstance();
    httpAdapter.set('trust proxy', config.get('TRUST_PROXY_HOPS', { infer: true }));
  }

  // Request bodies: JSON is capped (articles are the largest payloads);
  // multipart limits are enforced per route by FileInterceptor.
  (app as NestExpressApplication).useBodyParser('json', { limit: config.get('BODY_JSON_LIMIT', { infer: true }) });

  // Request ids + access log (method/path/status/duration only).
  app.use(createRequestLogger(isProduction && process.env.LOG_FORMAT !== 'text'));

  // Security headers for the JSON API. The web app's CSP is set by the
  // reverse proxy that serves it (see deploy/nginx.conf).
  app.use(
    helmet({
      contentSecurityPolicy: isProduction ? { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } } : false,
      crossOriginEmbedderPolicy: false,
      referrerPolicy: { policy: 'no-referrer' },
    }),
  );
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Robots-Header', 'noindex, nofollow');
    next();
  });

  // Cookie parsing (session + CSRF double-submit cookies).
  app.use(cookieParser());

  // Coarse per-IP rate limiting (OTP routes have stricter limits of their own).
  app.use(createRateLimitMiddleware(config));

  // Origin validation + CSRF double-submit for every state-changing
  // request, before routing.
  app.use(createSecurityMiddleware(config));

  // Maintenance mode (system setting) — public traffic is answered with a
  // clear 503 while staff, authentication, health and gateway callbacks
  // keep working so the site can be brought back.
  app.use(createMaintenanceMiddleware(app));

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

  // Reject unknown/non-validated request payloads globally.
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    }),
  );

  // Consistent, non-leaking error responses for every route.
  app.useGlobalFilters(new AllExceptionsFilter());

  app.enableShutdownHooks();
}

/** Paths that stay available while the site is in maintenance mode. */
const MAINTENANCE_EXEMPT = [
  '/api/v1/health',
  '/api/v1/auth/',
  '/api/v1/admin/',
  '/api/v1/settings/public',
  '/api/v1/payments/callback/',
];

export function createMaintenanceMiddleware(app: INestApplication) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const apiPath = req.path || req.baseUrl || req.url;
    if (!apiPath.startsWith('/api/v1/') || MAINTENANCE_EXEMPT.some((p) => apiPath.startsWith(p))) {
      next();
      return;
    }
    // Resolved lazily (after init) so the middleware can be installed in configureApp.
    void (async () => {
      try {
        const settings = app.get(AdminSettingsService, { strict: false });
        if (await settings.get<boolean>('platform.maintenanceMode')) {
          res.status(503).json({
            statusCode: 503,
            message: 'سایت در حال نگهداری است؛ به‌زودی برمی‌گردیم.',
            error: 'Service Unavailable',
          });
          return;
        }
      } catch {
        // Settings unavailable — fail open rather than taking the site down.
      }
      next();
    })();
  };
}
