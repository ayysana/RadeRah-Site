import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '../config/env.validation.js';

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

@Injectable()
class NoopOtpSender implements OtpSender {
  async send(): Promise<void> {
    throw new ServiceUnavailableException('OTP delivery is not configured');
  }
}

/** Factory: picks the OTP delivery channel from configuration. */
export function otpSenderFactory(
  config: ConfigService<EnvironmentVariables, true>,
): OtpSender {
  return config.get('OTP_DELIVERY', { infer: true }) === 'console' &&
    config.get('NODE_ENV', { infer: true }) !== 'production'
    ? new ConsoleOtpSender()
    : new NoopOtpSender();
}
