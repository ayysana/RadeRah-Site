import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EnvironmentVariables } from '../config/env.validation.js';
import { redactForLog } from '../common/logging/redact.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { StorageService } from '../storage/storage.service.js';

export interface LivenessResponse {
  status: 'ok';
  service: string;
  environment: string;
  uptimeSeconds: number;
  timestamp: string;
}

export interface ReadinessResponse {
  status: 'ok' | 'error';
  checks: {
    database: 'up' | 'down';
    storage: 'up' | 'down';
  };
  databaseLatencyMs: number | null;
  timestamp: string;
}

/**
 * Health checks:
 * - Liveness ("is the process able to serve at all") — no dependencies.
 * - Readiness ("are the dependencies usable") — verifies the database
 *   with a real `SELECT 1` round-trip through Prisma.
 */
@Injectable()
export class HealthService {
  private readonly logger = new Logger(HealthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
    private readonly storage: StorageService,
  ) {}

  async getLiveness(): Promise<LivenessResponse> {
    return {
      status: 'ok',
      service: 'raderah-api',
      environment: this.config.get('NODE_ENV', { infer: true }),
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    };
  }

  async getReadiness(): Promise<ReadinessResponse> {
    let database: 'up' | 'down' = 'down';
    let storage: 'up' | 'down' = 'down';
    let databaseLatencyMs: number | null = null;

    const startedAt = Date.now();
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      database = 'up';
      databaseLatencyMs = Date.now() - startedAt;
    } catch (error) {
      this.logger.error(
        `Database readiness check failed: ${redactForLog(error)}`,
      );
    }

    try {
      storage = (await this.storage.isReady()) ? 'up' : 'down';
      if (storage === 'down') {
        this.logger.warn('Storage readiness check failed: storage is not usable');
      }
    } catch (error) {
      this.logger.error(
        `Storage readiness check failed: ${redactForLog(error)}`,
      );
    }

    return {
      status: database === 'up' && storage === 'up' ? 'ok' : 'error',
      checks: { database, storage },
      databaseLatencyMs,
      timestamp: new Date().toISOString(),
    };
  }
}
