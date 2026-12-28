// class-transformer/class-validator decorators rely on the Reflect metadata
// polyfill. Imported here so the module also works outside the Nest
// bootstrap (unit tests, scripts) and not only via main.ts.
import 'reflect-metadata';
import { plainToInstance, Transform } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  validateSync,
} from 'class-validator';

export enum NodeEnvironment {
  Development = 'development',
  Production = 'production',
  Test = 'test',
}

/**
 * Splits a CORS_ORIGIN value into the list of origins the application uses.
 * Single source of truth shared by the boot-time validation and the CORS
 * setup (app.setup.ts), so a padded value like " * " can never bypass the
 * wildcard check yet still act as a wildcard at runtime.
 */
export function parseCorsOrigins(corsOrigin: string): string[] {
  return corsOrigin
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
}

/**
 * Expected environment variables for the API, validated at boot time.
 * The API refuses to start when the configuration is invalid (fail fast)
 * instead of failing later at runtime with cryptic errors.
 */
export class EnvironmentVariables {
  @IsEnum(NodeEnvironment)
  @IsOptional()
  NODE_ENV: NodeEnvironment = NodeEnvironment.Development;

  /**
   * API HTTP port (integer 1–65535). The web dev server occupies 3000, so the
   * API defaults to 4000. Explicitly transformed to a number — implicit
   * conversion relies on decorator metadata, which is not emitted by every
   * toolchain (e.g. vitest).
   */
  @IsInt()
  @Min(1)
  @Max(65535)
  @Transform(({ value }) => (value == null ? value : Number(value)))
  @IsOptional()
  PORT: number = 4000;

  /**
   * PostgreSQL connection string. Required — no silent defaults for
   * credentials, and only postgres:// / postgresql:// schemes are accepted.
   */
  @IsString()
  @IsNotEmpty()
  @Matches(/^postgres(ql)?:\/\//, {
    message:
      'DATABASE_URL must be a PostgreSQL connection string (postgres:// or postgresql://…)',
  })
  DATABASE_URL!: string;

  /**
   * Comma-separated list of allowed browser origins ("*" for development
   * only). Normalized (trimmed) before validation, and the application
   * consumes the same normalized value through parseCorsOrigins().
   */
  @IsString()
  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  CORS_ORIGIN: string = 'http://localhost:3000';
}

/**
 * Validation hook for ConfigModule.forRoot({ validate }).
 * Returns a typed, coerced configuration object.
 */
export function validateEnvironment(
  config: Record<string, unknown>,
): EnvironmentVariables {
  const validated = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: true,
  });
  const errors = validateSync(validated, { whitelist: true });

  if (errors.length > 0) {
    const details = errors.map((error) => `  - ${error.toString()}`).join('\n');
    throw new Error(`Environment variable validation failed:\n${details}`);
  }

  // CORS_ORIGIN must resolve to at least one usable origin — a blank or
  // comma-only value would silently disable cross-origin requests.
  const corsOrigins = parseCorsOrigins(validated.CORS_ORIGIN);
  if (corsOrigins.length === 0) {
    throw new Error(
      'Environment variable validation failed:\n' +
        '  - CORS_ORIGIN must list at least one origin (or be omitted to use ' +
        'the default).',
    );
  }

  // A wildcard CORS policy must not leak into production deployments. The
  // check runs on the normalized origin list, so "*", " * " and lists that
  // merely contain a (padded) wildcard entry are all rejected.
  if (
    validated.NODE_ENV === NodeEnvironment.Production &&
    corsOrigins.includes('*')
  ) {
    throw new Error(
      'Environment variable validation failed:\n' +
        '  - CORS_ORIGIN="*" is not allowed in production. ' +
        'List the allowed origins explicitly.',
    );
  }

  return validated;
}
