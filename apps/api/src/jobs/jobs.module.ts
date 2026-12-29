import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notification.module.js';
import { SpotplayerModule } from '../spotplayer/spotplayer.module.js';
import { MaintenanceService } from './maintenance.service.js';
import { NotificationWorker } from './notification.worker.js';

/**
 * Background jobs: notification delivery with retries and periodic
 * maintenance sweeps. Kept separate from NotificationsModule so that module
 * stays free of dependencies on auth/SpotPlayer (which would form a cycle).
 */
@Module({
  imports: [NotificationsModule, SpotplayerModule],
  providers: [MaintenanceService, NotificationWorker],
  exports: [NotificationWorker, MaintenanceService],
})
export class JobsModule {}
