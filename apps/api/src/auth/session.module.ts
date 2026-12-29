import { Global, Module } from '@nestjs/common';
import { SessionService } from './session.service.js';

/**
 * Server-side session validation, available globally so that
 * SessionGuard can be used from any module without importing AuthModule
 * (which would create dependency cycles with notifications/jobs).
 */
@Global()
@Module({
  providers: [SessionService],
  exports: [SessionService],
})
export class SessionModule {}
