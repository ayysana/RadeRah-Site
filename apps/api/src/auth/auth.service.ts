import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { verify } from '@node-rs/argon2';
import type { Response } from 'express';
import { Role } from '../generated/prisma/enums.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../common/audit/audit.service.js';
import {
  decryptSecret,
  encryptSecret,
  generateRecoveryCode,
  generateTotpSecret,
  hmacHex,
  safeEqualStrings,
  totpCode as generateCurrentTotp,
  totpUri,
  totpVerify,
} from '../common/crypto.js';
import { normalizeIranianMobile } from '../common/phone.js';
import { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '../config/env.validation.js';
import { OtpService } from './otp.service.js';
import { CSRF_COOKIE, SESSION_COOKIE, SessionService } from './session.service.js';
import type { AuthenticatedRequest } from '../common/security/roles.guard.js';
import { NotificationService } from '../notifications/notification.service.js';
import { formatJalaliDateTime } from '../common/jalali.js';

/** Staff roles authenticate with password + TOTP (students: OTP only). */
export const STAFF_ROLES: Role[] = [Role.EDITOR, Role.ADMIN, Role.SUPERADMIN];

/** Failed admin logins before the account locks. */
export const LOGIN_LOCKOUT_ATTEMPTS = 5;
/** Lockout duration. */
export const LOGIN_LOCKOUT_MS = 15 * 60 * 1000;

export interface PublicProfile {
  id: string;
  name: string | null;
  phone: string | null;
  email: string | null;
  role: Role;
  totpEnabled: boolean;
  createdAt: Date;
}

function toProfile(user: {
  id: string;
  firstName: string | null;
  lastName: string | null;
  phone: string | null;
  email: string | null;
  role: Role;
  totpEnabled: boolean;
  createdAt: Date;
}): PublicProfile {
  const name =
    [user.firstName, user.lastName].filter(Boolean).join(' ') || null;
  return {
    id: user.id,
    name,
    phone: user.phone,
    email: user.email,
    role: user.role,
    totpEnabled: user.totpEnabled,
    createdAt: user.createdAt,
  };
}

/**
 * Identity & authentication domain logic:
 * - student phone/OTP login,
 * - staff password (Argon2id) + TOTP login with recovery codes,
 * - session lifecycle + security audit trail.
 */
@Injectable()
export class AuthService {
  private readonly logger = new Logger('AdminOtpDelivery');

  constructor(
    private readonly prisma: PrismaService,
    private readonly otp: OtpService,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
    private readonly notifications: NotificationService,
  ) {}

  private get appSecret(): string {
    return this.config.get('APP_SECRET', { infer: true });
  }

  private async recordFailure(userId: string): Promise<number> {
    const user = await this.prisma.user.update({
      where: { id: userId },
      data: { failedLoginAttempts: { increment: 1 } },
      select: { failedLoginAttempts: true },
    });
    if (user.failedLoginAttempts >= LOGIN_LOCKOUT_ATTEMPTS) {
      await this.prisma.user.update({
        where: { id: userId },
        data: { lockedUntil: new Date(Date.now() + LOGIN_LOCKOUT_MS) },
      });
    }
    return user.failedLoginAttempts;
  }

  /** Updates the authenticated user's display name and e-mail. */
  async updateProfile(
    userId: string,
    dto: { name?: string; email?: string },
  ): Promise<PublicProfile> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException('User not found');

    const data: {
      firstName?: string | null;
      lastName?: string | null;
      email?: string;
    } = {};
    if (dto.name !== undefined) {
      const parts = dto.name.trim().split(/\s+/).filter(Boolean);
      data.firstName = parts[0] ?? null;
      data.lastName = parts.slice(1).join(' ') || null;
    }
    if (dto.email !== undefined) {
      const email = dto.email.trim().toLowerCase();
      if (email !== user.email) {
        const existing = await this.prisma.user.findUnique({ where: { email } });
        if (existing) {
          throw new ConflictException('این ایمیل قبلاً برای حساب دیگری ثبت شده است.');
        }
        data.email = email;
      }
    }
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data,
    });
    return toProfile(updated);
  }

  /* ------------------------------ students ------------------------------ */

  /** Issues an OTP for the (raw) phone; creates the student record if new. */
  async requestOtp(
    rawPhone: string,
    request: AuthenticatedRequest,
  ): Promise<{ resendAfterMs: number }> {
    const phone = normalizeIranianMobile(rawPhone);
    if (!phone) {
      throw new BadRequestException('شمارهٔ موبایل معتبر نیست.');
    }

    const user = await this.prisma.user.upsert({
      where: { phone },
      update: {},
      create: { phone, role: Role.STUDENT },
    });

    if (user.status === 'DISABLED') {
      throw new ForbiddenException('این حساب توسط مدیریت مسدود شده است.');
    }

    const result = await this.otp.requestOtp(phone, {
      ip: request.ip,
      userId: user.id,
    });

    await this.audit.record('auth.otp_requested', {
      userId: user.id,
      entityType: 'user',
      entityId: user.id,
      request,
      metadata: { phone },
    });

    return result;
  }

  /** Verifies the OTP and signs the student in (session cookie). */
  async verifyOtp(
    rawPhone: string,
    code: string,
    name: string | undefined,
    request: AuthenticatedRequest,
    response: Response,
  ): Promise<PublicProfile> {
    const phone = normalizeIranianMobile(rawPhone);
    if (!phone) {
      throw new BadRequestException('شمارهٔ موبایل معتبر نیست.');
    }

    const { userId } = await this.otp.verifyOtp(phone, code);

    const { user, session } = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.user.findUniqueOrThrow({ where: { id: userId } });
      if (existing.status === 'DISABLED') {
        throw new ForbiddenException('این حساب توسط مدیریت مسدود شده است.');
      }
      const user = await tx.user.update({
        where: { id: userId },
        data: {
          lastLoginAt: new Date(),
          ...(name ? { firstName: name.trim().slice(0, 100) } : {}),
        },
      });
      const session = await this.sessions.createSession(user.id, {
        ip: request.ip,
        userAgent: request.headers['user-agent'],
      }, tx);
      return { user, session };
    });
    this.attachSessionCookies(response, session);

    await this.audit.record('auth.login_otp_success', {
      userId: user.id,
      entityType: 'user',
      entityId: user.id,
      request,
      metadata: { phone },
    });

    return toProfile(user);
  }

  /* ------------------------------ staff ------------------------------ */

  /**
   * Staff login: Argon2id password + TOTP. When TOTP is enabled and the
   * code is missing/wrong, returns mfaRequired so the UI can prompt for
   * the code without leaking which factor failed.
   */
  async adminLogin(
    email: string,
    password: string,
    totpCode: string | undefined,
    request: AuthenticatedRequest,
    response: Response,
  ): Promise<PublicProfile> {
    const user = await this.prisma.user.findUnique({ where: { email } });

    // Always run a hash verification to keep the timing uniform, then
    // reject — the response must not reveal whether the email exists.
    const referenceHash =
      user?.passwordHash ??
      '$argon2id$v=19$m=19456,t=2,p=1$decoy000000000000000000$Rdesc9JLQ7pG0T0aU3TqkYq3B0a3m0cQy0H0m0e0m0c';
    const passwordOk = await verify(referenceHash, password).catch(
      () => false,
    );

    if (!user || !passwordOk || !STAFF_ROLES.includes(user.role)) {
      if (user) {
        const failedLoginAttempts = await this.recordFailure(user.id);
        const locked = failedLoginAttempts >= LOGIN_LOCKOUT_ATTEMPTS;
        await this.audit.record('auth.login_admin_failed', {
          userId: user.id,
          entityType: 'user',
          entityId: user.id,
          request,
          metadata: {
            email,
            failedLoginAttempts,
            locked,
          },
        });
        if (locked) {
          throw new UnauthorizedException(
            'حساب به دلیل تلاش‌های ناموفق موقتاً قفل شده است.',
          );
        }
      } else {
        await this.audit.record('auth.login_admin_failed', {
          request,
          metadata: { email, unknownEmail: true },
        });
      }
      throw new UnauthorizedException('ایمیل یا رمز عبور اشتباه است.');
    }

    if (user.status === 'DISABLED') {
      throw new ForbiddenException('این حساب توسط مدیریت مسدود شده است.');
    }

    if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
      throw new UnauthorizedException(
        'حساب به دلیل تلاش‌های ناموفق موقتاً قفل شده است.',
      );
    }

    const validCode = user.totpEnabled && totpCode && (await this.verifyTotpCode(user, totpCode));
    if (!validCode) {
      if (
        !totpCode && user.totpEnabled && user.totpSecretEnc &&
        user.email === 'admin.local@raderah.test' &&
        this.config.get('NODE_ENV', { infer: true }) === 'development' &&
        this.config.get('OTP_DELIVERY', { infer: true }) === 'console'
      ) {
        const secret = decryptSecret(this.appSecret, user.totpSecretEnc).plaintext;
        this.logger.log(`Admin code for ${user.email}: ${generateCurrentTotp(secret)}`);
      }
      if (totpCode) {
        await this.recordFailure(user.id);
      }
      throw new UnauthorizedException({
        statusCode: 401,
        message: 'کد تأیید دو مرحله‌ای الزامی است.',
        error: 'Unauthorized',
        mfaRequired: true,
      });
    }

    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastLoginAt: new Date(),
      },
    });

    const session = await this.sessions.createSession(user.id, {
      ip: request.ip,
      userAgent: request.headers['user-agent'],
      mfaVerified: true,
      authVersion: user.authVersion,
    });
    this.attachSessionCookies(response, session);

    await this.audit.record('auth.login_admin_success', {
      userId: user.id,
      entityType: 'user',
      entityId: user.id,
      request,
      metadata: { email, mfa: user.totpEnabled ? 'totp' : 'pending-setup' },
    });

    return toProfile(updated);
  }

  /* ------------------------------ TOTP ------------------------------ */

  /**
   * Starts TOTP enrollment: stores an encrypted pending secret and
   * returns the otpauth:// URI (QR payload) + base32 secret for manual
   * entry. The factor activates only after enableTotp() proves possession.
   */
  async startTotpEnrollment(
    userId: string,
    sessionId: string,
    request: AuthenticatedRequest,
  ): Promise<{ secret: string; uri: string }> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException();
    const session = await this.prisma.session.findFirst({ where: { id: sessionId, userId, mfaEnrollment: true, revokedAt: null, expiresAt: { gt: new Date() } } });
    if (!session) throw new ForbiddenException('MFA recovery required');

    const secret = generateTotpSecret();
    const { ciphertext } = encryptSecret(this.appSecret, secret);
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        pendingTotpSecretEnc: ciphertext,
      },
    });

    await this.audit.record('auth.totp_enrollment_started', {
      userId,
      entityType: 'user',
      entityId: userId,
      request,
    });

    const label = user.email ?? user.phone ?? user.id;
    return { secret, uri: totpUri(secret, label) };
  }

  /**
   * Completes TOTP enrollment: verifies a current code, enables the
   * factor, and (re)issues recovery codes. The codes are returned exactly
   * once — only their HMAC hashes are stored.
   */
  async enableTotp(
    userId: string,
    sessionId: string,
    code: string,
    request: AuthenticatedRequest,
  ): Promise<{ recoveryCodes: string[] }> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    const session = await this.prisma.session.findFirst({ where: { id: sessionId, userId, mfaEnrollment: true, revokedAt: null, expiresAt: { gt: new Date() } } });
    if (!session || !user?.pendingTotpSecretEnc) {
      throw new ConflictException(
        'ابتدا مرحلهٔ اول فعال‌سازی را انجام دهید.',
      );
    }

    const secret = decryptSecret(this.appSecret, user.pendingTotpSecretEnc)
      .plaintext;
    const counter = totpVerify(secret, code);
    if (counter === null) {
      const attempts = await this.recordFailure(userId);
      if (attempts >= LOGIN_LOCKOUT_ATTEMPTS) await this.sessions.revokeSession(sessionId);
      throw new UnauthorizedException('کد تأیید نامعتبر است.');
    }

    const codes = Array.from({ length: 10 }, () => generateRecoveryCode());
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.user.updateMany({
        where: { id: userId, pendingTotpSecretEnc: user.pendingTotpSecretEnc },
        data: {
          totpEnabled: true,
          totpSecretEnc: user.pendingTotpSecretEnc,
          pendingTotpSecretEnc: null,
          totpLastUsedCounter: BigInt(counter),
          failedLoginAttempts: 0,
          lockedUntil: null,
        },
      });
      if (updated.count !== 1) throw new UnauthorizedException();
      const upgraded = await tx.session.updateMany({ where: { id: sessionId, userId, mfaEnrollment: true, revokedAt: null, expiresAt: { gt: new Date() } }, data: { mfaVerified: true, mfaEnrollment: false } });
      if (upgraded.count !== 1) throw new UnauthorizedException();
      await tx.session.updateMany({ where: { userId, id: { not: sessionId }, revokedAt: null }, data: { revokedAt: new Date() } });
      await tx.recoveryCode.deleteMany({ where: { userId } });
      await tx.recoveryCode.createMany({
        data: codes.map((c) => ({
          userId,
          codeHash: hmacHex(this.appSecret, `rc:${c.toUpperCase()}`),
        })),
      });
    });

    await this.audit.record('auth.totp_enabled', {
      userId,
      entityType: 'user',
      entityId: userId,
      request,
    });

    return { recoveryCodes: codes };
  }

  /**
   * Verifies a TOTP code with replay protection: the matched counter is
   * persisted before the login proceeds, so the same code cannot be
   * reused even by back-to-back requests.
   */
  private async verifyTotpCode(
    user: {
      id: string;
      totpSecretEnc: string | null;
      totpLastUsedCounter: bigint | null;
    },
    code: string,
  ): Promise<boolean> {
    if (!user.totpSecretEnc) return false;
    const secret = decryptSecret(this.appSecret, user.totpSecretEnc)
      .plaintext;
    const counter = totpVerify(secret, code);
    if (counter === null) return false;

    const lastUsed = user.totpLastUsedCounter;
    if (lastUsed !== null && BigInt(counter) <= lastUsed) {
      return false; // code already used — reject replay
    }

    const updated = await this.prisma.user.updateMany({
      where: { id: user.id, totpSecretEnc: user.totpSecretEnc, totpEnabled: true,
        OR: [{ totpLastUsedCounter: null }, { totpLastUsedCounter: { lt: BigInt(counter) } }] },
      data: { totpLastUsedCounter: BigInt(counter) },
    });
    return updated.count === 1;
  }

  /* --------------------------- recovery --------------------------- */

  /**
   * A password and one-time recovery code issue an enrollment-only session.
   * The existing factor remains enabled until its replacement is verified.
   */
  async recover(
    email: string,
    password: string,
    recoveryCode: string,
    request: AuthenticatedRequest,
    response: Response,
  ): Promise<PublicProfile> {
    const user = await this.prisma.user.findUnique({
      where: { email },
      include: { recoveryCodes: { where: { usedAt: null } } },
    });
    if (!user || !STAFF_ROLES.includes(user.role) || !user.passwordHash || !user.totpEnabled) {
      throw new UnauthorizedException('کد بازیابی نامعتبر است.');
    }
    if (user.status === 'DISABLED') {
      throw new ForbiddenException('این حساب توسط مدیریت مسدود شده است.');
    }
    if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) throw new UnauthorizedException('کد بازیابی نامعتبر است.');
    const passwordOk = await verify(user.passwordHash, password).catch(() => false);

    const normalized = recoveryCode.trim().toUpperCase();
    const codeHash = hmacHex(this.appSecret, `rc:${normalized}`);
    const match = user.recoveryCodes.find((rc) =>
      safeEqualStrings(rc.codeHash, codeHash),
    );
    if (!match || !passwordOk) {
      await this.recordFailure(user.id);
      await this.audit.record('auth.recovery_failed', {
        userId: user.id,
        entityType: 'user',
        entityId: user.id,
        request,
        metadata: { email },
      });
      throw new UnauthorizedException('کد بازیابی نامعتبر است.');
    }

    const session = await this.prisma.$transaction(async (tx) => {
      const updatedUser = await tx.user.update({ where: { id: user.id }, data: { pendingTotpSecretEnc: null, failedLoginAttempts: 0, lockedUntil: null, authVersion: { increment: 1 } } });
      const consumed = await tx.recoveryCode.updateMany({ where: { id: match.id, usedAt: null }, data: { usedAt: new Date() } });
      if (consumed.count !== 1) throw new UnauthorizedException('کد بازیابی نامعتبر است.');
      await tx.session.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } });
      return this.sessions.createSession(user.id, {
        ip: request.ip,
        userAgent: request.headers['user-agent'],
        mfaEnrollment: true,
        authVersion: updatedUser.authVersion,
      }, tx);
    });
    this.attachSessionCookies(response, session);

    await this.audit.record('auth.recovery_success', {
      userId: user.id,
      entityType: 'user',
      entityId: user.id,
      request,
      metadata: { email },
    });
    // Security alert: a recovery code unlocked this staff account.
    this.notifications
      .enqueueAndDispatch({
        templateKey: 'security.recovery_used',
        userId: user.id,
        variables: {
          name: [user.firstName, user.lastName].filter(Boolean).join(' '),
          time: formatJalaliDateTime(new Date()),
        },
        entityType: 'user',
        entityId: user.id,
      })
      .catch(() => undefined);

    return toProfile(user);
  }

  /* --------------------------- sessions --------------------------- */

  async logout(
    userId: string,
    sessionId: string,
    request: AuthenticatedRequest,
    response: Response,
  ): Promise<void> {
    await this.sessions.revokeSession(sessionId);
    response.clearCookie(SESSION_COOKIE, { path: '/' });
    response.clearCookie(CSRF_COOKIE, { path: '/' });
    await this.audit.record('auth.logout', {
      userId,
      entityType: 'session',
      entityId: sessionId,
      request,
    });
  }

  /* ---------------------------- helpers ---------------------------- */

  /** Writes the session + CSRF cookies onto the response. */
  private attachSessionCookies(
    response: Response,
    session: {
      token: string;
      csrfToken: string;
      cookieOptions: {
        httpOnly: true;
        secure: boolean;
        sameSite: 'lax';
        path: string;
        maxAge: number;
      };
    },
  ): void {
    response.cookie(SESSION_COOKIE, session.token, session.cookieOptions);
    // Double-submit CSRF token: readable by the web app (not HttpOnly),
    // mirrored into the X-CSRF-Token header on mutations.
    response.cookie(CSRF_COOKIE, session.csrfToken, {
      ...session.cookieOptions,
      httpOnly: false,
    });
  }

  /** Lists the caller's active sessions. */
  async listSessions(userId: string) {
    return this.sessions.listForUser(userId);
  }

  /** Revokes another active session of the caller. */
  async revokeSession(
    userId: string,
    sessionId: string,
    request: AuthenticatedRequest,
  ): Promise<void> {
    const target = await this.prisma.session.findUnique({
      where: { id: sessionId },
      select: { userId: true },
    });
    if (!target || target.userId !== userId) {
      throw new BadRequestException('نشست پیدا نشد.');
    }
    await this.sessions.revokeSession(sessionId);
    await this.audit.record('auth.session_revoked', {
      userId,
      entityType: 'session',
      entityId: sessionId,
      request,
    });
  }

  /** Profile of the authenticated user. */
  async me(userId: string): Promise<PublicProfile> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException();
    return toProfile(user);
  }
}
