import { Logger } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { redactForLog } from './redact.js';

/**
 * Structured access log: method, path (without query string), status,
 * duration and client IP. Request bodies, cookies, headers and query
 * strings are never logged, so credentials and tokens cannot leak.
 */
export function createRequestLogMiddleware() {
  const logger = new Logger('Http');

  return (req: Request, res: Response, next: NextFunction): void => {
    const startedAt = process.hrtime.bigint();
    res.on('finish', () => {
      const rawPath = (req.originalUrl ?? req.url ?? '').split('?')[0];
      // Health probes are high-frequency and carry no useful signal.
      if (rawPath.startsWith('/api/v1/health')) return;

      const durationMs =
        Number(process.hrtime.bigint() - startedAt) / 1_000_000;
      const line = JSON.stringify({
        event: 'http_request',
        method: req.method,
        path: rawPath,
        status: res.statusCode,
        durationMs: Math.round(durationMs * 100) / 100,
        ip: redactForLog(req.ip ?? req.socket.remoteAddress ?? '-'),
      });
      if (res.statusCode >= 500) logger.error(line);
      else if (res.statusCode >= 400) logger.warn(line);
      else logger.log(line);
    });
    next();
  };
}
