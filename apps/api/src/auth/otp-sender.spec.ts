import { Logger, ServiceUnavailableException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '../config/env.validation.js';
import { otpSenderFactory } from './otp-sender.js';
import { NotificationService } from '../notifications/notification.service.js';
import { NotificationStatus } from '../generated/prisma/enums.js';

const sendTransient = vi.fn();
const notifications = { sendTransient } as unknown as NotificationService;

describe('OTP delivery', () => {
  it('rejects requests when no delivery provider is configured', async () => {
    const config = {
      get: () => 'none',
    } as unknown as ConfigService<EnvironmentVariables, true>;

    await expect(otpSenderFactory(config, notifications).send('989123456789', '123456')).rejects.toThrow(
      ServiceUnavailableException,
    );
  });

  it('delivers to the console in development', async () => {
    const log = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const config = { get: (key: string) => key === 'OTP_DELIVERY' ? 'console' : 'development' } as unknown as ConfigService<EnvironmentVariables, true>;
    await otpSenderFactory(config, notifications).send('989123456789', '123456');
    expect(log).toHaveBeenCalledWith('OTP for +989123456789: 123456');
    log.mockRestore();
  });

  it('never logs codes in production even with a console configuration', async () => {
    const log = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const config = { get: (key: string) => key === 'OTP_DELIVERY' ? 'console' : 'production' } as unknown as ConfigService<EnvironmentVariables, true>;
    await expect(otpSenderFactory(config, notifications).send('989123456789', '123456')).rejects.toThrow(ServiceUnavailableException);
    expect(log).not.toHaveBeenCalled();
    log.mockRestore();
  });

  it('delivers through the SMS provider and never stores the code', async () => {
    sendTransient.mockResolvedValue({ status: NotificationStatus.SENT });
    const config = { get: (key: string) => key === 'OTP_DELIVERY' ? 'sms' : 'test' } as unknown as ConfigService<EnvironmentVariables, true>;
    await otpSenderFactory(config, notifications).send('989123456789', '654321', 'user-1');
    expect(sendTransient).toHaveBeenCalledWith(
      expect.objectContaining({ templateKey: 'auth.otp', phone: '989123456789', userId: 'user-1', variables: expect.objectContaining({ code: '654321' }) }),
    );
  });

  it('refuses the request when the provider rejects the message', async () => {
    sendTransient.mockResolvedValue({ status: NotificationStatus.FAILED, error: 'provider_down' });
    const config = { get: (key: string) => key === 'OTP_DELIVERY' ? 'sms' : 'test' } as unknown as ConfigService<EnvironmentVariables, true>;
    await expect(otpSenderFactory(config, notifications).send('989123456789', '654321')).rejects.toThrow(ServiceUnavailableException);
  });
});
