import type { Request, Response } from 'express';
import {
  classifyRateLimitBucket,
  createRateLimitMiddleware,
  type RateLimitOptions,
} from './rate-limit.middleware.js';

interface FakeResponse {
  headers: Record<string, string>;
  statusCode: number;
  body: unknown;
  setHeader: (name: string, value: string) => void;
  status: (code: number) => FakeResponse;
  json: (body: unknown) => FakeResponse;
}

function makeRes(): FakeResponse {
  const res: FakeResponse = {
    headers: {},
    statusCode: 200,
    body: undefined,
    setHeader(name, value) {
      res.headers[name.toLowerCase()] = value;
    },
    status(code) {
      res.statusCode = code;
      return res;
    },
    json(body) {
      res.body = body;
      return res;
    },
  };
  return res;
}

function makeReq(
  method: string,
  url: string,
  ip = '10.0.0.1',
): Request {
  return { method, originalUrl: url, url, ip, socket: {} } as unknown as Request;
}

function baseOptions(overrides: Partial<RateLimitOptions> = {}): RateLimitOptions {
  return {
    enabled: true,
    windowMs: 60_000,
    generalMax: 300,
    authMax: 20,
    uploadMax: 30,
    ...overrides,
  };
}

describe('classifyRateLimitBucket', () => {
  it('routes auth endpoints to the auth bucket', () => {
    expect(classifyRateLimitBucket('POST', '/api/v1/auth/otp/request')).toBe('auth');
    expect(classifyRateLimitBucket('GET', '/api/v1/auth/me')).toBe('auth');
  });

  it('routes admin uploads to the upload bucket', () => {
    expect(classifyRateLimitBucket('POST', '/api/v1/admin/files')).toBe('upload');
    expect(classifyRateLimitBucket('POST', '/api/v1/admin/articles/images')).toBe('upload');
    expect(classifyRateLimitBucket('GET', '/api/v1/admin/files')).toBe('general');
  });

  it('routes everything else to the general bucket', () => {
    expect(classifyRateLimitBucket('GET', '/api/v1/courses')).toBe('general');
  });
});

describe('createRateLimitMiddleware', () => {
  it('passes through when disabled', () => {
    const mw = createRateLimitMiddleware(baseOptions({ enabled: false }));
    const next = vi.fn();
    const res = makeRes();
    mw(makeReq('GET', '/api/v1/courses'), res as unknown as Response, next);
    expect(next).toHaveBeenCalledOnce();
    expect(res.headers['x-ratelimit-limit']).toBeUndefined();
  });

  it('exempts health probes and OPTIONS preflights', () => {
    const mw = createRateLimitMiddleware(baseOptions());
    const next = vi.fn();
    mw(makeReq('GET', '/api/v1/health/ready'), makeRes() as unknown as Response, next);
    mw(makeReq('OPTIONS', '/api/v1/courses'), makeRes() as unknown as Response, next);
    expect(next).toHaveBeenCalledTimes(2);
  });

  it('sets rate-limit headers and allows requests under the limit', () => {
    const mw = createRateLimitMiddleware(baseOptions({ generalMax: 2 }));
    const next = vi.fn();
    const res = makeRes();
    mw(makeReq('GET', '/api/v1/courses'), res as unknown as Response, next);
    expect(next).toHaveBeenCalledOnce();
    expect(res.headers['x-ratelimit-limit']).toBe('2');
    expect(res.headers['x-ratelimit-remaining']).toBe('1');
    expect(Number(res.headers['x-ratelimit-reset'])).toBeGreaterThanOrEqual(1);
  });

  it('returns 429 with Retry-After once the limit is exceeded', () => {
    const mw = createRateLimitMiddleware(baseOptions({ authMax: 1 }));
    const next = vi.fn();
    const req = makeReq('POST', '/api/v1/auth/otp/request');
    mw(req, makeRes() as unknown as Response, next);
    const res = makeRes();
    mw(req, res as unknown as Response, next);
    expect(next).toHaveBeenCalledOnce();
    expect(res.statusCode).toBe(429);
    expect(res.headers['retry-after']).toBeTruthy();
    expect((res.body as { statusCode: number }).statusCode).toBe(429);
  });

  it('keeps separate counters per bucket and per IP', () => {
    const mw = createRateLimitMiddleware(baseOptions({ authMax: 1, generalMax: 1 }));
    const next = vi.fn();
    mw(makeReq('POST', '/api/v1/auth/otp/request', '1.1.1.1'), makeRes() as unknown as Response, next);
    mw(makeReq('GET', '/api/v1/courses', '1.1.1.1'), makeRes() as unknown as Response, next);
    mw(makeReq('POST', '/api/v1/auth/otp/request', '2.2.2.2'), makeRes() as unknown as Response, next);
    expect(next).toHaveBeenCalledTimes(3);
  });

  it('resets the counter after the window elapses', () => {
    let clock = 1_000_000;
    const mw = createRateLimitMiddleware(
      baseOptions({ generalMax: 1, now: () => clock }),
    );
    const next = vi.fn();
    mw(makeReq('GET', '/api/v1/courses'), makeRes() as unknown as Response, next);
    mw(makeReq('GET', '/api/v1/courses'), makeRes() as unknown as Response, next);
    expect(next).toHaveBeenCalledOnce();
    clock += 61_000;
    mw(makeReq('GET', '/api/v1/courses'), makeRes() as unknown as Response, next);
    expect(next).toHaveBeenCalledTimes(2);
  });
});
