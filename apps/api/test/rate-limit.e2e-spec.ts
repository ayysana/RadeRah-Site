import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

// Must run before AppModule (and therefore ConfigModule.forRoot) is imported,
// because the configuration is read when the module graph is built.
vi.hoisted(() => {
  Object.assign(process.env, {
    TRUST_PROXY: 'true',
    TRUST_PROXY_HOPS: '1',
    RATE_LIMIT_ENABLED: 'true',
    RATE_LIMIT_MAX: '10',
    RATE_LIMIT_AUTH_MAX: '5',
    RATE_LIMIT_UPLOAD_MAX: '2',
    RATE_LIMIT_CONTACT_MAX: '3',
    RATE_LIMIT_WINDOW_MS: '60000',
  });
});

import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { OTP_SENDER } from '../src/auth/otp-sender.js';
import { createStaffAndLogin, ORIGIN, OtpCaptor, type AuthSession } from './helpers.js';

function auth(session: AuthSession) {
  return { Origin: ORIGIN, Cookie: session.cookie, 'X-CSRF-Token': session.csrf };
}

describe('Rate limiting (e2e, dedicated app with tiny limits via hoisted env)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    const fixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(OTP_SENDER)
      .useValue(new OtpCaptor())
      .compile();
    app = fixture.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await prisma.auditLog.deleteMany({});
    await prisma.supportRequest.deleteMany({});
    await prisma.notificationLog.deleteMany({});
    await prisma.session.deleteMany({});
    await prisma.user.deleteMany({});
    await app.close();
  });

  it('throttles general routes per IP and advertises Retry-After', async () => {
    for (let i = 0; i < 10; i += 1) {
      await request(app.getHttpServer()).get('/api/v1/categories').set('X-Forwarded-For', '10.0.0.1').expect(200);
    }
    const limited = await request(app.getHttpServer()).get('/api/v1/categories').set('X-Forwarded-For', '10.0.0.1').expect(429);
    expect(limited.body.message).toContain('بیش از حد');
    expect(limited.headers['retry-after']).toMatch(/^\d+$/);
    expect(limited.headers['x-ratelimit-limit']).toBe('10');
    expect(limited.headers['x-ratelimit-remaining']).toBe('0');

    // Health probes and gateway callbacks are never throttled.
    for (let i = 0; i < 8; i += 1) {
      await request(app.getHttpServer()).get('/api/v1/health').set('X-Forwarded-For', '10.0.0.2').expect(200);
      await request(app.getHttpServer()).get('/api/v1/payments/callback/mock?Authority=x').set('X-Forwarded-For', '10.0.0.2').expect(302);
    }
  });

  it('applies a stricter budget to authentication routes', async () => {
    for (let i = 0; i < 5; i += 1) {
      await request(app.getHttpServer())
        .post('/api/v1/auth/otp/request')
        .set('Origin', ORIGIN)
        .set('X-Forwarded-For', '10.0.0.9')
        .send({ phone: `9891200000${10 + i}` })
        .expect((res) => expect([200, 429]).toContain(res.status));
    }
    // The limiter keys on the client IP, not the phone: a 6th request is refused
    // even for a brand-new number.
    const limited = await request(app.getHttpServer())
      .post('/api/v1/auth/otp/request')
      .set('Origin', ORIGIN)
      .set('X-Forwarded-For', '10.0.0.9')
      .send({ phone: '989120000099' })
      .expect(429);
    expect(limited.headers['x-ratelimit-limit']).toBe('5');
  });

  it('gives the public contact form its own small budget', async () => {
    const payload = { name: 'رضا قاسمی', email: 'reza@example.com', subject: 'سوال', body: 'یک پیام نسبتاً بلند برای آزمون' };
    for (let i = 0; i < 3; i += 1) {
      await request(app.getHttpServer()).post('/api/v1/contact').set('Origin', ORIGIN).set('X-Forwarded-For', '10.0.0.30').send(payload).expect(200);
    }
    const limited = await request(app.getHttpServer()).post('/api/v1/contact').set('Origin', ORIGIN).set('X-Forwarded-For', '10.0.0.30').send(payload).expect(429);
    expect(limited.headers['x-ratelimit-limit']).toBe('3');
    expect(limited.headers['retry-after']).toMatch(/^\d+$/);
    // A different visitor is unaffected.
    await request(app.getHttpServer()).post('/api/v1/contact').set('Origin', ORIGIN).set('X-Forwarded-For', '10.0.0.31').send(payload).expect(200);
    await prisma.supportRequest.deleteMany({});
  });

  it('limits uploads separately and leaves other IPs untouched', async () => {
    const editor = await createStaffAndLogin(app, prisma, 'EDITOR', 'rl-editor');
    const bytes = Buffer.from('%PDF-1.4\n%%EOF');
    const send = (ip: string) =>
      request(app.getHttpServer())
        .post('/api/v1/admin/files')
        .set(auth(editor))
        .set('X-Forwarded-For', ip)
        .field('title', 'فایل')
        .attach('file', bytes, { filename: 'a.pdf', contentType: 'application/pdf' });
    // Two attempts for one IP are evaluated (whatever their outcome); the third is throttled.
    await send('10.0.0.20');
    await send('10.0.0.20');
    const limited = await send('10.0.0.20').expect(429);
    expect(limited.headers['x-ratelimit-limit']).toBe('2');
    await send('10.0.0.21');
  });
});
