import { Module } from '@nestjs/common';
import { AuditModule } from '../common/audit/audit.module.js';
import { OptionalSessionGuard } from '../common/security/optional-session.guard.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { SeminarsController } from './seminars.controller.js';
import { SeminarsAdminController } from './seminars-admin.controller.js';
import { SeminarsService } from './seminars.service.js';

@Module({
  imports: [AuditModule, PaymentsModule],
  controllers: [SeminarsController, SeminarsAdminController],
  providers: [SeminarsService, OptionalSessionGuard],
  exports: [SeminarsService],
})
export class SeminarsModule {}
