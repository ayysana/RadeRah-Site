import { Controller, Get, UseGuards } from '@nestjs/common';
import { Roles } from '../common/security/roles.decorator.js';
import { RolesGuard } from '../common/security/roles.guard.js';
import { SessionGuard } from '../common/security/session.guard.js';
import { Role } from '../generated/prisma/enums.js';
import { IntegrationsService } from './integrations.service.js';

/**
 * Phase 16: GET /admin/integrations — one snapshot of every external
 * provider: selected mode, credential presence and (where cheap) a live
 * connectivity probe. Read-only and safe to call before launch.
 */
@Controller({ path: 'admin/integrations', version: '1' })
@UseGuards(SessionGuard, RolesGuard)
@Roles(Role.ADMIN)
export class IntegrationsController {
  constructor(private readonly integrations: IntegrationsService) {}

  @Get()
  status() {
    return this.integrations.status();
  }
}
