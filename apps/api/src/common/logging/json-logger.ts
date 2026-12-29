import type { ConsoleLoggerOptions } from '@nestjs/common';
import { ConsoleLogger } from '@nestjs/common';
import { redact } from './redact.js';

/**
 * One JSON object per log line (stdout for log/info, stderr for warn+).
 * Used in production so a log shipper can index fields. Messages are
 * strings built by the application; structured context is redacted before
 * serialisation.
 */
export class JsonLogger extends ConsoleLogger {
  constructor(options: ConsoleLoggerOptions = {}) {
    super('RadeRah', options);
  }

  private write(level: string, message: unknown, stack?: string, context?: string): void {
    const line = JSON.stringify(
      redact({
        level,
        time: new Date().toISOString(),
        context: context ?? this.context,
        message: typeof message === 'string' ? message : describe(message),
        ...(stack ? { stack } : {}),
      }),
    );
    if (level === 'error' || level === 'warn' || level === 'fatal') process.stderr.write(`${line}\n`);
    else process.stdout.write(`${line}\n`);
  }

  override log(message: unknown, context?: string): void { this.write('info', message, undefined, context); }
  info(message: unknown, context?: string): void { this.write('info', message, undefined, context); }
  override warn(message: unknown, stack?: string, context?: string): void { this.write('warn', message, stack, context); }
  override error(message: unknown, stack?: string, context?: string): void { this.write('error', message, stack, context); }
  override debug(message: unknown, context?: string): void { this.write('debug', message, undefined, context); }
  override fatal(message: unknown, stack?: string, context?: string): void { this.write('fatal', message, stack, context); }
  override verbose(message: unknown, context?: string): void { this.write('verbose', message, undefined, context); }
}

function describe(message: unknown): string {
  if (typeof message === 'string') return message;
  if (message instanceof Error) return message.message;
  try {
    return JSON.stringify(message);
  } catch {
    return String(message);
  }
}
