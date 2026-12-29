import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import { EnvironmentVariables } from './config/env.validation.js';
import { JsonLogger } from './common/logging/json-logger.js';

async function bootstrap(): Promise<void> {
  // Production logs are JSON lines unless LOG_FORMAT=text is set explicitly.
  const jsonLogs = process.env.LOG_FORMAT === 'json' || (process.env.NODE_ENV === 'production' && process.env.LOG_FORMAT !== 'text');
  const app = await NestFactory.create(AppModule, jsonLogs ? { logger: new JsonLogger() } : {});
  const logger = new Logger('Bootstrap');
  configureApp(app);

  const config = app.get(ConfigService<EnvironmentVariables, true>);
  const port = config.get('PORT', { infer: true });

  await app.listen(port, '0.0.0.0');
  logger.log(`RadeRah API listening on http://localhost:${port}`);
}

await bootstrap();
