import { Module } from '@nestjs/common';
import { AuditModule } from '../common/audit/audit.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { SpotplayerModule } from '../spotplayer/spotplayer.module.js';
import { NotificationsModule } from '../notifications/notification.module.js';
import { AdminSettingsController, PublicSettingsController } from './admin-settings.controller.js';
import { AdminController } from './admin.controller.js';
import { AdminSettingsService } from './admin-settings.service.js';
import { AdminReportsService, AdminStatsService } from './admin-stats.service.js';
import { AdminUsersService } from './admin-users.service.js';

/**
 * Administration (Phase 6): dashboard statistics, student & staff
 * management, audit-log access and operator-editable system settings.
 */
@Module({
  imports: [AuditModule, AuthModule, SpotplayerModule, NotificationsModule],
  controllers: [AdminController, AdminSettingsController, PublicSettingsController],
  providers: [AdminStatsService, AdminReportsService, AdminUsersService, AdminSettingsService],
  exports: [AdminSettingsService],
})
export class AdminModule {}
