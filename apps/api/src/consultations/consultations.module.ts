import { Module } from '@nestjs/common';
import { AuditModule } from '../common/audit/audit.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { ConsultationsController } from './consultations.controller.js';
import { ConsultationsAdminController } from './consultations-admin.controller.js';
import { ConsultationsService } from './consultations.service.js';

@Module({
  imports: [AuditModule, PaymentsModule],
  controllers: [ConsultationsController, ConsultationsAdminController],
  providers: [ConsultationsService],
  exports: [ConsultationsService],
})
export class ConsultationsModule {}
