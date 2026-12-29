import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { SeoController } from './seo.controller.js';

/** Public search-engine endpoints (robots.txt + sitemap.xml). */
@Module({
  imports: [PrismaModule],
  controllers: [SeoController],
})
export class SeoModule {}
