import type { INestApplication } from '@nestjs/common';
import { hash } from '@node-rs/argon2';
import request from 'supertest';
import { encryptSecret, generateTotpSecret, totpCode } from '../src/common/crypto.js';
import type { OtpSender } from '../src/auth/otp-sender.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';

export const ORIGIN = 'http://localhost:3000';

export class OtpCaptor implements OtpSender {
  readonly delivered: Array<{ phone: string; code: string }> = [];

  async send(phone: string, code: string): Promise<void> {
    this.delivered.push({ phone, code });
  }

  lastFor(phone: string): string | undefined {
    return [...this.delivered].reverse().find((d) => d.phone === phone)?.code;
  }
}

export function valueOf(setCookie: string[], name: string): string {
  const entry = setCookie.find((c) => c.startsWith(`${name}=`));
  if (!entry) throw new Error(`cookie ${name} not set`);
  return entry.split(';')[0].split('=').slice(1).join('=');
}

export interface AuthSession {
  cookie: string;
  csrf: string;
  sessionCookie: string;
  userId: string;
}

export function sessionFromResponse(response: request.Response): AuthSession {
  const cookies = response.headers['set-cookie'] as unknown as string[];
  const session = valueOf(cookies, 'raderah_session');
  const csrf = valueOf(cookies, 'raderah_csrf');
  return {
    cookie: `raderah_session=${session}; raderah_csrf=${csrf}`,
    csrf,
    sessionCookie: `raderah_session=${session}`,
    userId: response.body.user?.id,
  };
}

export async function loginStudent(
  app: INestApplication,
  captor: OtpCaptor,
  phone: string,
  name = 'دانشجوی آزمایشی',
): Promise<AuthSession> {
  await request(app.getHttpServer())
    .post('/api/v1/auth/otp/request')
    .set('Origin', ORIGIN)
    .send({ phone })
    .expect(200);
  const verify = await request(app.getHttpServer())
    .post('/api/v1/auth/otp/verify')
    .set('Origin', ORIGIN)
    .send({ phone, code: captor.lastFor(phone), name })
    .expect(200);
  return sessionFromResponse(verify);
}

export async function createStaffAndLogin(
  app: INestApplication,
  prisma: PrismaService,
  role: 'EDITOR' | 'ADMIN' | 'SUPERADMIN',
  label = role.toLowerCase(),
): Promise<AuthSession & { email: string }> {
  const email = `${label}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@raderah.test`;
  const password = 'test-password-1234';
  const secret = generateTotpSecret();
  const user = await prisma.user.create({
    data: {
      email,
      role,
      passwordHash: await hash(password, {
        algorithm: 2,
        memoryCost: 512,
        timeCost: 1,
        parallelism: 1,
      }),
      totpSecretEnc: encryptSecret(process.env.APP_SECRET!, secret).ciphertext,
      totpEnabled: true,
    },
  });
  const login = await request(app.getHttpServer())
    .post('/api/v1/auth/admin/login')
    .set('Origin', ORIGIN)
    .send({ email, password, totpCode: totpCode(secret) })
    .expect(200);
  return { ...sessionFromResponse(login), email, userId: user.id };
}
