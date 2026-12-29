import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OtpDelivery, type EnvironmentVariables } from '../config/env.validation.js';
import { NotificationService } from '../notifications/notification.service.js';
import { NotificationStatus } from '../generated/prisma/enums.js';
import { faDigits } from '../common/jalali.js';

/**
 * Delivery channel for one-time passwords.
 *
 * - "sms"  — the configured SMS provider, rendered from the `auth.otp`
 *            template; the code is sent in memory and never stored.
 * - "console" — logs the code for LOCAL DEVELOPMENT ONLY (rejected in
 *            production by environment validation).
 * - "none" — delivery is refused, so student login cannot complete until a
 *            gateway is configured. Nothing is ever faked.
 */
export interface OtpSender {
  send(phone: string, code: string, userId?: string | null): Promise<void>;
}

export const OTP_SENDER = Symbol('OTP_SENDER');
const OTP_VALIDITY_MINUTES = 5;

@Injectable()
class ConsoleOtpSender implements OtpSender {
  private readonly logger = new Logger('OtpDelivery');

  async send(phone: string, code: string): Promise<void> {
    this.logger.log(`OTP for +${phone}: ${code}`);
  }
}

@Injectable()
class ProviderOtpSender implements OtpSender {
  private readonly logger = new Logger('OtpDelivery');

  constructor(private readonly notifications: NotificationService) {}

  async send(phone: string, code: string, userId: string | null = null): Promise<void> {
    const result = await this.notifications.sendTransient({
      templateKey: 'auth.otp',
      phone,
      userId,
      variables: { code, minutes: faDigits(OTP_VALIDITY_MINUTES) },
      entityType: 'otp',
    });
    if (result.status !== NotificationStatus.SENT) {
      this.logger.warn(`OTP delivery failed for +${phone}: ${result.error ?? 'unknown'}`);
      throw new ServiceUnavailableException(
        'ارسال پیامک ممکن نشد؛ چند لحظه بعد دوباره تلاش کن.',
      );
    }
  }
}

@Injectable()
class NoopOtpSender implements OtpSender {
  async send(): Promise<void> {
    throw new ServiceUnavailableException('OTP delivery is not configured');
  }
}

/** Factory: picks the OTP delivery channel from configuration. */
export function otpSenderFactory(
  config: ConfigService<EnvironmentVariables, true>,
  notifications: NotificationService,
): OtpSender {
  const channel = config.get('OTP_DELIVERY', { infer: true });
  if (channel === OtpDelivery.Sms) return new ProviderOtpSender(notifications);
  if (
    channel === OtpDelivery.Console &&
    config.get('NODE_ENV', { infer: true }) !== 'production'
  ) {
    return new ConsoleOtpSender();
  }
  return new NoopOtpSender();
}
