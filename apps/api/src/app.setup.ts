import type { INestApplication } from '@nestjs/common';
import { ValidationPipe, VersioningType } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import {
  EnvironmentVariables,
  parseCorsOrigins,
} from './config/env.validation.js';
import { createSecurityMiddleware } from './common/security/security.middleware.js';

/**
 * Application configuration shared between main.ts and the e2e test suite,
 * so tested routes behave exactly like the served application.
 */
export function configureApp(app: INestApplication): void {
  const config = app.get(ConfigService<EnvironmentVariables, true>);

  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });

  // Security headers (CSP is not set yet — the API serves JSON only).
  app.use(helmet());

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

  // Reject unknown/non-validated request payloads globally.
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    }),
  );

  app.enableShutdownHooks();
}
