import {
  Controller,
  Get,
  NotFoundException,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { ContentCategoriesService } from './content-categories.service.js';
import { StorageService } from '../storage/storage.service.js';
import { QueryContentCategoriesDto } from './dto/content.dto.js';
import { ContentCategoryKind } from '../generated/prisma/enums.js';

@Controller({ path: 'content', version: '1' })
export class ContentController {
  constructor(
    private readonly categories: ContentCategoriesService,
    private readonly storage: StorageService,
  ) {}

  /** Public, active content categories (articles and/or files). */
  @Get('categories')
  async listCategories(@Query() query: QueryContentCategoriesDto) {
    const kinds: ContentCategoryKind[] = query.kind
      ? [query.kind]
      : [ContentCategoryKind.ARTICLE, ContentCategoryKind.FILE];
    const groups = await Promise.all(
      kinds.map(async (kind) => ({
        kind,
        categories: await this.categories.list(kind, false),
      })),
    );
    return { groups };
  }

  /**
   * Serves uploaded article images. Local files are streamed from disk; S3
   * objects redirect to a short-lived presigned URL.
   */
  @Get('image')
  async image(@Query('key') key: string, @Res() res: Response): Promise<void> {
    if (!key) throw new NotFoundException('Image not found.');
    const resolved = await this.storage.resolveImage(key);
    if (!resolved) throw new NotFoundException('Image not found.');
    if (resolved.kind === 'redirect') {
      res.setHeader('Cache-Control', 'public, max-age=60');
      res.redirect(302, resolved.url);
      return;
    }
    res.setHeader('Content-Type', resolved.contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400, immutable');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.status(200).send(resolved.body);
  }
}
