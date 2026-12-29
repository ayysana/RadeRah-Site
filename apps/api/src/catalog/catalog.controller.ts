import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser, type CurrentUser as CurrentUserType } from '../common/decorators/current-user.decorator.js';
import { OptionalSessionGuard } from '../common/security/optional-session.guard.js';
import { RolesGuard } from '../common/security/roles.guard.js';
import { SessionGuard } from '../common/security/session.guard.js';
import { CatalogService } from './catalog.service.js';
import { CreateReviewDto, QueryCoursesDto } from './dto/course.dto.js';

@Controller({ path: 'categories', version: '1' })
export class CategoriesController {
  constructor(private readonly catalog: CatalogService) {}

  @Get()
  async list() {
    return { categories: await this.catalog.listCategories() };
  }
}

@Controller({ path: 'courses', version: '1' })
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get()
  list(@Query() query: QueryCoursesDto) {
    return this.catalog.listPublicCourses(query);
  }

  @Get(':slug')
  @UseGuards(OptionalSessionGuard)
  detail(
    @Param('slug') slug: string,
    @CurrentUser() user?: CurrentUserType,
  ) {
    return this.catalog.getPublicCourse(slug, user?.id);
  }

  @Get(':slug/lessons/:lessonId')
  @UseGuards(OptionalSessionGuard)
  lesson(
    @Param('slug') slug: string,
    @Param('lessonId') lessonId: string,
    @CurrentUser() user?: CurrentUserType,
  ) {
    return this.catalog.getLessonAccess(slug, lessonId, user?.id);
  }

  @Post(':slug/reviews')
  @HttpCode(201)
  @UseGuards(SessionGuard, RolesGuard)
  review(
    @Param('slug') slug: string,
    @CurrentUser() user: CurrentUserType,
    @Body() dto: CreateReviewDto,
  ) {
    return this.catalog.createReview(slug, user.id, dto);
  }
}
