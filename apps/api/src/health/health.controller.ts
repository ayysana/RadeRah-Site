import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import type { Response } from 'express';
import { HealthService } from './health.service.js';
import type { LivenessResponse, ReadinessResponse } from './health.service.js';

@Controller({ path: 'health', version: '1' })
export class HealthController {
  constructor(private readonly health: HealthService) {}

  /** Liveness probe — process is up, no dependencies checked. */
  @Get()
  async getLiveness(): Promise<LivenessResponse> {
    return this.health.getLiveness();
  }

  /** Readiness probe — 200 when the database answers, 503 otherwise. */
  @Get('ready')
  async getReadiness(
    @Res({ passthrough: true }) res: Response,
  ): Promise<ReadinessResponse> {
    const report = await this.health.getReadiness();
    if (report.status !== 'ok') {
      res.status(HttpStatus.SERVICE_UNAVAILABLE);
    }
    return report;
  }
}
