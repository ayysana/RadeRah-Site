import { Logger, ServiceUnavailableException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '../config/env.validation.js';
import { otpSenderFactory } from './otp-sender.js';

describe('OTP delivery', () => {
  it('rejects requests when no delivery provider is configured', async () => {
    const config = {
      get: () => 'none',
    } as unknown as ConfigService<EnvironmentVariables, true>;

    await expect(otpSenderFactory(config).send('989123456789', '123456')).rejects.toThrow(
      ServiceUnavailableException,
    );
  });

  it('delivers to the console in development', async () => {
    const log = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const config = { get: (key: string) => key === 'OTP_DELIVERY' ? 'console' : 'development' } as unknown as ConfigService<EnvironmentVariables, true>;
    await otpSenderFactory(config).send('989123456789', '123456');
    expect(log).toHaveBeenCalledWith('OTP for +989123456789: 123456');
    log.mockRestore();
  });

  it('never logs codes in production even with a console configuration', async () => {
    const log = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const config = { get: (key: string) => key === 'OTP_DELIVERY' ? 'console' : 'production' } as unknown as ConfigService<EnvironmentVariables, true>;
    await expect(otpSenderFactory(config).send('989123456789', '123456')).rejects.toThrow(ServiceUnavailableException);
    expect(log).not.toHaveBeenCalled();
    log.mockRestore();
  });
});
