import type { NextFunction, Request, Response } from 'express';
import { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '../../config/env.validation.js';
import { parseCorsOrigins } from '../../config/env.validation.js';
import { SESSION_COOKIE } from './session.guard.js';

export const CSRF_COOKIE = 'raderah_csrf';
export const CSRF_HEADER = 'x-csrf-token';

/**
 * Cross-site request protection for all state-changing requests,
 * applied before routing:
 *
 * 1. Origin validation — every non-GET request whose route lives under
 *    /api (and always under the /api/auth area, where login-CSRF is
 *    possible even without cookies) must carry an Origin header that is
 *    an explicitly allowed origin. Browser-based cross-site attacks
 *    cannot forge the Origin header.
 *
 * 2. CSRF double-submit token — any request that carries the session
 *    cookie must also carry the X-CSRF-Token header matching the
 *    non-HttpOnly raderah_csrf cookie issued alongside the session.
 */
export function createSecurityMiddleware(
  config: ConfigService<EnvironmentVariables, true>,
) {
  const origins = parseCorsOrigins(config.get('CORS_ORIGIN', { infer: true }));
  const wildcard = origins.includes('*') && origins.length === 1;
  const allowed = new Set(origins.filter((o) => o !== '*'));

  const isOriginAllowed = (origin: string): boolean =>
    wildcard || allowed.has(origin);

  return (req: Request, res: Response, next: NextFunction): void => {
    const method = req.method.toUpperCase();
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
      next();
      return;
    }

    const path = req.baseUrl ?? req.url; // baseUrl set by Nest under /api
    const apiPath = req.path || path;

    // --- 1) Origin validation ------------------------------------------
    const origin = req.headers.origin;
    const isAuthRoute = apiPath.includes('/auth');
    const hasCookies =
      typeof req.headers.cookie === 'string' &&
      req.headers.cookie.length > 0;

    if (isAuthRoute || hasCookies) {
      if (!origin || !isOriginAllowed(origin)) {
        res.status(403).json({
          statusCode: 403,
          message: 'Forbidden: missing or disallowed Origin',
          error: 'Forbidden',
        });
        return;
      }
    }

    // --- 2) CSRF double-submit for session-carrying requests ------------
    const cookies = (req as Request & { cookies?: Record<string, string> })
      .cookies;
    const hasSessionCookie = Boolean(cookies?.[SESSION_COOKIE]);
    if (hasSessionCookie) {
      const cookieToken = cookies?.[CSRF_COOKIE];
      const headerToken = req.headers[CSRF_HEADER];
      if (
        typeof headerToken !== 'string' ||
        !cookieToken ||
        headerToken !== cookieToken
      ) {
        res.status(403).json({
          statusCode: 403,
          message: 'Forbidden: missing or invalid CSRF token',
          error: 'Forbidden',
        });
        return;
      }
    }

    next();
  };
}
