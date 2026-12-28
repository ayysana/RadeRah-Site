import { Global, Module } from '@nestjs/common';
import { AuditService } from './audit.service.js';

/** Global audit module — security-relevant events are recorded from
 *  every feature module without importing this module again. */
@Global()
@Module({
  providers: [AuditService],
  exports: [AuditService],
})
export class AuditModule {}
