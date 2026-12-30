import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { AuditModule } from '../common/audit/audit.module.js';
import { OptionalSessionGuard } from '../common/security/optional-session.guard.js';
import { StorageModule } from '../storage/storage.module.js';
import { ArticlesController } from './articles.controller.js';
import { ArticlesService } from './articles.service.js';
import { ArticleZipService } from './article-zip.service.js';
import { ContentCategoriesService } from './content-categories.service.js';
import {
  ArticlesAdminController,
  ContentCategoriesAdminController,
  FilesAdminController,
} from './content-admin.controller.js';
import { ContentController } from './content.controller.js';
import { FilesController } from './files.controller.js';
import { FilesService } from './files.service.js';

@Module({
  imports: [AuditModule, AuthModule, StorageModule],
  controllers: [
    ContentController,
    FilesController,
    ArticlesController,
    FilesAdminController,
    ArticlesAdminController,
    ContentCategoriesAdminController,
  ],
  providers: [
    ContentCategoriesService,
    FilesService,
    ArticlesService,
    ArticleZipService,
    OptionalSessionGuard,
  ],
  exports: [FilesService, ArticlesService, ContentCategoriesService],
})
export class ContentModule {}
