import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EnvironmentVariables } from '../config/env.validation.js';
import { PrismaService } from '../prisma/prisma.service.js';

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
  };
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

    try {
      await this.prisma.$queryRaw`SELECT 1`;
      database = 'up';
    } catch (error) {
      this.logger.error(
        `Database readiness check failed: ${(error as Error).message}`,
      );
    }

    return {
      status: database === 'up' ? 'ok' : 'error',
      checks: { database },
      timestamp: new Date().toISOString(),
    };
  }
}
