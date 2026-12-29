import { Controller, Get, Param, Query } from '@nestjs/common';
import { ArticlesService } from './articles.service.js';
import { QueryArticlesDto } from './dto/content.dto.js';

@Controller({ path: 'articles', version: '1' })
export class ArticlesController {
  constructor(private readonly articles: ArticlesService) {}

  @Get()
  list(@Query() query: QueryArticlesDto) {
    return this.articles.listPublic(query);
  }

  @Get(':slug')
  detail(@Param('slug') slug: string) {
    return this.articles.getPublic(slug);
  }
}
