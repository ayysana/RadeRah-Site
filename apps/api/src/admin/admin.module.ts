import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { AuditModule } from '../common/audit/audit.module.js';
import { NotificationsAdminController } from '../notifications/notifications-admin.controller.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { AdminController } from './admin.controller.js';
import { AdminService } from './admin.service.js';

@Module({
  imports: [AuditModule, AuthModule, NotificationsModule],
  controllers: [AdminController, NotificationsAdminController],
  providers: [AdminService],
  exports: [AdminService],
})
export class AdminModule {}
