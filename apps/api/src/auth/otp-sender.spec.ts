import { Logger, ServiceUnavailableException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '../config/env.validation.js';
import type { SmsProvider } from '../notifications/providers/sms.provider.js';
import { otpSenderFactory } from './otp-sender.js';

function fakeSms(): SmsProvider & { sent: Array<{ phone: string; message: string }> } {
  const sent: Array<{ phone: string; message: string }> = [];
  return {
    name: 'fake',
    configured: true,
    sent,
    async send(message) {
      sent.push({ phone: message.phone, message: message.message });
      return { providerMessageId: 'fake-1' };
    },
  };
}

describe('OTP delivery', () => {
  it('rejects requests when no delivery provider is configured', async () => {
    const config = {
      get: () => 'none',
    } as unknown as ConfigService<EnvironmentVariables, true>;

    await expect(otpSenderFactory(config, fakeSms()).send('989123456789', '123456')).rejects.toThrow(
      ServiceUnavailableException,
    );
  });

  it('delivers to the console in development', async () => {
    const log = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const config = { get: (key: string) => key === 'OTP_DELIVERY' ? 'console' : 'development' } as unknown as ConfigService<EnvironmentVariables, true>;
    await otpSenderFactory(config, fakeSms()).send('989123456789', '123456');
    expect(log).toHaveBeenCalledWith('OTP for +989123456789: 123456');
    log.mockRestore();
  });

  it('never logs codes in production even with a console configuration', async () => {
    const log = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const config = { get: (key: string) => key === 'OTP_DELIVERY' ? 'console' : 'production' } as unknown as ConfigService<EnvironmentVariables, true>;
    await expect(otpSenderFactory(config, fakeSms()).send('989123456789', '123456')).rejects.toThrow(ServiceUnavailableException);
    expect(log).not.toHaveBeenCalled();
    log.mockRestore();
  });

  it('delivers OTP codes through the SMS provider when OTP_DELIVERY=sms', async () => {
    const sms = fakeSms();
    const config = { get: (key: string) => key === 'OTP_DELIVERY' ? 'sms' : 'production' } as unknown as ConfigService<EnvironmentVariables, true>;
    await otpSenderFactory(config, sms).send('989123456789', '654321');
    expect(sms.sent).toEqual([{ phone: '989123456789', message: 'کد تأیید رَدِ راه: 654321' }]);
  });

  it('turns provider failures into a 503 without leaking the code', async () => {
    const sms: SmsProvider = {
      name: 'fake',
      configured: true,
      async send() {
        throw new Error('gateway down');
      },
    };
    const config = { get: (key: string) => key === 'OTP_DELIVERY' ? 'sms' : 'production' } as unknown as ConfigService<EnvironmentVariables, true>;
    await expect(otpSenderFactory(config, sms).send('989123456789', '654321')).rejects.toThrow(
      ServiceUnavailableException,
    );
  });
});
