import { Module } from '@nestjs/common';
import { AuditModule } from '../common/audit/audit.module.js';
import { AdminModule } from '../admin/admin.module.js';
import { NotificationsModule } from '../notifications/notification.module.js';
import {
  ConsultationsController,
  ContactController,
  SupportRequestsAdminController,
} from './support-requests.controller.js';
import { SupportRequestsService } from './support-requests.service.js';

@Module({
  imports: [AuditModule, AdminModule, NotificationsModule],
  controllers: [ContactController, ConsultationsController, SupportRequestsAdminController],
  providers: [SupportRequestsService],
  exports: [SupportRequestsService],
})
export class SupportModule {}
