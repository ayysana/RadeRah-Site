import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validateEnvironment } from './config/env.validation.js';
import { AuthModule } from './auth/auth.module.js';
import { AuditModule } from './common/audit/audit.module.js';
import { HealthModule } from './health/health.module.js';
import { PrismaModule } from './prisma/prisma.module.js';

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
    HealthModule,
  ],
})
export class AppModule {}
