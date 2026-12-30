import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  CurrentUser,
  type CurrentUser as CurrentUserType,
} from '../common/decorators/current-user.decorator.js';
import { Roles } from '../common/security/roles.decorator.js';
import { RolesGuard } from '../common/security/roles.guard.js';
import { SessionGuard } from '../common/security/session.guard.js';
import { Role, ContentStatus } from '../generated/prisma/enums.js';
import type { UploadedFileLike } from '../common/file-signature.js';
import { ArticlesService } from './articles.service.js';
import { ArticleZipService } from './article-zip.service.js';
import { ContentCategoriesService } from './content-categories.service.js';
import { FilesService } from './files.service.js';
import {
  CreateArticleDto,
  CreateContentCategoryDto,
  CreateFileDto,
  QueryAdminArticlesDto,
  QueryAdminFilesDto,
  QueryContentCategoriesDto,
  UpdateArticleDto,
  UpdateContentCategoryDto,
  UpdateFileDto,
} from './dto/content.dto.js';

const MAX_UPLOAD_BYTES = 200 * 1024 * 1024;
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;

@Controller({ path: 'admin/files', version: '1' })
@UseGuards(SessionGuard, RolesGuard)
@Roles(Role.EDITOR)
export class FilesAdminController {
  constructor(private readonly files: FilesService) {}

  @Get()
  list(@Query() query: QueryAdminFilesDto) {
    return this.files.adminList(query);
  }

  @Get(':id')
  detail(@Param('id') id: string) {
    return this.files.adminGet(id);
  }

  @Post()
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
    }),
  )
  upload(
    @UploadedFile() file: UploadedFileLike,
    @Body() dto: CreateFileDto,
    @CurrentUser() user: CurrentUserType,
  ) {
    return this.files.adminUpload(file, dto, user.id);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateFileDto,
    @CurrentUser() user: CurrentUserType,
  ) {
    return this.files.adminUpdate(id, dto, user.id);
  }

  @Post(':id/publish')
  @HttpCode(200)
  publish(@Param('id') id: string, @CurrentUser() user: CurrentUserType) {
    return this.files.adminSetStatus(id, ContentStatus.PUBLISHED, user.id);
  }

  @Post(':id/archive')
  @HttpCode(200)
  archive(@Param('id') id: string, @CurrentUser() user: CurrentUserType) {
    return this.files.adminSetStatus(id, ContentStatus.ARCHIVED, user.id);
  }

  @Delete(':id')
  @Roles(Role.ADMIN)
  remove(@Param('id') id: string, @CurrentUser() user: CurrentUserType) {
    return this.files.adminDelete(id, user.id);
  }
}

@Controller({ path: 'admin/articles', version: '1' })
@UseGuards(SessionGuard, RolesGuard)
@Roles(Role.EDITOR)
export class ArticlesAdminController {
  constructor(private readonly articles: ArticlesService, private readonly articleZip: ArticleZipService) {}

  @Get()
  list(@Query() query: QueryAdminArticlesDto) {
    return this.articles.adminList(query);
  }

  @Get(':id')
  detail(@Param('id') id: string) {
    return this.articles.adminGet(id);
  }

  @Post()
  create(
    @Body() dto: CreateArticleDto,
    @CurrentUser() user: CurrentUserType,
  ) {
    return this.articles.adminCreate(dto, user.id);
  }

  @Post('import-zip')
  @Roles(Role.ADMIN)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 25 * 1024 * 1024, files: 1 } }))
  importZip(@UploadedFile() file: UploadedFileLike, @CurrentUser() user: CurrentUserType) {
    return this.articleZip.import(file, user.id);
  }

  @Post(':id/import-zip')
  @Roles(Role.ADMIN)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 25 * 1024 * 1024, files: 1 } }))
  replaceFromZip(@Param('id') id: string, @UploadedFile() file: UploadedFileLike, @CurrentUser() user: CurrentUserType) {
    return this.articleZip.import(file, user.id, id);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateArticleDto,
    @CurrentUser() user: CurrentUserType,
  ) {
    return this.articles.adminUpdate(id, dto, user.id);
  }

  @Post(':id/publish')
  @HttpCode(200)
  publish(@Param('id') id: string, @CurrentUser() user: CurrentUserType) {
    return this.articles.adminSetStatus(id, ContentStatus.PUBLISHED, user.id);
  }

  @Post(':id/archive')
  @HttpCode(200)
  archive(@Param('id') id: string, @CurrentUser() user: CurrentUserType) {
    return this.articles.adminSetStatus(id, ContentStatus.ARCHIVED, user.id);
  }

  @Delete(':id')
  @Roles(Role.ADMIN)
  remove(@Param('id') id: string, @CurrentUser() user: CurrentUserType) {
    return this.articles.adminDelete(id, user.id);
  }

  @Post('images')
  @UseInterceptors(
    FileInterceptor('image', {
      limits: { fileSize: MAX_IMAGE_BYTES, files: 1 },
    }),
  )
  uploadImage(
    @UploadedFile() file: UploadedFileLike,
    @CurrentUser() user: CurrentUserType,
  ) {
    return this.articles.uploadImage(file, user.id);
  }
}

@Controller({ path: 'admin/content', version: '1' })
@UseGuards(SessionGuard, RolesGuard)
@Roles(Role.EDITOR)
export class ContentCategoriesAdminController {
  constructor(private readonly categories: ContentCategoriesService) {}

  @Get('categories')
  async list(@Query() query: QueryContentCategoriesDto) {
    if (query.kind) {
      return {
        categories: await this.categories.list(query.kind, true),
      };
    }
    const [articles, files] = await Promise.all([
      this.categories.list('ARTICLE', true),
      this.categories.list('FILE', true),
    ]);
    return {
      groups: [
        { kind: 'ARTICLE', categories: articles },
        { kind: 'FILE', categories: files },
      ],
    };
  }

  @Post('categories')
  create(
    @Body() dto: CreateContentCategoryDto,
    @CurrentUser() user: CurrentUserType,
  ) {
    return this.categories.create(dto, user.id);
  }

  @Patch('categories/:id')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateContentCategoryDto,
    @CurrentUser() user: CurrentUserType,
  ) {
    return this.categories.update(id, dto, user.id);
  }

  @Delete('categories/:id')
  @Roles(Role.ADMIN)
  remove(@Param('id') id: string, @CurrentUser() user: CurrentUserType) {
    return this.categories.remove(id, user.id);
  }
}
