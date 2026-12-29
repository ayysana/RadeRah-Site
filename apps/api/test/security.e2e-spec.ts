import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { OTP_SENDER } from '../src/auth/otp-sender.js';
import { createStaffAndLogin, ORIGIN, OtpCaptor, type AuthSession } from './helpers.js';
import { redact } from '../src/common/logging/redact.js';
import { AuditService } from '../src/common/audit/audit.service.js';
import { RateLimiter } from '../src/common/security/rate-limit.js';
import { validateEnvironment } from '../src/config/env.validation.js';
import { resolveDatabaseSsl } from '../src/prisma/prisma.service.js';
import type { ConfigService } from '@nestjs/config';

function auth(session: AuthSession) {
  return { Origin: ORIGIN, Cookie: session.cookie, 'X-CSRF-Token': session.csrf };
}

describe('Production hardening (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let captor: OtpCaptor;
  let editor: AuthSession;

  beforeAll(async () => {
    captor = new OtpCaptor();
    const fixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(OTP_SENDER)
      .useValue(captor)
      .compile();
    app = fixture.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await prisma.supportRequest.deleteMany({});
    await prisma.notificationLog.deleteMany({});
    await prisma.article.deleteMany({});
    await prisma.auditLog.deleteMany({});
    await prisma.session.deleteMany({});
    await prisma.user.deleteMany({});
    await app.close();
  });

  beforeEach(async () => {
    await prisma.notificationLog.deleteMany({});
    await prisma.article.deleteMany({});
    await prisma.auditLog.deleteMany({});
    await prisma.session.deleteMany({});
    await prisma.user.deleteMany({});
    captor.delivered.length = 0;
    editor = await createStaffAndLogin(app, prisma, 'EDITOR', 'sec-editor');
  });

  it('sets security headers and echoes a request id', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-robots-header']).toContain('noindex');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
    expect(res.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    const echoed = await request(app.getHttpServer()).get('/api/v1/health').set('X-Request-Id', 'abc-12345678').expect(200);
    expect(echoed.headers['x-request-id']).toBe('abc-12345678');
    // Invalid ids are replaced, never echoed.
    const replaced = await request(app.getHttpServer()).get('/api/v1/health').set('X-Request-Id', '"><script>').expect(200);
    expect(replaced.headers['x-request-id']).not.toContain('script');
  });

  it('rejects unknown fields and malformed bodies with safe validation messages', async () => {
    const unknown = await request(app.getHttpServer())
      .patch('/api/v1/auth/me')
      .set(auth(editor))
      .send({ firstName: 'x', adminFlag: true })
      .expect(400);
    expect(unknown.body.message).toContain('adminFlag');
    expect(unknown.body).not.toHaveProperty('stack');

    const malformed = await request(app.getHttpServer())
      .patch('/api/v1/auth/me')
      .set(auth(editor))
      .set('Content-Type', 'application/json')
      .send('{not json')
      .expect(400);
    expect(malformed.body.statusCode).toBe(400);
    expect(malformed.body.message).not.toMatch(/node_modules|\.ts:\d+|SyntaxError/);
  });

  it('accepts large article bodies up to the JSON limit and refuses larger ones', async () => {
    // 120k characters (below the DTO's 200k limit) but ≈ 240 KB on the wire —
    // larger than Express's 100 KB default, which the API raises deliberately.
    const big = '<p>' + 'م'.repeat(120_000) + '</p>';
    const ok = await request(app.getHttpServer())
      .post('/api/v1/admin/articles')
      .set(auth(editor))
      .send({ title: 'مقالهٔ بلند', content: big, status: 'DRAFT' })
      .expect(201);
    expect(ok.body.id).toBeTruthy();

    const tooBig = '<p>' + 'م'.repeat(600_000) + '</p>'; // ≈ 1.2 MB > BODY_JSON_LIMIT
    const refused = await request(app.getHttpServer())
      .post('/api/v1/admin/articles')
      .set(auth(editor))
      .send({ title: 'بیش از حد', content: tooBig })
      .expect(413);
    expect(refused.body.statusCode).toBe(413);
    expect(JSON.stringify(refused.body)).not.toContain('متن');
  });

  it('never leaks internal details for unexpected errors', async () => {
    // Force a non-Http failure inside a route: a malformed cursor-style id
    // reaches Prisma inside a handler and bubbles up as an unknown error.
    const res = await request(app.getHttpServer())
      .get('/api/v1/admin/audit-logs')
      .query({ from: 'not-a-date' })
      .set(auth(editor))
      .expect(403);
    expect(res.body).toEqual({ statusCode: 403, message: 'Insufficient role', error: 'Forbidden' });

    // Unknown error path: the Prisma service throws a raw Error.
    const prismaSpy = vi.spyOn(prisma.category, 'findMany').mockRejectedValueOnce(new Error('ECONNRESET secret-host db-internal'));
    const broken = await request(app.getHttpServer()).get('/api/v1/categories').expect(500);
    expect(broken.body.statusCode).toBe(500);
    expect(broken.body.message).toContain('خطای داخلی سرور');
    expect(JSON.stringify(broken.body)).not.toContain('ECONNRESET');
    expect(JSON.stringify(broken.body)).not.toContain('db-internal');
    expect(broken.body.requestId).toMatch(/^[0-9a-f-]{36}$/);
    prismaSpy.mockRestore();
    await request(app.getHttpServer()).get('/api/v1/categories').expect(200);
  });

  it('redacts sensitive keys from audit metadata', async () => {
    const audit = app.get(AuditService);
    await audit.record('test.redaction', { metadata: { password: 'p@ss', nested: { otpCode: '123456', token: 'abc' }, note: 'ok', authorization: 'Bearer xyz' } });
    const row = await prisma.auditLog.findFirstOrThrow({ where: { action: 'test.redaction' } });
    const metadata = row.metadata as Record<string, unknown>;
    expect(metadata.password).toBe('[redacted]');
    expect((metadata.nested as Record<string, unknown>).otpCode).toBe('[redacted]');
    expect((metadata.nested as Record<string, unknown>).token).toBe('[redacted]');
    expect(metadata.authorization).toBe('[redacted]');
    expect(metadata.note).toBe('ok');
  });
});

describe('Redaction and rate limiter (unit)', () => {
  it('redacts nested sensitive keys, bearer tokens and long hex secrets', () => {
    const out = redact({
      user: 'ali',
      apiKey: 'k',
      list: [{ recoveryCodes: ['A'] }, 'Bearer abc.def'],
      hash: 'a'.repeat(64),
      'client-secret': 'x',
      message: 'code 482913 sent', // free text is left intact
    }) as Record<string, unknown>;
    expect(out.apiKey).toBe('[redacted]');
    expect(out['client-secret']).toBe('[redacted]');
    expect(out.hash).toBe('[redacted]');
    expect(out.list).toEqual([{ recoveryCodes: '[redacted]' }, 'Bearer [redacted]']);
    expect(out.message).toBe('code 482913 sent');
    expect(out.user).toBe('ali');
  });

  it('enforces windows, resets them and keeps route classes separate', () => {
    let now = 1_000_000;
    const limiter = new RateLimiter({ windowMs: 60_000, max: 2, authMax: 1, uploadMax: 1, contactMax: 1 }, () => now);
    expect(limiter.check('1.1.1.1', '/api/v1/courses').allowed).toBe(true);
    expect(limiter.check('1.1.1.1', '/api/v1/courses').allowed).toBe(true);
    expect(limiter.check('1.1.1.1', '/api/v1/courses').allowed).toBe(false);
    expect(limiter.check('1.1.1.1', '/api/v1/courses').retryAfter).toBe(60);
    // Another IP is independent; auth has its own bucket.
    expect(limiter.check('2.2.2.2', '/api/v1/courses').allowed).toBe(true);
    expect(limiter.check('1.1.1.1', '/api/v1/auth/otp/request').allowed).toBe(true);
    expect(limiter.check('1.1.1.1', '/api/v1/auth/otp/request').allowed).toBe(false);
    // After the window the budget is restored.
    now += 60_001;
    expect(limiter.check('1.1.1.1', '/api/v1/courses').allowed).toBe(true);
    expect(RateLimiter.isExempt('/api/v1/health/ready')).toBe(true);
    expect(RateLimiter.isExempt('/api/v1/payments/callback/zarinpal')).toBe(true);
    expect(RateLimiter.isExempt('/api/v1/courses')).toBe(false);
  });
});

describe('Environment guards for production (unit)', () => {
  const base = {
    NODE_ENV: 'production',
    PORT: '4000',
    DATABASE_URL: 'postgresql://u:p@db:5432/raderah',
    APP_SECRET: 'x'.repeat(48),
    OTP_DELIVERY: 'none',
    CORS_ORIGIN: 'https://raderah.ir',
    STORAGE_DRIVER: 's3',
    S3_BUCKET: 'b',
    S3_ACCESS_KEY_ID: 'a',
    S3_SECRET_ACCESS_KEY: 's',
  };

  it('rejects local storage, unencrypted database links and unverified TLS without a CA', () => {
    expect(() => validateEnvironment({ ...base, STORAGE_DRIVER: 'local' })).toThrow(/STORAGE_DRIVER="local"/);
    expect(() => validateEnvironment({ ...base, DATABASE_SSL: 'disable' })).toThrow(/DATABASE_ALLOW_INSECURE/);
    expect(() => validateEnvironment({ ...base, DATABASE_SSL: 'verify-full' })).toThrow(/DATABASE_SSL_CA_FILE/);
    expect(() => validateEnvironment({ ...base, DATABASE_SSL: 'disable', DATABASE_ALLOW_INSECURE: 'true' })).not.toThrow();
    expect(() => validateEnvironment({ ...base, DATABASE_SSL: 'require' })).not.toThrow();
  });

  it('maps TLS modes onto the driver adapter', () => {
    const get = (values: Record<string, unknown>) => ({ get: (key: string) => values[key] }) as unknown as ConfigService<never, true>;
    expect(resolveDatabaseSsl(get({ DATABASE_SSL: 'disable' }))).toBe(false);
    expect(resolveDatabaseSsl(get({ DATABASE_SSL: 'require' }))).toEqual({ rejectUnauthorized: false });
    expect(() => resolveDatabaseSsl(get({ DATABASE_SSL: 'verify-full' }))).toThrow(/CA_FILE/);
  });
});
