import type { INestApplication } from '@nestjs/common';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Test } from '@nestjs/testing';
import request from 'supertest';

/**
 * AppModule validates its environment when the module decorator executes —
 * i.e. at import time, BEFORE any test code runs (setup-env pins
 * PAYMENT_GATEWAY=mock). vi.hoisted runs before those imports, which is the
 * only reliable place to point the app at the fake provider.
 */
const FAKE_PROVIDER_PORT = 47_651;
vi.hoisted(() => {
  process.env.PAYMENT_ENABLED = 'true';
  process.env.PAYMENT_GATEWAY = 'zarinpal';
  process.env.ZARINPAL_MERCHANT_ID = '22222222-2222-2222-2222-222222222222';
  process.env.PAYMENT_ZARINPAL_BASE_URL = `http://127.0.0.1:${47_651}`;
});

import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { OTP_SENDER } from '../../src/auth/otp-sender.js';
import { PrismaService } from '../../src/prisma/prisma.service.js';
import {
  createStaffAndLogin,
  loginStudent,
  ORIGIN,
  OtpCaptor,
  type AuthSession,
} from '../helpers.js';

/**
 * Phase 16 — the whole payment pipeline through the REAL Zarinpal gateway
 * (env-validated, configured) pointed at a local fake provider API: order →
 * pay → browser callback → server verify → access granted. This is exactly
 * what a live sandbox test does, minus the external credentials.
 *
 * Setup-env pins PAYMENT_GATEWAY=mock for the suite; this file re-points the
 * environment at the fake provider before the app boots (per-file isolation
 * keeps other suites untouched).
 */
const paidAuthorities = new Set<string>();
let issuedCounter = 0;

function auth(session: AuthSession) {
  return {
    Origin: ORIGIN,
    Cookie: session.cookie,
    'X-CSRF-Token': session.csrf,
  };
}

describe('Zarinpal full-flow (real gateway × fake provider, e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let captor: OtpCaptor;
  let student: AuthSession;
  let admin: AuthSession;
  let provider: Server;
  let providerBase: string;

  beforeAll(async () => {
    provider = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (c) => chunks.push(c as Buffer));
      req.on('end', () => {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
        if (req.url === '/pg/v4/payment/request.json') {
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ data: { code: 100, authority: `ZP-${++issuedCounter}` } }));
          return;
        }
        if (req.url === '/pg/v4/payment/verify.json') {
          const known =
            body.amount === 2_890_000 * 10 &&
            !paidAuthorities.has(body.authority);
          if (known) paidAuthorities.add(body.authority);
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end(
            JSON.stringify(
              known
                ? { data: { code: 100, ref_id: 987654321 } }
                : { data: { code: 503, message: 'payment not found' } },
            ),
          );
          return;
        }
        res.writeHead(404);
        res.end();
      });
    });
    await new Promise<void>((resolve) =>
      provider.listen(FAKE_PROVIDER_PORT, '127.0.0.1', resolve),
    );
    providerBase = `http://127.0.0.1:${FAKE_PROVIDER_PORT}`;

    captor = new OtpCaptor();
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(OTP_SENDER)
      .useValue(captor)
      .compile();
    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    // One login per file: the OTP resend cooldown rejects a second request
    // for the same phone within a minute.
    student = await loginStudent(app, captor, '989120030001', 'داوطلب درگاه');
    admin = await createStaffAndLogin(app, prisma, 'ADMIN', 'integrator');
  });

  afterAll(async () => {
    await prisma.enrollment.deleteMany({});
    await prisma.invoice.deleteMany({});
    await prisma.payment.deleteMany({});
    await prisma.orderItem.deleteMany({});
    await prisma.order.deleteMany({});
    await prisma.course.deleteMany({});
    await prisma.session.deleteMany({});
    await prisma.otpRequest.deleteMany({});
    await prisma.auditLog.deleteMany({});
    await prisma.user.deleteMany({});
    await app.close();
    await new Promise<void>((resolve) => provider.close(() => resolve()));
  });



  it('completes a purchase through the real gateway class and grants access', async () => {
    const course = await prisma.course.create({
      data: {
        slug: 'zp-flow-course',
        title: 'دورهٔ درگاه واقعی',
        description: 'تست',
        field: 'EXP',
        price: 2_890_000,
        status: 'PUBLISHED',
      },
    });

    // The public status endpoint reports the live gateway.
    const status = await request(app.getHttpServer())
      .get('/api/v1/payments/status')
      .expect(200);
    expect(status.body).toMatchObject({ enabled: true, gateway: 'zarinpal' });

    const order = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set(auth(student))
      .send({ courseIds: [course.id] })
      .expect(201);

    const pay = await request(app.getHttpServer())
      .post(`/api/v1/orders/${order.body.id}/pay`)
      .set(auth(student))
      .expect(200);
    // Redirect goes to the fake provider's StartPay with the issued authority.
    expect(pay.body.authority).toMatch(/^ZP-\d+$/);
    expect(pay.body.redirectUrl).toBe(`${providerBase}/pg/StartPay/${pay.body.authority}`);

    // The browser returns from the provider with the callback query params.
    const callback = await request(app.getHttpServer())
      .get(`/api/v1/payments/callback/zarinpal?Authority=${pay.body.authority}&Status=OK`)
      .set('Origin', ORIGIN)
      .expect(302);
    const location: string = callback.headers.location;
    expect(location).toContain('status=success');
    expect(location).toContain('ref=987654321');
    expect(location).toContain(encodeURIComponent('RD-'));

    // Access was granted for the paid course.
    const enrollment = await prisma.enrollment.findFirst({
      where: { userId: student.userId, courseId: course.id },
    });
    expect(enrollment?.status).toBe('ACTIVE');
  });

  it('fails the callback when the provider refuses verification', async () => {
    const course = await prisma.course.create({
      data: {
        slug: 'zp-flow-refused',
        title: 'دورهٔ ردشده',
        description: 'تست',
        field: 'MATH',
        price: 2_890_000,
        status: 'PUBLISHED',
      },
    });
    const order = await request(app.getHttpServer())
      .post('/api/v1/orders')
      .set(auth(student))
      .send({ courseIds: [course.id] })
      .expect(201);
    const pay = await request(app.getHttpServer())
      .post(`/api/v1/orders/${order.body.id}/pay`)
      .set(auth(student))
      .expect(200);
    // Consume the authority as if an earlier verify already used it (e.g. a
    // gateway retry) — the provider now answers 503, a genuine refusal.
    paidAuthorities.add(pay.body.authority);
    await request(app.getHttpServer())
      .get(`/api/v1/payments/callback/zarinpal?Authority=${pay.body.authority}&Status=OK`)
      .set('Origin', ORIGIN)
      .expect(302)
      .expect((res) => {
        expect((res.headers.location as string)).toContain('reason=verify_failed');
      });
    const enrollment = await prisma.enrollment.findFirst({
      where: { userId: student.userId, courseId: course.id },
    });
    expect(enrollment?.status ?? 'none').not.toBe('ACTIVE');
  });

  it('exposes the integration snapshot for the admin panel', async () => {
    const snapshot = await request(app.getHttpServer())
      .get('/api/v1/admin/integrations')
      .set(auth(admin))
      .expect(200);
    const keys = snapshot.body.integrations.map((i: { key: string }) => i.key);
    expect(keys).toEqual(
      expect.arrayContaining(['database', 'payments', 'sms', 'email', 'storage', 'spotplayer']),
    );
    const payments = snapshot.body.integrations.find(
      (i: { key: string }) => i.key === 'payments',
    );
    expect(payments.mode).toBe('zarinpal');
    expect(payments.configured).toBe(true);
    const database = snapshot.body.integrations.find(
      (i: { key: string }) => i.key === 'database',
    );
    expect(database.reachable).toBe(true);

    // Students cannot read the integration snapshot.
    await request(app.getHttpServer())
      .get('/api/v1/admin/integrations')
      .set(auth(student))
      .expect(403);
  });
});
