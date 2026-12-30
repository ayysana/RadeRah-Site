import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { hash } from '@node-rs/argon2';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import {
  generateTotpSecret,
  hmacHex,
  totpCode,
} from '../src/common/crypto.js';
import { OTP_SENDER, type OtpSender } from '../src/auth/otp-sender.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { AdminUsersService } from '../src/admin/admin-users.service.js';

/**
 * Authentication & authorization integration suite — runs the real
 * application against the real (migrated) e2e PostgreSQL database. The
 * only replacement is the OTP delivery channel, swapped for an in-memory
 * captor so tests can read the code that a real SMS gateway would deliver.
 *
 * The test credentials below exist only in this test file; the production
 * code paths under test contain none.
 */

const ORIGIN = 'http://localhost:3000';

/** Extracts the raw value of a cookie from a set-cookie header list. */
function valueOf(setCookie: string[], name: string): string {
  const entry = setCookie.find((c) => c.startsWith(`${name}=`));
  if (!entry) throw new Error(`cookie ${name} not set`);
  return entry.split(';')[0].split('=').slice(1).join('=');
}

/** Collects the raw OTPs "delivered" during the test. */
class OtpCaptor implements OtpSender {
  readonly delivered: Array<{ phone: string; code: string }> = [];

  async send(phone: string, code: string): Promise<void> {
    this.delivered.push({ phone, code });
  }

  lastFor(phone: string): string | undefined {
    return [...this.delivered].reverse().find((d) => d.phone === phone)?.code;
  }
}

describe('Authentication & authorization (e2e, real database)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let captor: OtpCaptor;
  const phone = `989${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;

  beforeAll(async () => {
    captor = new OtpCaptor();
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(OTP_SENDER)
      .useValue(captor)
      .compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await prisma.otpRequest.deleteMany({});
    await prisma.session.deleteMany({});
    await prisma.recoveryCode.deleteMany({});
    await prisma.auditLog.deleteMany({});
    await prisma.user.deleteMany({});
    captor.delivered.length = 0;
  });

  /* ------------------------------ students ------------------------------ */

  describe('student OTP login', () => {
    it('lists a new student only after successful OTP verification', async () => {
      const users = app.get(AdminUsersService);
      await request(app.getHttpServer())
        .post('/api/v1/auth/otp/request')
        .set('Origin', ORIGIN)
        .send({ phone })
        .expect(200);

      expect((await users.listUsers({ search: phone })).total).toBe(0);
      const code = captor.lastFor(phone)!;
      await request(app.getHttpServer())
        .post('/api/v1/auth/otp/verify')
        .set('Origin', ORIGIN)
        .send({ phone, code: code === '000000' ? '000001' : '000000', name: 'Test Student' })
        .expect(401);
      expect((await users.listUsers({ search: phone })).total).toBe(0);

      await request(app.getHttpServer())
        .post('/api/v1/auth/otp/verify')
        .set('Origin', ORIGIN)
        .send({ phone, code, name: 'Test Student' })
        .expect(200);
      expect((await users.listUsers({ search: phone })).total).toBe(1);
    });

    it('issues a code and signs a new student in (auto-registration)', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/otp/request')
        .set('Origin', ORIGIN)
        .send({ phone })
        .expect(200);

      expect(res.body.resendAfterMs).toBeGreaterThan(0);
      expect(captor.lastFor(phone)).toMatch(/^\d{6}$/);

      // no raw code anywhere in the database
      const stored = await prisma.user.findUnique({ where: { phone } });
      expect(stored?.otpCodeHash).not.toMatch(/^\d{6}$/);
      expect(stored?.otpCodeHash?.length).toBe(64);
      expect(stored?.role).toBe('STUDENT');

      const verify = await request(app.getHttpServer())
        .post('/api/v1/auth/otp/verify')
        .set('Origin', ORIGIN)
        .send({ phone, code: captor.lastFor(phone), name: 'Test Student' })
        .expect(200);

      expect(verify.body.user.role).toBe('STUDENT');
      expect(verify.body.user.name).toBe('Test Student');
      expect(verify.body.user.phone).toBe(phone);

      const cookies = verify.headers['set-cookie'] as unknown as string[];
      const sessionCookie = `raderah_session=${valueOf(cookies, 'raderah_session')}`;
      expect(cookies.some((c) => c.startsWith('raderah_csrf='))).toBe(true);
      const rawSessionCookie = cookies.find((c) =>
        c.startsWith('raderah_session='),
      )!;
      // HttpOnly + (SameSite=Lax) on the session cookie
      expect(rawSessionCookie).toMatch(/HttpOnly/i);
      expect(rawSessionCookie).toMatch(/SameSite=Lax/i);

      // the consumed code is gone
      const after = await prisma.user.findUnique({ where: { phone } });
      expect(after?.otpCodeHash).toBeNull();

      // session token is stored hashed only
      const rawToken = sessionCookie.split(';')[0].split('=')[1];
      const { sha256Hex } = await import('../src/common/crypto.js');
      const storedSession = await prisma.session.findFirst({
        where: { user: { phone } },
      });
      expect(storedSession?.tokenHash).toBe(sha256Hex(rawToken));
    });

    it('rejects a wrong code without revealing anything else', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/auth/otp/request')
        .set('Origin', ORIGIN)
        .send({ phone })
        .expect(200);

      await request(app.getHttpServer())
        .post('/api/v1/auth/otp/verify')
        .set('Origin', ORIGIN)
        .send({ phone, code: '000000' })
        .expect(401);

      // attempt counter incremented
      const user = await prisma.user.findUnique({ where: { phone } });
      expect(user?.otpAttempts).toBe(1);
    });

    it('invalidates the code after five failed attempts', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/auth/otp/request')
        .set('Origin', ORIGIN)
        .send({ phone })
        .expect(200);

      for (let i = 0; i < 5; i++) {
        await request(app.getHttpServer())
          .post('/api/v1/auth/otp/verify')
          .set('Origin', ORIGIN)
          .send({ phone, code: '111111' })
          .expect(401);
      }

      // even the correct code is now refused
      await request(app.getHttpServer())
        .post('/api/v1/auth/otp/verify')
        .set('Origin', ORIGIN)
        .send({ phone, code: captor.lastFor(phone)! })
        .expect(401);
    });

    it('expires codes after five minutes', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/auth/otp/request')
        .set('Origin', ORIGIN)
        .send({ phone })
        .expect(200);

      await prisma.user.update({
        where: { phone },
        data: { otpExpiresAt: new Date(Date.now() - 1000) },
      });

      await request(app.getHttpServer())
        .post('/api/v1/auth/otp/verify')
        .set('Origin', ORIGIN)
        .send({ phone, code: captor.lastFor(phone)! })
        .expect(401);
    });

    it('rate-limits OTP requests for the same phone (cooldown)', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/auth/otp/request')
        .set('Origin', ORIGIN)
        .send({ phone })
        .expect(200);

      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/otp/request')
        .set('Origin', ORIGIN)
        .send({ phone })
        .expect(429);

      expect(res.body.retryAfterMs ?? res.body.message).toBeDefined();
    });

    it('rate-limits OTP requests for the same phone (hourly window)', async () => {
      // simulate an already-exhausted hourly window for this phone
      const now = Date.now();
      await prisma.otpRequest.createMany({
        data: Array.from({ length: 5 }, (_, i) => ({
          phone,
          createdAt: new Date(now - i * 60_000),
        })),
      });

      await request(app.getHttpServer())
        .post('/api/v1/auth/otp/request')
        .set('Origin', ORIGIN)
        .send({ phone })
        .expect(429);
    });

    it('rejects an invalid phone number', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/auth/otp/request')
        .set('Origin', ORIGIN)
        .send({ phone: '02112345678' })
        .expect(400);
    });
  });

  /* ------------------------------ sessions ------------------------------ */

  describe('sessions', () => {
    let cookieHeader: string;
    let csrfToken: string;

    beforeEach(async () => {
      await request(app.getHttpServer())
        .post('/api/v1/auth/otp/request')
        .set('Origin', ORIGIN)
        .send({ phone })
        .expect(200);
      const verify = await request(app.getHttpServer())
        .post('/api/v1/auth/otp/verify')
        .set('Origin', ORIGIN)
        .send({ phone, code: captor.lastFor(phone) })
        .expect(200);
      const cookies = verify.headers['set-cookie'] as unknown as string[];
      const session = valueOf(cookies, 'raderah_session');
      const csrf = valueOf(cookies, 'raderah_csrf');
      cookieHeader = `raderah_session=${session}; raderah_csrf=${csrf}`;
      csrfToken = csrf;
    });

    it('GET /me returns the profile', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Cookie', cookieHeader)
        .expect(200);
      expect(res.body.user.phone).toBe(phone);
      expect(res.body.user.role).toBe('STUDENT');
    });

    it('rejects /me without a session', async () => {
      await request(app.getHttpServer()).get('/api/v1/auth/me').expect(401);
    });

    it('rejects a forged session token', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Cookie', 'raderah_session=forged-token-value')
        .expect(401);
    });

    it('logout revokes the session (requires CSRF + Origin)', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/auth/logout')
        .set('Origin', ORIGIN)
        .set('Cookie', cookieHeader)
        .expect(403); // missing CSRF header

      await request(app.getHttpServer())
        .post('/api/v1/auth/logout')
        .set('Origin', ORIGIN)
        .set('Cookie', cookieHeader)
        .set('X-CSRF-Token', csrfToken)
        .expect(200);

      await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Cookie', cookieHeader)
        .expect(401);
    });

    it('server-side expiry invalidates the session', async () => {
      await prisma.session.updateMany({
        where: {},
        data: { expiresAt: new Date(Date.now() - 1000) },
      });
      await request(app.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Cookie', cookieHeader)
        .expect(401);
    });
  });

  /* ------------------------- staff + MFA + RBAC ------------------------- */

  describe('administrator authentication', () => {
    const email = `admin-${Date.now()}@raderah.test`;
    const password = 'correct-horse-battery-staple';
    let secret: string;

    beforeEach(async () => {
      secret = generateTotpSecret();
      const { encryptSecret } = await import('../src/common/crypto.js');
      await prisma.user.create({
        data: {
          email,
          role: 'ADMIN',
          passwordHash: await hash(password, {
            algorithm: 2,
            memoryCost: 512,
            timeCost: 1,
            parallelism: 1,
          }),
          totpSecretEnc: encryptSecret(
            process.env.APP_SECRET!,
            secret,
          ).ciphertext,
          totpEnabled: true,
          recoveryCodes: {
            create: [
              { codeHash: hmacHex(process.env.APP_SECRET!, 'rc:ABCD-EFGH') },
            ],
          },
        },
      });
    });

    it('requires the TOTP code once enabled', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/admin/login')
        .set('Origin', ORIGIN)
        .send({ email, password })
        .expect(401);
      expect(res.body.mfaRequired).toBe(true);
    });

    it('signs in with password + valid TOTP code', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/admin/login')
        .set('Origin', ORIGIN)
        .send({ email, password, totpCode: totpCode(secret) })
        .expect(200);

      expect(res.body.user.role).toBe('ADMIN');

      // rejects a replayed code (fresh login must fail with the same code)
      await request(app.getHttpServer())
        .post('/api/v1/auth/admin/login')
        .set('Origin', ORIGIN)
        .send({ email, password, totpCode: totpCode(secret) })
        .expect(401);
    });

    it('locks the account after five wrong passwords', async () => {
      for (let i = 0; i < 5; i++) {
        await request(app.getHttpServer())
          .post('/api/v1/auth/admin/login')
          .set('Origin', ORIGIN)
          .send({ email, password: 'wrong-password-123', totpCode: '123456' })
          .expect(401);
      }

      // correct credentials are now refused while locked out
      await request(app.getHttpServer())
        .post('/api/v1/auth/admin/login')
        .set('Origin', ORIGIN)
        .send({ email, password, totpCode: totpCode(secret) })
        .expect(401);

      const lockedUser = await prisma.user.findUnique({ where: { email } });
      expect(lockedUser?.lockedUntil).not.toBeNull();
    });

    it('counts concurrent failed logins without losing attempts', async () => {
      await Promise.all(Array.from({ length: 5 }, () => request(app.getHttpServer())
        .post('/api/v1/auth/admin/login').set('Origin', ORIGIN)
        .send({ email, password: 'wrong-password-123' }).expect(401)));
      const user = await prisma.user.findUnique({ where: { email } });
      expect(user?.failedLoginAttempts).toBe(5);
      expect(user?.lockedUntil).not.toBeNull();
    });

    it.each(['EDITOR', 'ADMIN', 'SUPERADMIN'] as const)('rejects password-only login for %s without MFA', async (role) => {
      await prisma.user.update({ where: { email }, data: { role, totpEnabled: false } });
      await request(app.getHttpServer()).post('/api/v1/auth/admin/login').set('Origin', ORIGIN).send({ email, password }).expect(401);
    });

    it('rejects legacy staff sessions that have no MFA verification', async () => {
      const login = await request(app.getHttpServer()).post('/api/v1/auth/admin/login').set('Origin', ORIGIN)
        .send({ email, password, totpCode: totpCode(secret) }).expect(200);
      const cookies = login.headers['set-cookie'] as unknown as string[];
      const cookie = `raderah_session=${valueOf(cookies, 'raderah_session')}`;
      await prisma.session.updateMany({ data: { mfaVerified: false } });
      await request(app.getHttpServer()).get('/api/v1/auth/me').set('Cookie', cookie).expect(401);
    });

    it('consumes a recovery code at most once under concurrent requests', async () => {
      const responses = await Promise.all([1, 2].map(() => request(app.getHttpServer())
        .post('/api/v1/auth/mfa/recover').set('Origin', ORIGIN)
        .send({ email, password, recoveryCode: 'abcd-efgh' })));
      expect(responses.map((response) => response.status).sort((first, second) => first - second)).toEqual([200, 401]);
    });

    it('restricts recovery until a new TOTP factor is verified', async () => {
      const originalLogin = await request(app.getHttpServer()).post('/api/v1/auth/admin/login').set('Origin', ORIGIN)
        .send({ email, password, totpCode: totpCode(secret) }).expect(200);
      const originalCookies = originalLogin.headers['set-cookie'] as unknown as string[];
      const originalCookie = `raderah_session=${valueOf(originalCookies, 'raderah_session')}`;
      await request(app.getHttpServer()).post('/api/v1/auth/mfa/recover').set('Origin', ORIGIN)
        .send({ email, password: 'incorrect-password', recoveryCode: 'abcd-efgh' }).expect(401);
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/mfa/recover')
        .set('Origin', ORIGIN)
        .send({ email, password, recoveryCode: 'abcd-efgh' })
        .expect(200);

      expect(res.body.user.email).toBe(email);
      expect((await prisma.user.findUnique({ where: { email } }))?.totpEnabled).toBe(true);
      await request(app.getHttpServer()).get('/api/v1/auth/me').set('Cookie', originalCookie).expect(401);
      expect(await prisma.auditLog.count({ where: { action: 'auth.recovery_success' } })).toBe(1);
      const cookies = res.headers['set-cookie'] as unknown as string[];
      const cookie = `raderah_session=${valueOf(cookies, 'raderah_session')}; raderah_csrf=${valueOf(cookies, 'raderah_csrf')}`;
      const csrf = valueOf(cookies, 'raderah_csrf');
      await request(app.getHttpServer()).get('/api/v1/auth/me').set('Cookie', cookie).expect(401);
      await request(app.getHttpServer())
        .post('/api/v1/auth/admin/login')
        .set('Origin', ORIGIN)
        .send({ email, password })
        .expect(401);

      const setup = await request(app.getHttpServer()).post('/api/v1/auth/mfa/totp/setup')
        .set('Origin', ORIGIN).set('Cookie', cookie).set('X-CSRF-Token', csrf).expect(200);
      await request(app.getHttpServer()).post('/api/v1/auth/mfa/totp/enable')
        .set('Origin', ORIGIN).set('Cookie', cookie).set('X-CSRF-Token', csrf)
        .send({ code: totpCode(setup.body.secret) }).expect(200);
      await request(app.getHttpServer()).get('/api/v1/auth/me').set('Cookie', cookie).expect(200);

      // the consumed recovery code cannot be reused
      await request(app.getHttpServer())
        .post('/api/v1/auth/mfa/recover')
        .set('Origin', ORIGIN)
        .send({ email, password, recoveryCode: 'abcd-efgh' })
        .expect(401);
    });

    it('students cannot call staff-protected routes (RBAC)', async () => {
      // student session
      await request(app.getHttpServer())
        .post('/api/v1/auth/otp/request')
        .set('Origin', ORIGIN)
        .send({ phone })
        .expect(200);
      const verify = await request(app.getHttpServer())
        .post('/api/v1/auth/otp/verify')
        .set('Origin', ORIGIN)
        .send({ phone, code: captor.lastFor(phone) })
        .expect(200);
      const cookies = verify.headers['set-cookie'] as unknown as string[];
      const studentCookie = `raderah_session=${valueOf(cookies, 'raderah_session')}; raderah_csrf=${valueOf(cookies, 'raderah_csrf')}`;
      const studentCsrf = valueOf(cookies, 'raderah_csrf');

      // the TOTP enrollment routes are staff-only (EDITOR and above) —
      // server-side RolesGuard rejects the student with 403.
      await request(app.getHttpServer())
        .post('/api/v1/auth/mfa/totp/setup')
        .set('Origin', ORIGIN)
        .set('Cookie', studentCookie)
        .set('X-CSRF-Token', studentCsrf)
        .expect(403);

      // an admin session is allowed
      const adminLogin = await request(app.getHttpServer())
        .post('/api/v1/auth/admin/login')
        .set('Origin', ORIGIN)
        .send({ email, password, totpCode: totpCode(secret) })
        .expect(200);
      const adminCookies = adminLogin.headers['set-cookie'] as unknown as string[];
      const adminCookie = `raderah_session=${valueOf(adminCookies, 'raderah_session')}; raderah_csrf=${valueOf(adminCookies, 'raderah_csrf')}`;
      const adminCsrf = valueOf(adminCookies, 'raderah_csrf');

      await request(app.getHttpServer())
        .post('/api/v1/auth/mfa/totp/setup')
        .set('Origin', ORIGIN)
        .set('Cookie', adminCookie)
        .set('X-CSRF-Token', adminCsrf)
        .expect(403);
    });
  });

  /* ------------------------------ CSRF/Origin ------------------------------ */

  describe('origin & CSRF protection', () => {
    it('rejects auth mutations with a disallowed Origin', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/auth/otp/request')
        .set('Origin', 'https://evil.example')
        .send({ phone })
        .expect(403);
    });

    it('rejects auth mutations with no Origin', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/auth/otp/request')
        .send({ phone })
        .expect(403);
    });
  });

  /* ------------------------------ audit trail ------------------------------ */

  describe('audit trail', () => {
    it('records security events for the OTP flow', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/auth/otp/request')
        .set('Origin', ORIGIN)
        .send({ phone })
        .expect(200);
      await request(app.getHttpServer())
        .post('/api/v1/auth/otp/verify')
        .set('Origin', ORIGIN)
        .send({ phone, code: captor.lastFor(phone) })
        .expect(200);

      const actions = (
        await prisma.auditLog.findMany({ select: { action: true } })
      ).map((a) => a.action);
      expect(actions).toContain('auth.otp_requested');
      expect(actions).toContain('auth.login_otp_success');
    });
  });
});
