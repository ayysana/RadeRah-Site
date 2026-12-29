import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '../config/env.validation.js';
import { NotificationService } from '../notifications/notification.service.js';
import { MaintenanceService } from './maintenance.service.js';

/**
 * In-process background worker. Runs on every API instance; the delivery
 * path is idempotent per row (status transitions), and the deployment is a
 * single API instance, so no distributed lock is required. Overlapping runs
 * are prevented in-process.
 */
@Injectable()
export class NotificationWorker implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(NotificationWorker.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly notifications: NotificationService,
    private readonly maintenance: MaintenanceService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.config.get('NOTIFICATION_WORKER', { infer: true })) {
      this.logger.log('Background worker disabled (NOTIFICATION_WORKER=false)');
      return;
    }
    const interval = this.config.get('NOTIFICATION_WORKER_INTERVAL_MS', { infer: true });
    this.timer = setInterval(() => void this.tick(), interval);
    this.timer.unref?.();
    this.logger.log(`Background worker started (every ${interval} ms)`);
  }

  async onModuleDestroy(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  isRunning(): boolean {
    return this.running;
  }

  /** One pass: deliver due notifications, then run maintenance sweeps. */
  async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const result = await this.notifications.dispatchDue();
      if (result.processed > 0) {
        this.logger.log(`Notifications: processed=${result.processed} sent=${result.sent} failed=${result.failed}`);
      }
      const swept = await this.maintenance.sweep();
      if (swept.expiredEnrollments + swept.expiredLicenses + swept.revokedLicenses > 0) {
        this.logger.log(`Maintenance: ${JSON.stringify(swept)}`);
      }
    } catch (error) {
      this.logger.error(`Worker tick failed: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      this.running = false;
    }
  }
}
