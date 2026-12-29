/**
 * Fixed-window per-IP rate limiter (in-memory, single API instance).
 *
 * Coarse abuse protection on top of the stricter OTP limits: every route
 * class has its own budget per IP and window. A second, independent layer
 * (nginx `limit_req`) is configured in the deployment guide, so even a
 * restart of the API process cannot open an unlimited window.
 */
export interface RateLimitRule {
  windowMs: number;
  max: number;
}

export interface RateLimitConfig {
  windowMs: number;
  max: number;
  authMax: number;
  uploadMax: number;
  contactMax: number;
}

export interface RateLimitDecision {
  allowed: boolean;
  /** Seconds until the current window resets (0 when allowed). */
  retryAfter: number;
  limit: number;
  remaining: number;
}

interface Bucket {
  count: number;
  resetAt: number;
}

export class RateLimiter {
  private readonly buckets = new Map<string, Bucket>();
  private lastSweep = 0;

  constructor(
    private readonly config: RateLimitConfig,
    private readonly now: () => number = () => Date.now(),
  ) {}

  /** Route class → rule. Auth and upload routes get tighter budgets. */
  ruleFor(path: string): RateLimitRule {
    if (path.startsWith('/api/v1/auth/')) return { windowMs: this.config.windowMs, max: this.config.authMax };
    if (path.startsWith('/api/v1/admin/files') || path.startsWith('/api/v1/admin/articles/images')) {
      return { windowMs: this.config.windowMs, max: this.config.uploadMax };
    }
    if (path === '/api/v1/contact') return { windowMs: this.config.windowMs, max: this.config.contactMax };
    return { windowMs: this.config.windowMs, max: this.config.max };
  }

  /** Paths that are never limited (health probes, gateway callbacks). */
  static isExempt(path: string): boolean {
    return (
      path.startsWith('/api/v1/health') ||
      path.startsWith('/api/v1/payments/callback/') ||
      path === '/api/v1/settings/public'
    );
  }

  check(ip: string, path: string): RateLimitDecision {
    const rule = this.ruleFor(path);
    const now = this.now();
    this.sweep(now, rule.windowMs);
    const klass = path.startsWith('/api/v1/auth/')
      ? 'auth'
      : path === '/api/v1/contact'
        ? 'contact'
        : path.includes('/files') || path.includes('/images')
          ? 'upload'
          : 'default';
    const key = `${ip}|${klass}`;
    const bucket = this.buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      this.buckets.set(key, { count: 1, resetAt: now + rule.windowMs });
      return { allowed: true, retryAfter: 0, limit: rule.max, remaining: rule.max - 1 };
    }
    if (bucket.count >= rule.max) {
      return { allowed: false, retryAfter: Math.ceil((bucket.resetAt - now) / 1000), limit: rule.max, remaining: 0 };
    }
    bucket.count += 1;
    return { allowed: true, retryAfter: 0, limit: rule.max, remaining: rule.max - bucket.count };
  }

  /** Drops expired buckets; runs at most once per window to stay O(1) amortised. */
  private sweep(now: number, windowMs: number): void {
    if (now - this.lastSweep < windowMs) return;
    this.lastSweep = now;
    for (const [key, bucket] of this.buckets) {
      if (bucket.resetAt <= now) this.buckets.delete(key);
    }
  }

  get size(): number {
    return this.buckets.size;
  }
}

