import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  CurrentUser,
  type CurrentUser as CurrentUserType,
} from '../common/decorators/current-user.decorator.js';
import { Roles } from '../common/security/roles.decorator.js';
import { RolesGuard } from '../common/security/roles.guard.js';
import { SessionGuard } from '../common/security/session.guard.js';
import { CmsPageStatus, Role } from '../generated/prisma/enums.js';
import { CmsService } from './cms.service.js';
import {
  CreateBannerDto,
  CreateDiscountDto,
  CreatePageDto,
  UpdateBannerDto,
  UpdateDiscountDto,
  UpdatePageDto,
} from './dto/cms.dto.js';

/** Staff management of CMS pages, banners and discount codes. */
@Controller({ path: 'admin', version: '1' })
@UseGuards(SessionGuard, RolesGuard)
@Roles(Role.ADMIN)
export class CmsAdminController {
  constructor(private readonly cms: CmsService) {}

  /* ------------------------------ pages ------------------------------ */

  @Get('cms/pages')
  pages(@Query() query: { status?: string; page?: number; limit?: number }) {
    return this.cms.listPages(query);
  }

  @Post('cms/pages')
  create(@Body() dto: CreatePageDto, @CurrentUser() actor: CurrentUserType) {
    return this.cms.createPage(dto, actor.id);
  }

  @Patch('cms/pages/:id')
  update(
    @Param('id') id: string,
    @Body() dto: UpdatePageDto,
    @CurrentUser() actor: CurrentUserType,
  ) {
    return this.cms.updatePage(id, dto, actor.id);
  }

  @Post('cms/pages/:id/publish')
  publish(@Param('id') id: string, @CurrentUser() actor: CurrentUserType) {
    return this.cms.setPageStatus(id, CmsPageStatus.PUBLISHED, actor.id);
  }

  @Post('cms/pages/:id/archive')
  archive(@Param('id') id: string, @CurrentUser() actor: CurrentUserType) {
    return this.cms.setPageStatus(id, CmsPageStatus.ARCHIVED, actor.id);
  }

  @Delete('cms/pages/:id')
  remove(@Param('id') id: string, @CurrentUser() actor: CurrentUserType) {
    return this.cms.deletePage(id, actor.id);
  }

  /* ------------------------------ banners ------------------------------ */

  @Get('banners')
  banners(@Query() query: { position?: string; page?: number; limit?: number }) {
    return this.cms.listBanners(query);
  }

  @Post('banners')
  createBanner(@Body() dto: CreateBannerDto, @CurrentUser() actor: CurrentUserType) {
    return this.cms.createBanner(dto, actor.id);
  }

  @Patch('banners/:id')
  updateBanner(
    @Param('id') id: string,
    @Body() dto: UpdateBannerDto,
    @CurrentUser() actor: CurrentUserType,
  ) {
    return this.cms.updateBanner(id, dto, actor.id);
  }

  @Delete('banners/:id')
  deleteBanner(@Param('id') id: string, @CurrentUser() actor: CurrentUserType) {
    return this.cms.deleteBanner(id, actor.id);
  }

  /* ------------------------------ discounts ------------------------------ */

  @Get('discounts')
  discounts(@Query() query: { page?: number; limit?: number }) {
    return this.cms.listDiscounts(query);
  }

  @Post('discounts')
  createDiscount(@Body() dto: CreateDiscountDto, @CurrentUser() actor: CurrentUserType) {
    return this.cms.createDiscount(dto, actor.id);
  }

  @Patch('discounts/:id')
  updateDiscount(
    @Param('id') id: string,
    @Body() dto: UpdateDiscountDto,
    @CurrentUser() actor: CurrentUserType,
  ) {
    return this.cms.updateDiscount(id, dto, actor.id);
  }

  @Delete('discounts/:id')
  deleteDiscount(@Param('id') id: string, @CurrentUser() actor: CurrentUserType) {
    return this.cms.deleteDiscount(id, actor.id);
  }
}
