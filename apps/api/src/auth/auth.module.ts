import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuditModule } from '../common/audit/audit.module.js';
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
  imports: [AuditModule],
  controllers: [AuthController],
  providers: [
    OtpService,
    SessionService,
    AuthService,
    {
      provide: OTP_SENDER,
      useFactory: otpSenderFactory,
      inject: [ConfigService],
    },
  ],
  exports: [SessionService],
})
export class AuthModule {}

export { type OtpSender };
