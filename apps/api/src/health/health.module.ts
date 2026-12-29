import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { HealthController } from './health.controller.js';
import { IntegrationsController } from './integrations.controller.js';
import { IntegrationsService } from './integrations.service.js';
import { HealthService } from './health.service.js';

@Module({
  imports: [PrismaModule],
  controllers: [HealthController, IntegrationsController],
  providers: [HealthService, IntegrationsService],
})
export class HealthModule {}
