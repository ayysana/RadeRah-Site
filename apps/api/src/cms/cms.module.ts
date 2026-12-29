import { Module } from '@nestjs/common';
import { AuditModule } from '../common/audit/audit.module.js';
import { CmsAdminController } from './cms-admin.controller.js';
import { CmsController } from './cms.controller.js';
import { CmsService } from './cms.service.js';

@Module({
  imports: [AuditModule],
  controllers: [CmsController, CmsAdminController],
  providers: [CmsService],
  exports: [CmsService],
})
export class CmsModule {}
