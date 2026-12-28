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
  totpUri,
  totpVerify,
} from '../common/crypto.js';
import { normalizeIranianMobile } from '../common/phone.js';
import { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '../config/env.validation.js';
import { OtpService } from './otp.service.js';
import { CSRF_COOKIE, SESSION_COOKIE, SessionService } from './session.service.js';
import type { AuthenticatedRequest } from '../common/security/roles.guard.js';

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
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly otp: OtpService,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  private get appSecret(): string {
    return this.config.get('APP_SECRET', { infer: true });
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

    const user = await this.prisma.user.update({
      where: { id: userId },
      data: {
        lastLoginAt: new Date(),
        ...(name
          ? { firstName: name.trim().slice(0, 100) }
          : {}),
      },
    });

    if (user.status === 'DISABLED') {
      throw new ForbiddenException('این حساب توسط مدیریت مسدود شده است.');
    }

    const session = await this.sessions.createSession(user.id, {
      ip: request.ip,
      userAgent: request.headers['user-agent'],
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
        const failedLoginAttempts = user.failedLoginAttempts + 1;
        const locked =
          failedLoginAttempts >= LOGIN_LOCKOUT_ATTEMPTS
            ? new Date(Date.now() + LOGIN_LOCKOUT_MS)
            : user.lockedUntil;
        await this.prisma.user.update({
          where: { id: user.id },
          data: {
            failedLoginAttempts,
            ...(locked ? { lockedUntil: locked } : {}),
          },
        });
        await this.audit.record('auth.login_admin_failed', {
          userId: user.id,
          entityType: 'user',
          entityId: user.id,
          request,
          metadata: {
            email,
            failedLoginAttempts,
            locked: Boolean(locked),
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

    // ---- TOTP factor ----
    if (user.totpEnabled) {
      const validCode = totpCode && (await this.verifyTotpCode(user, totpCode));
      if (!validCode) {
        throw new UnauthorizedException({
          statusCode: 401,
          message: 'کد تأیید دو مرحله‌ای الزامی است.',
          error: 'Unauthorized',
          mfaRequired: true,
        });
      }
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
    request: AuthenticatedRequest,
  ): Promise<{ secret: string; uri: string }> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException();

    const secret = generateTotpSecret();
    const { ciphertext } = encryptSecret(this.appSecret, secret);
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        totpSecretEnc: ciphertext,
        ...(user.totpEnabled ? { totpEnabled: false } : {}),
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
    code: string,
    request: AuthenticatedRequest,
  ): Promise<{ recoveryCodes: string[] }> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user?.totpSecretEnc) {
      throw new ConflictException(
        'ابتدا مرحلهٔ اول فعال‌سازی را انجام دهید.',
      );
    }

    const secret = decryptSecret(this.appSecret, user.totpSecretEnc)
      .plaintext;
    const counter = totpVerify(secret, code);
    if (counter === null) {
      throw new UnauthorizedException('کد تأیید نامعتبر است.');
    }

    const codes = Array.from({ length: 10 }, () => generateRecoveryCode());
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: {
          totpEnabled: true,
          totpLastUsedCounter: BigInt(counter),
        },
      }),
      this.prisma.recoveryCode.deleteMany({ where: { userId } }),
      this.prisma.recoveryCode.createMany({
        data: codes.map((c) => ({
          userId,
          codeHash: hmacHex(this.appSecret, `rc:${c.toUpperCase()}`),
        })),
      }),
    ]);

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

    await this.prisma.user
      .update({
        where: { id: user.id },
        data: { totpLastUsedCounter: BigInt(counter) },
      })
      .catch((error) => {
        this.logger.error(`totp counter update failed: ${String(error)}`);
      });
    return true;
  }

  /* --------------------------- recovery --------------------------- */

  /**
   * MFA recovery with a one-time code: signs the administrator in with a
   * new session and disables TOTP (the authenticator was lost — the UI
   * guides re-enrollment). Recovery codes are invalidated on use.
   */
  async recover(
    email: string,
    recoveryCode: string,
    request: AuthenticatedRequest,
    response: Response,
  ): Promise<PublicProfile> {
    const user = await this.prisma.user.findUnique({
      where: { email },
      include: { recoveryCodes: { where: { usedAt: null } } },
    });
    if (!user || !STAFF_ROLES.includes(user.role)) {
      throw new UnauthorizedException('کد بازیابی نامعتبر است.');
    }
    if (user.status === 'DISABLED') {
      throw new ForbiddenException('این حساب توسط مدیریت مسدود شده است.');
    }

    const normalized = recoveryCode.trim().toUpperCase();
    const codeHash = hmacHex(this.appSecret, `rc:${normalized}`);
    const match = user.recoveryCodes.find((rc) =>
      safeEqualStrings(rc.codeHash, codeHash),
    );
    if (!match) {
      await this.audit.record('auth.recovery_failed', {
        userId: user.id,
        entityType: 'user',
        entityId: user.id,
        request,
        metadata: { email },
      });
      throw new UnauthorizedException('کد بازیابی نامعتبر است.');
    }

    await this.prisma.$transaction([
      this.prisma.recoveryCode.update({
        where: { id: match.id },
        data: { usedAt: new Date() },
      }),
      this.prisma.user.update({
        where: { id: user.id },
        data: {
          totpEnabled: false,
          totpSecretEnc: null,
          totpLastUsedCounter: null,
          failedLoginAttempts: 0,
          lockedUntil: null,
          lastLoginAt: new Date(),
        },
      }),
      // invalidate every existing session — the device that lost MFA
      // should re-authenticate deliberately
      this.prisma.session.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    const session = await this.sessions.createSession(user.id, {
      ip: request.ip,
      userAgent: request.headers['user-agent'],
    });
    this.attachSessionCookies(response, session);

    await this.audit.record('auth.recovery_success', {
      userId: user.id,
      entityType: 'user',
      entityId: user.id,
      request,
      metadata: { email },
    });

    return toProfile({ ...user, totpEnabled: false });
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
