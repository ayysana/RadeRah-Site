import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { AuditModule } from '../common/audit/audit.module.js';
import { OptionalSessionGuard } from '../common/security/optional-session.guard.js';
import { CatalogAdminController } from './catalog-admin.controller.js';
import { CatalogController, CategoriesController } from './catalog.controller.js';
import { CatalogService } from './catalog.service.js';

@Module({
  imports: [AuditModule, AuthModule],
  controllers: [CategoriesController, CatalogController, CatalogAdminController],
  providers: [CatalogService, OptionalSessionGuard],
  exports: [CatalogService],
})
export class CatalogModule {}
