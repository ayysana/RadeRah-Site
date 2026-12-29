import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validateEnvironment } from './config/env.validation.js';
import { AdminModule } from './admin/admin.module.js';
import { AuthModule } from './auth/auth.module.js';
import { CatalogModule } from './catalog/catalog.module.js';
import { AuditModule } from './common/audit/audit.module.js';
import { ContentModule } from './content/content.module.js';
import { EnrollmentsModule } from './enrollments/enrollments.module.js';
import { HealthModule } from './health/health.module.js';
import { NotificationsModule } from './notifications/notification.module.js';
import { JobsModule } from './jobs/jobs.module.js';
import { SupportModule } from './support/support.module.js';
import { PaymentsModule } from './payments/payments.module.js';
import { ConsultationsModule } from './consultations/consultations.module.js';
import { SeminarsModule } from './seminars/seminars.module.js';
import { CmsModule } from './cms/cms.module.js';
import { SeoModule } from './seo/seo.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { SpotplayerModule } from './spotplayer/spotplayer.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env'],
      validate: validateEnvironment,
    }),
    PrismaModule,
    AuditModule,
    AuthModule,
    AdminModule,
    CatalogModule,
    EnrollmentsModule,
    ContentModule,
    SpotplayerModule,
    PaymentsModule,
    ConsultationsModule,
    SeminarsModule,
    CmsModule,
    SeoModule,
    NotificationsModule,
    JobsModule,
    SupportModule,
    HealthModule,
  ],
})
export class AppModule {}
