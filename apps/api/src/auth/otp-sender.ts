import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '../config/env.validation.js';
import type { SmsProvider } from '../notifications/providers/sms.provider.js';

/**
 * Delivery channel for one-time passwords. The production deployment
 * must integrate a real SMS gateway; until then "none" (the default)
 * rejects delivery, so student login cannot complete until a gateway is
 * wired. The "console"
 * channel logs the code for local development.
 */
export interface OtpSender {
  send(phone: string, code: string): Promise<void>;
}

export const OTP_SENDER = Symbol('OTP_SENDER');

@Injectable()
class ConsoleOtpSender implements OtpSender {
  private readonly logger = new Logger('OtpDelivery');

  async send(phone: string, code: string): Promise<void> {
    this.logger.log(`OTP for +${phone}: ${code}`);
  }
}

/**
 * Delivers OTP codes through the configured SMS gateway (Kavenegar in
 * production). The code is sent directly to the provider and never stored
 * in the notifications delivery log.
 */
@Injectable()
class SmsOtpSender implements OtpSender {
  constructor(private readonly sms: SmsProvider) {}

  async send(phone: string, code: string): Promise<void> {
    try {
      await this.sms.send({
        phone,
        message: `کد تأیید رَدِ راه: ${code}`,
      });
    } catch {
      // Do not log the code or provider credentials.
      throw new ServiceUnavailableException(
        'ارسال پیامک تأیید در حال حاضر ممکن نیست؛ کمی بعد دوباره تلاش کن.',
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
  sms: SmsProvider,
): OtpSender {
  const delivery = config.get('OTP_DELIVERY', { infer: true });
  if (delivery === 'sms') return new SmsOtpSender(sms);
  if (
    delivery === 'console' &&
    config.get('NODE_ENV', { infer: true }) !== 'production'
  ) {
    return new ConsoleOtpSender();
  }
  return new NoopOtpSender();
}
