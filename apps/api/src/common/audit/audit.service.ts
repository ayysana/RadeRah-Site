import { Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { AuthenticatedRequest } from '../security/roles.guard.js';
import { redact } from '../logging/redact.js';

/**
 * Append-only audit trail for security-relevant events. Failures are
 * logged but never break the request they are recording — losing an audit
 * row must not turn a successful login into an error for the user; the
 * error is still visible in server logs.
 */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  async record(
    action: string,
    options: {
      userId?: string | null;
      entityType?: string;
      entityId?: string;
      request?: AuthenticatedRequest;
      metadata?: Record<string, unknown>;
    } = {},
  ): Promise<void> {
    try {
      await this.prisma.auditLog.create({
        data: {
          action,
          userId: options.userId ?? null,
          entityType: options.entityType,
          entityId: options.entityId,
          ipAddress: options.request?.ip,
          userAgent: options.request?.headers?.['user-agent'],
          // Defensive: no handler can ever persist a credential in the audit trail.
          metadata: (options.metadata ? redact(options.metadata) : undefined) as Prisma.InputJsonValue | undefined,
        },
      });
    } catch (error) {
      this.logger.error(
        `Failed to write audit log for action=${action}: ${String(error)}`,
      );
    }
  }
}
