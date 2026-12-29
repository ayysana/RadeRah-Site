import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import { describeError, redact } from '../logging/redact.js';

/**
 * Last-resort error shaping: clients always receive a consistent JSON body
 * with a safe message; stack traces and internal details stay in the server
 * log. Validation errors (400) keep their field messages.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exceptions');

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<{ method?: string; path?: string; id?: string }>();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      const message =
        typeof body === 'string'
          ? body
          : Array.isArray((body as { message?: unknown }).message)
            ? ((body as { message: string[] }).message.join('؛ '))
            : String((body as { message?: string }).message ?? exception.message);
      const errorName = (body as { error?: string }).error ?? exception.name;
      if (status >= 500) {
        this.logger.error(
          `${request.method} ${request.path} → ${status} ${errorName}: ${message}`,
          exception.stack,
        );
      }
      // Keep intentional extra fields (e.g. `mfaRequired` for the login flow),
      // redacted so no handler can leak a secret through an error body.
      const extra =
        body && typeof body === 'object' && !Array.isArray(body)
          ? redact(Object.fromEntries(Object.entries(body as Record<string, unknown>).filter(([key]) => !['statusCode', 'message', 'error'].includes(key))))
          : {};
      response.status(status).json({ statusCode: status, message, error: errorName, ...extra });
      return;
    }

    // Unknown errors: log everything server-side, reveal nothing.
    const requestId = request.id ?? '';
    this.logger.error(
      `${request.method} ${request.path} → 500 rid=${requestId}: ${describeError(exception)}`,
      exception instanceof Error ? exception.stack : undefined,
    );
    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'خطای داخلی سرور؛ کمی بعد دوباره تلاش کن.',
      error: 'Internal Server Error',
      ...(requestId ? { requestId } : {}),
    });
  }
}
