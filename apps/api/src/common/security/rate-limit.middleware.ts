import type { NextFunction, Request, Response } from 'express';
import { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '../../config/env.validation.js';
import { RateLimiter } from './rate-limit.js';

export const RATE_LIMIT_HEADERS = ['X-RateLimit-Limit', 'X-RateLimit-Remaining', 'Retry-After'] as const;

/**
 * Per-IP rate limiting for every non-exempt route. Client IPs come from
 * `req.ip`, which honours the trust-proxy setting configured in app.setup.
 */
export function createRateLimitMiddleware(config: ConfigService<EnvironmentVariables, true>) {
  const enabled = config.get('RATE_LIMIT_ENABLED', { infer: true });
  const limiter = new RateLimiter({
    windowMs: config.get('RATE_LIMIT_WINDOW_MS', { infer: true }),
    max: config.get('RATE_LIMIT_MAX', { infer: true }),
    authMax: config.get('RATE_LIMIT_AUTH_MAX', { infer: true }),
    uploadMax: config.get('RATE_LIMIT_UPLOAD_MAX', { infer: true }),
    contactMax: config.get('RATE_LIMIT_CONTACT_MAX', { infer: true }),
  });

  return (req: Request, res: Response, next: NextFunction): void => {
    if (!enabled || RateLimiter.isExempt(req.path)) {
      next();
      return;
    }
    const decision = limiter.check(req.ip ?? req.socket.remoteAddress ?? 'unknown', req.path);
    res.setHeader('X-RateLimit-Limit', String(decision.limit));
    res.setHeader('X-RateLimit-Remaining', String(decision.remaining));
    if (!decision.allowed) {
      res.setHeader('Retry-After', String(decision.retryAfter));
      res.status(429).json({
        statusCode: 429,
        message: 'درخواست‌های بیش از حد؛ کمی بعد دوباره تلاش کن.',
        error: 'Too Many Requests',
      });
      return;
    }
    next();
  };
}
