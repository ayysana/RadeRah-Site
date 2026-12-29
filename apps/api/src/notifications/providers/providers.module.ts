import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  EMAIL_PROVIDER_CLIENT,
  emailProviderFactory,
} from './email.provider.js';
import { SMS_PROVIDER_CLIENT, smsProviderFactory } from './sms.provider.js';

/**
 * Standalone provider wiring (SMS + email) with no dependency on AuthModule,
 * so both AuthModule (OTP delivery) and NotificationsModule can import it
 * without creating a circular module graph.
 */
@Module({
  providers: [
    {
      provide: SMS_PROVIDER_CLIENT,
      useFactory: smsProviderFactory,
      inject: [ConfigService],
    },
    {
      provide: EMAIL_PROVIDER_CLIENT,
      useFactory: emailProviderFactory,
      inject: [ConfigService],
    },
  ],
  exports: [SMS_PROVIDER_CLIENT, EMAIL_PROVIDER_CLIENT],
})
export class NotificationProvidersModule {}
