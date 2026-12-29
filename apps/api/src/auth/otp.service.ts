import {
  Inject,
  Injectable,
  HttpException,
  HttpStatus,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '../config/env.validation.js';
import {
  generateOtpCode,
  hmacHex,
  safeEqualStrings,
} from '../common/crypto.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { OTP_SENDER, type OtpSender } from './otp-sender.js';

/** 429 with a machine-readable retry hint. */
class TooManyRequestsException extends HttpException {
  constructor(body: { message: string; retryAfterMs: number }) {
    super(
      { statusCode: HttpStatus.TOO_MANY_REQUESTS, ...body, error: 'Too Many Requests' },
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
}

/** OTP lifetime: five minutes. */
export const OTP_TTL_MS = 5 * 60 * 1000;
/** Maximum wrong codes per issued OTP before it is invalidated. */
export const OTP_MAX_ATTEMPTS = 5;
/** Minimum delay between two OTP requests for the same phone. */
export const OTP_RESEND_COOLDOWN_MS = 60_000;
/** Maximum OTP requests per phone within the sliding window. */
export const OTP_PHONE_WINDOW_MS = 60 * 60 * 1000;
export const OTP_PHONE_WINDOW_MAX = 5;
/** Maximum OTP requests per IP within the sliding window. */
export const OTP_IP_WINDOW_MS = 60 * 60 * 1000;
export const OTP_IP_WINDOW_MAX = 30;

/**
 * Student one-time-password login.
 *
 * - Codes are 6 digits from crypto random.
 * - Only an HMAC-SHA256 digest keyed with APP_SECRET is stored — a
 *   database leak exposes neither codes nor the ability to forge them.
 * - A code is valid for five minutes and for at most 5 attempts.
 * - Abuse protection: per-phone cooldown + hourly caps, per-IP hourly
 *   cap, backed by the otp_requests table (works across restarts).
 */
@Injectable()
export class OtpService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
    @Inject(OTP_SENDER) private readonly sender: OtpSender,
  ) {}

  private get appSecret(): string {
    return this.config.get('APP_SECRET', { infer: true });
  }

  /**
   * Issues a new OTP for the phone (normalized form). Returns the
   * cooldown remaining (ms) if the request was throttled.
   */
  async requestOtp(
    phone: string,
    context: { ip?: string; userId?: string | null },
  ): Promise<{ resendAfterMs: number }> {
    const now = Date.now();

    const lastRequest = await this.prisma.user
      .findUnique({
        where: { phone },
        select: { otpLastRequestedAt: true },
      })
      .then((user) => user?.otpLastRequestedAt ?? null);

    if (lastRequest) {
      const elapsed = now - lastRequest.getTime();
      if (elapsed < OTP_RESEND_COOLDOWN_MS) {
        throw new TooManyRequestsException({
          message: 'کد تأیید قبلاً ارسال شده است؛ کمی صبر کنید.',
          retryAfterMs: OTP_RESEND_COOLDOWN_MS - elapsed,
        });
      }
    }

    const phoneWindowStart = new Date(now - OTP_PHONE_WINDOW_MS);
    const phoneCount = await this.prisma.otpRequest.count({
      where: { phone, createdAt: { gte: phoneWindowStart } },
    });
    if (phoneCount >= OTP_PHONE_WINDOW_MAX) {
      throw new TooManyRequestsException({
        message: 'تعداد درخواست کد بیش از حد مجاز است. بعداً تلاش کنید.',
        retryAfterMs: OTP_PHONE_WINDOW_MS,
      });
    }

    if (context.ip) {
      const ipWindowStart = new Date(now - OTP_IP_WINDOW_MS);
      const ipCount = await this.prisma.otpRequest.count({
        where: { ip: context.ip, createdAt: { gte: ipWindowStart } },
      });
      if (ipCount >= OTP_IP_WINDOW_MAX) {
        throw new TooManyRequestsException({
          message: 'تعداد درخواست از این آدرس بیش از حد مجاز است.',
          retryAfterMs: OTP_IP_WINDOW_MS,
        });
      }
    }

    const code = generateOtpCode();
    const codeHash = hmacHex(this.appSecret, `${phone}:${code}`);

    await this.prisma.user.update({
      where: { phone },
      data: {
        otpCodeHash: codeHash,
        otpExpiresAt: new Date(now + OTP_TTL_MS),
        otpAttempts: 0,
        otpLastRequestedAt: new Date(now),
      },
    });

    await this.prisma.otpRequest.create({
      data: { phone, ip: context.ip, userId: context.userId ?? null },
    });

    await this.sender.send(phone, code, context.userId ?? null);

    return { resendAfterMs: OTP_RESEND_COOLDOWN_MS };
  }

  /**
   * Verifies a code for the phone. On success the stored code is cleared
   * (single use) and the user id is returned. Throws Unauthorized for
   * expired/unknown/incorrect codes — the same error either way, so the
   * endpoint does not reveal which phones are registered.
   */
  async verifyOtp(phone: string, code: string): Promise<{ userId: string }> {
    const user = await this.prisma.user.findUnique({
      where: { phone },
      select: {
        id: true,
        otpCodeHash: true,
        otpExpiresAt: true,
        otpAttempts: true,
      },
    });

    const invalid = new UnauthorizedException(
      'کد تأیید نامعتبر یا منقضی شده است.',
    );
    if (!user?.otpCodeHash || !user.otpExpiresAt) throw invalid;

    if (user.otpExpiresAt.getTime() <= Date.now()) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { otpCodeHash: null, otpExpiresAt: null },
      });
      throw invalid;
    }

    if (user.otpAttempts >= OTP_MAX_ATTEMPTS) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { otpCodeHash: null, otpExpiresAt: null, otpAttempts: 0 },
      });
      throw invalid;
    }

    const expected = hmacHex(this.appSecret, `${phone}:${code}`);
    if (!safeEqualStrings(expected, user.otpCodeHash)) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { otpAttempts: { increment: 1 } },
      });
      throw invalid;
    }

    // Correct code — consume it so it cannot be replayed.
    await this.prisma.user.update({
      where: { id: user.id },
      data: { otpCodeHash: null, otpExpiresAt: null, otpAttempts: 0 },
    });

    return { userId: user.id };
  }
}
