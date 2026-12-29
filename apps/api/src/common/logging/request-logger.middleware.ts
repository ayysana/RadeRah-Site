import { Logger } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { randomUUID } from 'node:crypto';

/**
 * Request id + access log. Logs method, path (without query string), status,
 * duration and client IP — never bodies, headers, cookies or query strings,
 * which may carry one-time codes, tokens or personal data.
 */
export const REQUEST_ID_HEADER = 'x-request-id';

export function createRequestLogger(json: boolean) {
  const logger = new Logger('Http');
  return (req: Request, res: Response, next: NextFunction): void => {
    const incoming = req.headers[REQUEST_ID_HEADER];
    const requestId = typeof incoming === 'string' && /^[A-Za-z0-9-]{8,64}$/.test(incoming)
      ? incoming
      : randomUUID();
    res.setHeader('X-Request-Id', requestId);
    (req as Request & { id: string }).id = requestId;

    const started = process.hrtime.bigint();
    res.on('finish', () => {
      const durationMs = Number(process.hrtime.bigint() - started) / 1_000_000;
      const fields = {
        requestId,
        method: req.method,
        path: req.path,
        status: res.statusCode,
        durationMs: Math.round(durationMs),
        ip: req.ip,
      };
      // Skip successful health probes to keep the log readable.
      if (req.path.startsWith('/api/v1/health') && res.statusCode < 400) return;
      const line = json ? JSON.stringify(fields) : `${fields.method} ${fields.path} ${fields.status} ${fields.durationMs}ms ip=${fields.ip} rid=${requestId}`;
      if (res.statusCode >= 500) logger.error(line, undefined, { fields });
      else if (res.statusCode >= 400) logger.warn(line);
      else logger.log(line);
    });
    next();
  };
}
