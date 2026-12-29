import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { redactForLog } from '../logging/redact.js';

interface MappedError {
  status: number;
  body: Record<string, unknown>;
}

function prismaErrorCode(error: unknown): string | null {
  if (typeof error !== 'object' || error === null) return null;
  const code = (error as { code?: unknown }).code;
  const name = (error as { name?: unknown }).name;
  if (
    typeof code === 'string' &&
    /^P\d{4}$/.test(code) &&
    typeof name === 'string' &&
    name.includes('Prisma')
  ) {
    return code;
  }
  return null;
}

/**
 * Nest's Express adapter converts body-parser failures into HttpExceptions
 * that keep the original error as `cause` (the parser message itself is
 * English and can be noisy). Map those to stable Persian responses.
 */
function mapParserCause(cause: unknown): MappedError | null {
  if (typeof cause !== 'object' || cause === null) return null;
  const type = (cause as { type?: unknown }).type;
  if (typeof type !== 'string') return null;
  if (type.startsWith('entity.parse')) {
    return {
      status: 400,
      body: {
        statusCode: 400,
        message: 'بدنهٔ درخواست معتبر نیست.',
        error: 'Bad Request',
      },
    };
  }
  if (type === 'entity.too.large') {
    return {
      status: 413,
      body: {
        statusCode: 413,
        message: 'حجم درخواست بیش از حد مجاز است.',
        error: 'Payload Too Large',
      },
    };
  }
  return null;
}

/**
 * Global exception filter.
 *
 * - `HttpException`s keep their status and structured body (including
 *   extra fields like `mfaRequired` or `retryAfterMs` that clients rely on).
 * - Known Prisma and body-parser errors map to safe 4xx responses.
 * - Anything else becomes a generic 500 with a Persian message — stack
 *   traces, SQL, file paths and internal details never reach the client.
 * - Server-side logs are redacted (no connection strings, tokens, keys or
 *   phone numbers).
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exceptions');

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const parserMapped = mapParserCause(
        (exception as { cause?: unknown }).cause,
      );
      if (parserMapped) {
        response.status(parserMapped.status).json(parserMapped.body);
        return;
      }
      const body = this.normalizeHttpException(exception, status);
      if (status >= 500) this.logServerError(exception, request, status);
      response.status(status).json(body);
      return;
    }

    const mapped = this.mapKnownError(exception);
    if (mapped) {
      response.status(mapped.status).json(mapped.body);
      return;
    }

    this.logServerError(exception, request, HttpStatus.INTERNAL_SERVER_ERROR);
    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'خطای داخلی سرور؛ لطفاً دوباره تلاش کن.',
      error: 'Internal Server Error',
    });
  }

  private normalizeHttpException(
    exception: HttpException,
    status: number,
  ): Record<string, unknown> {
    const payload = exception.getResponse();
    if (typeof payload === 'string') {
      return { statusCode: status, message: payload };
    }
    if (typeof payload === 'object' && payload !== null) {
      return { statusCode: status, ...(payload as Record<string, unknown>) };
    }
    return { statusCode: status, message: exception.message };
  }

  private mapKnownError(exception: unknown): MappedError | null {
    if (typeof exception === 'object' && exception !== null) {
      const parserMapped = mapParserCause(exception);
      if (parserMapped) return parserMapped;
      const type = (exception as { type?: unknown }).type;
      const status = (exception as { status?: unknown }).status;
      if (
        exception instanceof SyntaxError &&
        status === 400 &&
        typeof type === 'string' &&
        type.startsWith('entity.parse')
      ) {
        return {
          status: 400,
          body: {
            statusCode: 400,
            message: 'بدنهٔ درخواست معتبر نیست.',
            error: 'Bad Request',
          },
        };
      }
      if (type === 'entity.too.large') {
        return {
          status: 413,
          body: {
            statusCode: 413,
            message: 'حجم درخواست بیش از حد مجاز است.',
            error: 'Payload Too Large',
          },
        };
      }
    }

    const code = prismaErrorCode(exception);
    if (!code) return null;
    switch (code) {
      case 'P2002':
        return {
          status: 409,
          body: {
            statusCode: 409,
            message: 'این مقدار قبلاً ثبت شده است.',
            error: 'Conflict',
          },
        };
      case 'P2025':
        return {
          status: 404,
          body: {
            statusCode: 404,
            message: 'مورد درخواستی یافت نشد.',
            error: 'Not Found',
          },
        };
      case 'P2003':
      case 'P2014':
        return {
          status: 409,
          body: {
            statusCode: 409,
            message: 'این عملیات به دلیل ارتباط با داده‌های دیگر ممکن نیست.',
            error: 'Conflict',
          },
        };
      default:
        return null;
    }
  }

  private logServerError(
    exception: unknown,
    request: Request,
    status: number,
  ): void {
    const path = (request.originalUrl ?? request.url ?? '').split('?')[0];
    const detail = redactForLog(exception);
    const isProduction = process.env.NODE_ENV === 'production';
    const stack =
      !isProduction && exception instanceof Error && exception.stack
        ? ` | ${redactForLog(exception.stack)}`
        : '';
    this.logger.error(
      `${request.method} ${path} -> ${status}: ${detail}${stack}`,
    );
  }
}
