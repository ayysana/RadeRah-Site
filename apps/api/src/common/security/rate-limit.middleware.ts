import type { ConfigService } from '@nestjs/config';
import type { NextFunction, Request, Response } from 'express';
import type { EnvironmentVariables } from '../../config/env.validation.js';

export type RateLimitBucket = 'auth' | 'upload' | 'general';

export interface RateLimitOptions {
  enabled: boolean;
  windowMs: number;
  generalMax: number;
  authMax: number;
  uploadMax: number;
  /** Injectable clock for tests. */
  now?: () => number;
  /** Upper bound on tracked keys before stale entries are pruned. */
  maxEntries?: number;
}

interface BucketState {
  count: number;
  resetAt: number;
}

export function resolveRateLimitOptions(
  config: ConfigService<EnvironmentVariables, true>,
): RateLimitOptions {
  return {
    enabled: config.get('RATE_LIMIT_ENABLED', { infer: true }),
    windowMs: config.get('RATE_LIMIT_WINDOW_SECONDS', { infer: true }) * 1000,
    generalMax: config.get('RATE_LIMIT_MAX', { infer: true }),
    authMax: config.get('RATE_LIMIT_AUTH_MAX', { infer: true }),
    uploadMax: config.get('RATE_LIMIT_UPLOAD_MAX', { infer: true }),
  };
}

/** Chooses which limit bucket a request belongs to. */
export function classifyRateLimitBucket(
  method: string,
  path: string,
): RateLimitBucket {
  if (path.includes('/auth/')) return 'auth';
  const upper = method.toUpperCase();
  if (
    upper !== 'GET' &&
    upper !== 'HEAD' &&
    (path.includes('/admin/files') || path.includes('/admin/articles/images'))
  ) {
    return 'upload';
  }
  return 'general';
}

/**
 * In-process fixed-window rate limiter keyed by bucket + client IP.
 *
 * - Health probes are exempt (load balancers poll them frequently).
 * - Auth endpoints get a stricter bucket, uploads their own bucket.
 * - Responses carry `X-RateLimit-*` headers; 429 responses add
 *   `Retry-After` and a Persian message.
 * - State is per process. For multi-instance deployments, configure the
 *   same limits at the edge (nginx `limit_req`) or use a shared store.
 */
export function createRateLimitMiddleware(options: RateLimitOptions) {
  const now = options.now ?? Date.now;
  const maxEntries = options.maxEntries ?? 50_000;
  const store = new Map<string, BucketState>();
  let lastPrune = now();

  const prune = (current: number): void => {
    for (const [key, bucket] of store) {
      if (bucket.resetAt <= current) store.delete(key);
    }
  };

  return (req: Request, res: Response, next: NextFunction): void => {
    if (!options.enabled) {
      next();
      return;
    }
    if (req.method.toUpperCase() === 'OPTIONS') {
      next();
      return;
    }

    const path = (req.originalUrl ?? req.url ?? '').split('?')[0];
    if (path.startsWith('/api/v1/health')) {
      next();
      return;
    }

    const current = now();
    if (store.size > 5000 && current - lastPrune > 30_000) {
      prune(current);
      lastPrune = current;
    }

    const bucketName = classifyRateLimitBucket(req.method, path);
    const limit =
      bucketName === 'auth'
        ? options.authMax
        : bucketName === 'upload'
          ? options.uploadMax
          : options.generalMax;
    const ip = req.ip ?? req.socket.remoteAddress ?? 'unknown';
    const key = `${bucketName}:${ip}`;

    let bucket = store.get(key);
    if (!bucket || bucket.resetAt <= current) {
      if (store.size >= maxEntries) {
        prune(current);
        if (store.size >= maxEntries) store.clear();
      }
      bucket = { count: 0, resetAt: current + options.windowMs };
      store.set(key, bucket);
    }

    bucket.count += 1;
    const remaining = Math.max(limit - bucket.count, 0);
    const resetSeconds = Math.max(
      Math.ceil((bucket.resetAt - current) / 1000),
      1,
    );
    res.setHeader('X-RateLimit-Limit', String(limit));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(resetSeconds));

    if (bucket.count > limit) {
      res.setHeader('Retry-After', String(resetSeconds));
      res.status(429).json({
        statusCode: 429,
        message: 'تعداد درخواست‌ها بیش از حد مجاز است. کمی بعد دوباره تلاش کن.',
        error: 'Too Many Requests',
        retryAfterSeconds: resetSeconds,
      });
      return;
    }

    next();
  };
}
