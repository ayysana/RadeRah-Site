import { Module } from '@nestjs/common';
import { AuditModule } from '../common/audit/audit.module.js';
import { NotificationsService } from './notifications.service.js';
import { NotificationProvidersModule } from './providers/providers.module.js';

/**
 * Notification delivery core. The admin endpoints live in
 * NotificationsAdminController, registered by AdminModule (which already
 * imports AuthModule for the session/RBAC guards) so this module never
 * depends on AuthModule and can be imported by it without a cycle.
 */
@Module({
  imports: [AuditModule, NotificationProvidersModule],
  providers: [NotificationsService],
  exports: [NotificationsService],
})
export class NotificationsModule {}
