import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { hash } from '@node-rs/argon2';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { encryptSecret, generateTotpSecret, totpCode } from '../src/common/crypto.js';

/**
 * Black-box smoke test: boots the *compiled* production server
 * (dist/main.js) as a real process against the real e2e database and
 * drives authentication over real HTTP — production cookie flags
 * (HttpOnly + Secure + SameSite), the CSRF/Origin middleware and session
 * revocation behave exactly as they will in production.
 *
 * The staff account used here exists only in the e2e database and is
 * seeded directly by this test (no production bootstrap involved).
 *
 * Requires `pnpm build` to have run (CI runs the build before e2e).
 */

const PORT = 4100 + Math.floor(Math.random() * 100);
const BASE = `http://127.0.0.1:${PORT}`;
const ORIGIN = 'http://localhost:3000';
const PASSWORD = 'smoke-test-password-1234';
const TOTP_SECRET = generateTotpSecret();

describe('Server smoke (real process, real HTTP)', () => {
  let server: ReturnType<typeof spawn>;
  const email = `smoke-${Date.now()}@raderah.test`;

  beforeAll(async () => {
    // The smoke suite boots the compiled server — fail with a clear
    // message when the build step was skipped.
    const { existsSync } = await import('node:fs');
    if (!existsSync('dist/main.js')) {
      throw new Error('dist/main.js not found — run `pnpm --filter @raderah/api build` before the e2e suite');
    }

    // seed a staff account directly in the e2e database
    const prisma = new PrismaClient({
      adapter: new PrismaPg({
        connectionString: process.env.E2E_DATABASE_URL!,
      }),
    });
    await prisma.user.create({
      data: {
        email,
        role: 'ADMIN',
        totpEnabled: true,
        totpSecretEnc: encryptSecret(process.env.APP_SECRET!, TOTP_SECRET).ciphertext,
        passwordHash: await hash(PASSWORD, {
          algorithm: 2,
          memoryCost: 512,
          timeCost: 1,
          parallelism: 1,
        }),
      },
    });
    await prisma.$disconnect();

    server = spawn(process.execPath, ['dist/main.js'], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        NODE_ENV: 'production',
        PORT: String(PORT),
        DATABASE_URL: process.env.E2E_DATABASE_URL!,
        APP_SECRET: process.env.APP_SECRET!,
        OTP_DELIVERY: 'none',
        CORS_ORIGIN: ORIGIN,
        // Production smoke run: payments stay disabled until real
        // gateway credentials + eNAMAD approval exist.
        PAYMENT_ENABLED: 'false',
        PAYMENT_GATEWAY: 'none',
        SPOTPLAYER_ENABLED: 'false',
        SMS_PROVIDER: 'none',
        EMAIL_PROVIDER: 'none',
        // Production requires S3-compatible storage; the smoke server only
        // checks that the configuration is present (no live S3 call at boot).
        STORAGE_DRIVER: 's3',
        S3_BUCKET: 'raderah-smoke',
        S3_ACCESS_KEY_ID: 'smoke-access-key',
        S3_SECRET_ACCESS_KEY: 'smoke-secret-key',
        // Exercise the real rate limiter in the production smoke run.
        RATE_LIMIT_ENABLED: 'true',
        TMPDIR: mkdtempSync(join(tmpdir(), 'raderah-smoke-')),
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    const output: string[] = [];
    server.stdout!.on('data', (c: Buffer) => output.push(c.toString()));
    server.stderr!.on('data', (c: Buffer) => output.push(c.toString()));

    // wait for the server to accept connections
    const deadline = Date.now() + 30_000;
    while (Date.now() < deadline) {
      try {
        const res = await fetch(`${BASE}/api/v1/health`);
        if (res.ok) return;
      } catch {
        /* not up yet */
      }
      await new Promise((r) => setTimeout(r, 250));
    }
    throw new Error(`server did not start in time:\n${output.join('')}`);
  }, 60_000);

  afterAll(async () => {
    server?.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 300));
    server?.kill('SIGKILL');
  });

  it('health + readiness answer over real HTTP', async () => {
    const health = await fetch(`${BASE}/api/v1/health`);
    expect(health.status).toBe(200);
    expect((await health.json()).service).toBe('raderah-api');

    const ready = await fetch(`${BASE}/api/v1/health/ready`);
    expect(ready.status).toBe(200);
    const readyBody = await ready.json();
    expect(readyBody.checks.database).toBe('up');
    expect(readyBody.checks.storage).toBe('up');
  });

  it('sends production security headers and rate-limit metadata', async () => {
    const health = await fetch(`${BASE}/api/v1/health`);
    expect(health.headers.get('x-content-type-options')).toBe('nosniff');
    expect(health.headers.get('x-frame-options')).toBe('SAMEORIGIN');
    expect(health.headers.get('referrer-policy')).toBe('no-referrer');
    expect(health.headers.get('cross-origin-resource-policy')).toBe('cross-origin');
    expect(health.headers.get('content-security-policy')).toContain("default-src 'none'");
    expect(health.headers.get('strict-transport-security')).toContain('max-age=31536000');

    // Non-health endpoints carry the rate-limit headers (health probes are exempt).
    const me = await fetch(`${BASE}/api/v1/auth/me`);
    expect(me.headers.get('x-ratelimit-limit')).toBeTruthy();
    expect(me.headers.get('x-ratelimit-remaining')).toBeTruthy();
  });

  it('completes staff login with the production security flags', async () => {
    // 1) login requires an allowed Origin — the anti login-CSRF guard
    const badOriginLogin = await fetch(`${BASE}/api/v1/auth/admin/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'https://evil.example' },
      body: JSON.stringify({ email, password: PASSWORD, totpCode: totpCode(TOTP_SECRET) }),
    });
    expect(badOriginLogin.status).toBe(403);

    // (requests without cookies yet are not CSRF-able — the Origin check
    //  is what protects the login itself; the double-submit CSRF token
    //  becomes mandatory as soon as a session cookie is in play, below)

    // 2) real login
    const login = await fetch(`${BASE}/api/v1/auth/admin/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN },
      body: JSON.stringify({ email, password: PASSWORD, totpCode: totpCode(TOTP_SECRET) }),
    });
    expect(login.status).toBe(200);
    expect((await login.json()).user.role).toBe('ADMIN');

    const setCookies = login.headers.getSetCookie();
    const session = setCookies.find((c) => c.startsWith('raderah_session='));
    const csrf = setCookies.find((c) => c.startsWith('raderah_csrf='));
    expect(session).toBeDefined();
    expect(csrf).toBeDefined();
    // production flags on the session cookie
    expect(session).toMatch(/HttpOnly/i);
    expect(session).toMatch(/Secure/i);
    expect(session).toMatch(/SameSite=Lax/i);

    const cookieHeader =
      `raderah_session=${session!.split(';')[0].split('=')[1]}; ` +
      `raderah_csrf=${csrf!.split(';')[0].split('=')[1]}`;
    const csrfToken = csrf!.split(';')[0].split('=')[1];

    // 3) the session works and reports the identity
    const me = await fetch(`${BASE}/api/v1/auth/me`, {
      headers: { cookie: cookieHeader },
    });
    expect(me.status).toBe(200);
    expect((await me.json()).user.email).toBe(email);

    // 4) session-carrying mutations require Origin + the CSRF token
    const badOrigin = await fetch(`${BASE}/api/v1/auth/logout`, {
      method: 'POST',
      headers: { cookie: cookieHeader, origin: 'https://evil.example', 'x-csrf-token': csrfToken },
    });
    expect(badOrigin.status).toBe(403);

    const missingCsrf = await fetch(`${BASE}/api/v1/auth/logout`, {
      method: 'POST',
      headers: { cookie: cookieHeader, origin: ORIGIN },
    });
    expect(missingCsrf.status).toBe(403);

    const logout = await fetch(`${BASE}/api/v1/auth/logout`, {
      method: 'POST',
      headers: {
        cookie: cookieHeader,
        origin: ORIGIN,
        'x-csrf-token': csrfToken,
      },
    });
    expect(logout.status).toBe(200);

    // 5) the session is revoked server-side
    const meAfter = await fetch(`${BASE}/api/v1/auth/me`, {
      headers: { cookie: cookieHeader },
    });
    expect(meAfter.status).toBe(401);
  });

  it('rejects cross-origin mutations without an allowed Origin', async () => {
    const res = await fetch(`${BASE}/api/v1/auth/otp/request`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'https://evil.example' },
      body: JSON.stringify({ phone: '09123456789' }),
    });
    expect(res.status).toBe(403);
  });
});
