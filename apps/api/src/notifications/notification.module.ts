import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuditModule } from '../common/audit/audit.module.js';
import { NotificationAdminController } from './notification.controller.js';
import { NotificationService } from './notification.service.js';
import { EMAIL_PROVIDER, emailProviderFactory } from './providers/email.provider.js';
import { SMS_PROVIDER, smsProviderFactory } from './providers/sms.provider.js';

/**
 * Notifications (Phase 7): Persian templates, transactional outbox, SMS /
 * e-mail providers with retries, background worker and maintenance sweeps.
 */
@Module({
  imports: [AuditModule],
  controllers: [NotificationAdminController],
  providers: [
    NotificationService,
    { provide: SMS_PROVIDER, useFactory: smsProviderFactory, inject: [ConfigService] },
    { provide: EMAIL_PROVIDER, useFactory: emailProviderFactory, inject: [ConfigService] },
  ],
  exports: [NotificationService, SMS_PROVIDER, EMAIL_PROVIDER],
})
export class NotificationsModule {}
