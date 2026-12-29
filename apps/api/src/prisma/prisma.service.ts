import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';
import {
  DatabaseSslMode,
  EnvironmentVariables,
} from '../config/env.validation.js';
import { readFileSync } from 'node:fs';

/**
 * Prisma access layer.
 *
 * Prisma 7 connects through a driver adapter (@prisma/adapter-pg on top of
 * node-postgres). The connection is lazy: the client is created here but
 * only connects when the first query runs, so the API can boot (and report
 * readiness=down) even when the database is not reachable yet.
 */
@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);

  constructor(
    config: ConfigService<EnvironmentVariables, true>,
  ) {
    super({
      adapter: new PrismaPg({
        connectionString: config.get('DATABASE_URL', { infer: true }),
        ssl: resolveDatabaseSsl(config),
      }),
      log: ['warn', 'error'],
    });
  }

  onModuleInit(): void {
    // Deliberately no $connect() here — lazy connection keeps the API
    // bootable without a database (health/readiness reports per request).
    this.logger.log('Prisma client initialised (lazy connection)');
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}

/**
 * TLS settings for the PostgreSQL driver adapter:
 * - disable     → no TLS
 * - require     → TLS, server certificate not verified
 * - verify-full → TLS + CA verification from DATABASE_SSL_CA_FILE
 */
export function resolveDatabaseSsl(
  config: ConfigService<EnvironmentVariables, true>,
): boolean | { rejectUnauthorized: boolean; ca?: string } {
  const mode = config.get('DATABASE_SSL', { infer: true });
  if (mode === DatabaseSslMode.Disable) return false;
  if (mode === DatabaseSslMode.VerifyFull) {
    const caFile = config.get('DATABASE_SSL_CA_FILE', { infer: true });
    if (!caFile) throw new Error('DATABASE_SSL_CA_FILE is required for verify-full');
    return { rejectUnauthorized: true, ca: readFileSync(caFile, 'utf8') };
  }
  return { rejectUnauthorized: false };
}
