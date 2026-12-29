import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuditModule } from '../common/audit/audit.module.js';
import { NotificationsModule } from '../notifications/notification.module.js';
import { NotificationService } from '../notifications/notification.service.js';
import { AuthService } from './auth.service.js';
import { AuthController } from './auth.controller.js';
import { OtpService } from './otp.service.js';
import { OTP_SENDER, otpSenderFactory, type OtpSender } from './otp-sender.js';
import { SessionModule } from './session.module.js';

/**
 * Identity & authentication: student OTP login, staff password + TOTP
 * login with recovery codes, sessions, and the security audit trail.
 */
@Module({
  imports: [AuditModule, NotificationsModule, SessionModule],
  controllers: [AuthController],
  providers: [
    OtpService,
    AuthService,
    {
      provide: OTP_SENDER,
      useFactory: otpSenderFactory,
      inject: [ConfigService, NotificationService],
    },
  ],
  exports: [SessionModule],
})
export class AuthModule {}

export { type OtpSender };
