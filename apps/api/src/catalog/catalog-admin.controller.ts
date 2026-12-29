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
  UseGuards,
} from '@nestjs/common';
import { CurrentUser, type CurrentUser as CurrentUserType } from '../common/decorators/current-user.decorator.js';
import { Roles } from '../common/security/roles.decorator.js';
import { RolesGuard } from '../common/security/roles.guard.js';
import { SessionGuard } from '../common/security/session.guard.js';
import { Role } from '../generated/prisma/enums.js';
import { CatalogService } from './catalog.service.js';
import { CreateCourseDto, QueryCoursesDto, UpdateCourseDto } from './dto/course.dto.js';
import { CreateCategoryDto, UpdateCategoryDto } from './dto/category.dto.js';
import { CreateInstructorDto, UpdateInstructorDto } from './dto/instructor.dto.js';
import { IsBoolean } from 'class-validator';

class ModerateReviewDto {
  @IsBoolean()
  approved!: boolean;
}

@Controller({ path: 'admin', version: '1' })
@UseGuards(SessionGuard, RolesGuard)
export class CatalogAdminController {
  constructor(private readonly catalog: CatalogService) {}

  /* ------------------------------ categories ------------------------------ */

  @Get('categories')
  @Roles(Role.ADMIN)
  async categories() {
    return { categories: await this.catalog.listCategories({ includeInactive: true }) };
  }

  @Post('categories')
  @Roles(Role.ADMIN)
  createCategory(
    @Body() dto: CreateCategoryDto,
    @CurrentUser() user: CurrentUserType,
  ) {
    return this.catalog.createCategory(dto, user.id);
  }

  @Patch('categories/:id')
  @Roles(Role.ADMIN)
  updateCategory(
    @Param('id') id: string,
    @Body() dto: UpdateCategoryDto,
    @CurrentUser() user: CurrentUserType,
  ) {
    return this.catalog.updateCategory(id, dto, user.id);
  }

  @Delete('categories/:id')
  @Roles(Role.ADMIN)
  deleteCategory(
    @Param('id') id: string,
    @CurrentUser() user: CurrentUserType,
  ) {
    return this.catalog.deleteCategory(id, user.id);
  }

  /* ------------------------------ instructors ------------------------------ */

  @Get('instructors')
  @Roles(Role.EDITOR)
  instructors() {
    return this.catalog.listInstructors();
  }

  @Post('instructors')
  @Roles(Role.EDITOR)
  createInstructor(
    @Body() dto: CreateInstructorDto,
    @CurrentUser() user: CurrentUserType,
  ) {
    return this.catalog.createInstructor(dto, user.id);
  }

  @Patch('instructors/:id')
  @Roles(Role.EDITOR)
  updateInstructor(
    @Param('id') id: string,
    @Body() dto: UpdateInstructorDto,
    @CurrentUser() user: CurrentUserType,
  ) {
    return this.catalog.updateInstructor(id, dto, user.id);
  }

  @Delete('instructors/:id')
  @Roles(Role.ADMIN)
  deleteInstructor(
    @Param('id') id: string,
    @CurrentUser() user: CurrentUserType,
  ) {
    return this.catalog.deleteInstructor(id, user.id);
  }

  /* ------------------------------ courses ------------------------------ */

  @Get('courses')
  @Roles(Role.EDITOR)
  listCourses(@Query() query: QueryCoursesDto) {
    return this.catalog.listAdminCourses(query);
  }

  @Get('courses/:id')
  @Roles(Role.EDITOR)
  getCourse(@Param('id') id: string) {
    return this.catalog.getAdminCourse(id);
  }

  @Post('courses')
  @Roles(Role.EDITOR)
  createCourse(
    @Body() dto: CreateCourseDto,
    @CurrentUser() user: CurrentUserType,
  ) {
    return this.catalog.createCourse(dto, user.id);
  }

  @Patch('courses/:id')
  @Roles(Role.EDITOR)
  updateCourse(
    @Param('id') id: string,
    @Body() dto: UpdateCourseDto,
    @CurrentUser() user: CurrentUserType,
  ) {
    return this.catalog.updateCourse(id, dto, user.id);
  }

  @Post('courses/:id/publish')
  @HttpCode(200)
  @Roles(Role.EDITOR)
  publishCourse(
    @Param('id') id: string,
    @CurrentUser() user: CurrentUserType,
  ) {
    return this.catalog.setCourseStatus(id, 'PUBLISHED', user.id);
  }

  @Post('courses/:id/archive')
  @HttpCode(200)
  @Roles(Role.EDITOR)
  archiveCourse(
    @Param('id') id: string,
    @CurrentUser() user: CurrentUserType,
  ) {
    return this.catalog.setCourseStatus(id, 'ARCHIVED', user.id);
  }

  @Delete('courses/:id')
  @Roles(Role.ADMIN)
  deleteCourse(
    @Param('id') id: string,
    @CurrentUser() user: CurrentUserType,
  ) {
    return this.catalog.deleteCourse(id, user.id);
  }

  /* ------------------------------ reviews ------------------------------ */

  @Get('reviews')
  @Roles(Role.EDITOR)
  reviews(@Query('page') page?: number, @Query('limit') limit?: number) {
    return this.catalog.listAdminReviews(
      page ? Number(page) : undefined,
      limit ? Number(limit) : undefined,
    );
  }

  @Patch('reviews/:id')
  @Roles(Role.EDITOR)
  moderateReview(
    @Param('id') id: string,
    @Body() dto: ModerateReviewDto,
    @CurrentUser() user: CurrentUserType,
  ) {
    return this.catalog.moderateReview(id, dto.approved, user.id);
  }
}
