import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '../config/env.validation.js';
import { generateToken, sha256Hex } from '../common/crypto.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** Cookie names issued with a session. */
export const SESSION_COOKIE = 'raderah_session';
export const CSRF_COOKIE = 'raderah_csrf';

export interface SessionContext {
  session: {
    id: string;
    userId: string;
    createdAt: Date;
    lastUsedAt: Date;
    expiresAt: Date;
    mfaVerified: boolean;
    mfaEnrollment: boolean;
  };
  user: {
    id: string;
    role: 'STUDENT' | 'EDITOR' | 'ADMIN' | 'SUPERADMIN';
    status: 'ACTIVE' | 'DISABLED';
    firstName: string | null;
    lastName: string | null;
    phone: string | null;
    email: string | null;
    totpEnabled: boolean;
    authVersion: number;
  };
}

/**
 * Server-side session management.
 *
 * - The token is 256 bits of crypto-random, sent to the client once as a
 *   cookie; only its SHA-256 hash is stored, so a database leak does not
 *   leak usable session tokens.
 * - Cookies are HttpOnly (never readable from JS), Secure in production,
 *   SameSite=Lax.
 * - Expiry is enforced server-side on every request (cookie Max-Age
 *   mirrors it for the browser), and sessions can be revoked at any time.
 */
@Injectable()
export class SessionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  private get ttlSeconds(): number {
    return (
      this.config.get('SESSION_TTL_HOURS', { infer: true }) * 60 * 60
    );
  }

  private get isProduction(): boolean {
    return (
      this.config.get('NODE_ENV', { infer: true }) === 'production'
    );
  }

  /**
   * Creates a session for the user and returns the raw token together
   * with the cookie options to apply when attaching it to a response.
   */
  async createSession(
    userId: string,
    context: { ip?: string; userAgent?: string; mfaVerified?: boolean; mfaEnrollment?: boolean; authVersion?: number } = {},
    client: Pick<PrismaService, 'session'> = this.prisma,
  ): Promise<{
    token: string;
    csrfToken: string;
    cookieOptions: {
      httpOnly: true;
      secure: boolean;
      sameSite: 'lax';
      priority: 'high';
      path: string;
      maxAge: number;
    };
  }> {
    const token = generateToken(32);
    const csrfToken = generateToken(32);
    const now = new Date();
    const ttlSeconds = context.mfaEnrollment ? 10 * 60 : this.ttlSeconds;
    const expiresAt = new Date(now.getTime() + ttlSeconds * 1000);

    await client.session.create({
      data: {
        tokenHash: sha256Hex(token),
        userId,
        expiresAt,
        ip: context.ip,
        userAgent: context.userAgent?.slice(0, 512),
        mfaVerified: context.mfaVerified ?? false,
        mfaEnrollment: context.mfaEnrollment ?? false,
        authVersion: context.authVersion ?? 0,
      },
    });

    return {
      token,
      csrfToken,
      cookieOptions: {
        httpOnly: true,
        secure: this.isProduction,
        sameSite: 'lax',
        priority: 'high',
        path: '/',
        maxAge: ttlSeconds,
      },
    };
  }

  /** Resolves and validates a raw session token; null when unusable. */
  async validateSession(token: string): Promise<SessionContext | null> {
    const tokenHash = sha256Hex(token);
    const session = await this.prisma.session.findUnique({
      where: { tokenHash },
      include: {
        user: {
          select: {
            id: true,
            role: true,
            status: true,
            firstName: true,
            lastName: true,
            phone: true,
            email: true,
            totpEnabled: true,
            authVersion: true,
          },
        },
      },
    });

    if (!session) return null;
    if (session.revokedAt) return null;
    if (session.expiresAt.getTime() <= Date.now()) return null;
    if (session.user.status === 'DISABLED') return null;
    if (session.authVersion !== session.user.authVersion) return null;

    // Sliding "last used" bookkeeping, written at most once a minute so
    // authenticated requests do not turn into a write on every call.
    if (Date.now() - session.lastUsedAt.getTime() > 60_000) {
      await this.prisma.session
        .update({
          where: { id: session.id },
          data: { lastUsedAt: new Date() },
        })
        .catch(() => undefined);
    }

    return {
      session: {
        id: session.id,
        userId: session.userId,
        createdAt: session.createdAt,
        lastUsedAt: session.lastUsedAt,
        expiresAt: session.expiresAt,
        mfaVerified: session.mfaVerified,
        mfaEnrollment: session.mfaEnrollment,
      },
      user: session.user,
    };
  }

  /** Revokes the session with the given id (idempotent). */
  async revokeSession(sessionId: string): Promise<void> {
    await this.prisma.session
      .updateMany({
        where: { id: sessionId, revokedAt: null },
        data: { revokedAt: new Date() },
      })
      .catch(() => undefined);
  }

  /** Revokes every active session of a user (password change, block...). */
  async revokeAllForUser(userId: string): Promise<void> {
    await this.prisma.session.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  /** Lists active sessions of a user (device/IP bookkeeping for the UI). */
  async listForUser(userId: string): Promise<
    Array<{
      id: string;
      createdAt: Date;
      lastUsedAt: Date;
      expiresAt: Date;
      ip: string | null;
      userAgent: string | null;
    }>
  > {
    const sessions = await this.prisma.session.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { lastUsedAt: 'desc' },
      select: {
        id: true,
        createdAt: true,
        lastUsedAt: true,
        expiresAt: true,
        ip: true,
        userAgent: true,
      },
    });
    return sessions;
  }
}
