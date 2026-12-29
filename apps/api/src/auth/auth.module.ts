import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuditModule } from '../common/audit/audit.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { NotificationProvidersModule } from '../notifications/providers/providers.module.js';
import { SMS_PROVIDER_CLIENT } from '../notifications/providers/sms.provider.js';
import { AuthService } from './auth.service.js';
import { AuthController } from './auth.controller.js';
import { OtpService } from './otp.service.js';
import { OTP_SENDER, otpSenderFactory, type OtpSender } from './otp-sender.js';
import { SessionService } from './session.service.js';

/**
 * Identity & authentication: student OTP login, staff password + TOTP
 * login with recovery codes, sessions, and the security audit trail.
 */
@Module({
  imports: [AuditModule, NotificationProvidersModule, NotificationsModule],
  controllers: [AuthController],
  providers: [
    OtpService,
    SessionService,
    AuthService,
    {
      provide: OTP_SENDER,
      useFactory: otpSenderFactory,
      inject: [ConfigService, SMS_PROVIDER_CLIENT],
    },
  ],
  exports: [SessionService],
})
export class AuthModule {}

export { type OtpSender };
