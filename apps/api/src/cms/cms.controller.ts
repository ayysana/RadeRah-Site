import { Controller, Get, Param, Query } from '@nestjs/common';
import { BannerPosition } from '../generated/prisma/enums.js';
import { CmsService } from './cms.service.js';

/** Public CMS reads: published pages and active banners. */
@Controller({ path: 'cms', version: '1' })
export class CmsController {
  constructor(private readonly cms: CmsService) {}

  /** Public: a published page rendered at /p/:slug. */
  @Get('pages/:slug')
  page(@Param('slug') slug: string) {
    return this.cms.publicPage(slug);
  }

  /** Public: active banners of one position (time-window aware). */
  @Get('banners')
  banners(@Query('position') position?: string) {
    const resolved =
      position === 'HOME_HERO'
        ? BannerPosition.HOME_HERO
        : BannerPosition.HOME_STRIP;
    return this.cms.publicBanners(resolved);
  }
}
