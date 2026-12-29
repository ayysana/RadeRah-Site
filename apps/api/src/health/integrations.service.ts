import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { existsSync, promises as fs } from 'node:fs';
import nodemailer, { type Transporter } from 'nodemailer';
import { HeadBucketCommand, S3Client } from '@aws-sdk/client-s3';
import { PrismaService } from '../prisma/prisma.service.js';
import type { EnvironmentVariables } from '../config/env.validation.js';
import { EmailProviderName, SmsProviderName, StorageDriver } from '../config/env.validation.js';

export interface IntegrationStatus {
  key: string;
  label: string;
  /** Which mode/provider the environment selected. */
  mode: string;
  /** Are the required credentials present? (no secrets ever returned) */
  configured: boolean;
  /** Did the live connectivity check run and pass? */
  reachable: boolean | null; // null = not checked (nothing to ping)
  detail: string;
}

const CHECK_TIMEOUT_MS = 5_000;

function withTimeout<T>(promise: Promise<T>, ms = CHECK_TIMEOUT_MS): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error('timeout')), ms),
    ),
  ]);
}

/**
 * Phase 16: a single admin-facing snapshot of every external integration —
 * payment gateway, SMS, e-mail, object storage and SpotPlayer. For each one
 * it reports the selected mode, whether credentials are present (never the
 * values), and — when a cheap check exists — a live connectivity probe.
 * Nothing here mutates data or sends messages; delivery tests stay on
 * POST /admin/notifications/test.
 */
@Injectable()
export class IntegrationsService {
  private readonly logger = new Logger(IntegrationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  async status(): Promise<{ generatedAt: string; integrations: IntegrationStatus[] }> {
    const [payments, sms, email, storage, spotplayer, database] = await Promise.all([
      this.payments(),
      this.sms(),
      this.email(),
      this.storage(),
      this.spotplayer(),
      this.database(),
    ]);
    return {
      generatedAt: new Date().toISOString(),
      integrations: [database, payments, sms, email, storage, spotplayer],
    };
  }

  /* ------------------------------- database ------------------------------- */

  private async database(): Promise<IntegrationStatus> {
    try {
      await withTimeout(this.prisma.$queryRaw`SELECT 1`);
      return {
        key: 'database',
        label: 'پایگاه‌داده',
        mode: 'postgresql',
        configured: true,
        reachable: true,
        detail: 'اتصال زنده برقرار است.',
      };
    } catch (error) {
      return {
        key: 'database',
        label: 'پایگاه‌داده',
        mode: 'postgresql',
        configured: true,
        reachable: false,
        detail: `اتصال ناموفق: ${String(error).slice(0, 120)}`,
      };
    }
  }

  /* ------------------------------- payments ------------------------------- */

  private async payments(): Promise<IntegrationStatus> {
    const enabled = this.config.get('PAYMENT_ENABLED', { infer: true });
    const gateway = this.config.get('PAYMENT_GATEWAY', { infer: true });
    const configured =
      (gateway === 'zarinpal' && Boolean(this.config.get('ZARINPAL_MERCHANT_ID', { infer: true }))) ||
      (gateway === 'idpay' && Boolean(this.config.get('IDPAY_API_KEY', { infer: true })));
    // Gateways have no free "ping" endpoint, so no live probe here: a real
    // attempt is exactly the checkout flow itself.
    return {
      key: 'payments',
      label: 'درگاه پرداخت',
      mode: `${gateway}${enabled ? '' : ' (خاموش)'}`,
      configured,
      reachable: null,
      detail: enabled
        ? configured
          ? 'درگاه فعال و اعتبارنامه‌ها تنظیم شده‌اند؛ اولین پرداخت واقعی، تست نهایی است.'
          : 'درگاه فعال است اما اعتبارنامهٔ درگاه تنظیم نشده است.'
        : 'پرداخت آنلاین خاموش است (PAYMENT_ENABLED=false).',
    };
  }

  /* --------------------------------- SMS --------------------------------- */

  private async sms(): Promise<IntegrationStatus> {
    const provider = this.config.get('SMS_PROVIDER', { infer: true });
    const apiKey = this.config.get('KAVENEGAR_API_KEY', { infer: true });
    const configured =
      provider === SmsProviderName.Kavenegar ? Boolean(apiKey) : provider !== SmsProviderName.None;
    return {
      key: 'sms',
      label: 'پیامک',
      mode: provider,
      configured,
      reachable: null,
      detail:
        provider === SmsProviderName.Kavenegar
          ? configured
            ? 'کافه‌نگار تنظیم است؛ با «ارسال پیامک آزمایشی» از تب اعلان‌ها قابل تست است.'
            : 'KAVENEGAR_API_KEY تنظیم نشده است.'
          : provider === SmsProviderName.Console
            ? 'حالت توسعه — پیام‌ها فقط در کنسول چاپ می‌شوند.'
            : 'ارسال پیامک پیکربندی نشده است.',
    };
  }

  /* -------------------------------- e-mail -------------------------------- */

  private async email(): Promise<IntegrationStatus> {
    const provider = this.config.get('EMAIL_PROVIDER', { infer: true });
    if (provider !== EmailProviderName.Smtp) {
      return {
        key: 'email',
        label: 'ایمیل',
        mode: provider,
        configured: provider !== EmailProviderName.None,
        reachable: null,
        detail:
          provider === EmailProviderName.Console
            ? 'حالت توسعه — ایمیل‌ها فقط در کنسول چاپ می‌شوند.'
            : 'ارسال ایمیل پیکربندی نشده است.',
      };
    }
    const rawHost = this.config.get('SMTP_HOST', { infer: true });
    const host = rawHost?.trim() || '';
    const configured = host.length > 0;
    if (!configured) {
      return {
        key: 'email',
        label: 'ایمیل',
        mode: 'smtp',
        configured: false,
        reachable: false,
        detail: 'SMTP_HOST تنظیم نشده است.',
      };
    }
    const reachable = await this.smtpPing(host);
    return {
      key: 'email',
      label: 'ایمیل',
      mode: `smtp (${host})`,
      configured: true,
      reachable,
      detail: reachable
        ? 'سرور SMTP پاسخ داد؛ ارسال واقعی را با «ارسال ایمیل آزمایشی» بسنج.'
        : 'سرور SMTP در مهلت ۵ ثانیه پاسخ نداد.',
    };
  }

  private async smtpPing(host: string): Promise<boolean> {
    let transporter: Transporter | null = null;
    try {
      transporter = nodemailer.createTransport({
        host,
        port: this.config.get('SMTP_PORT', { infer: true }),
        secure: this.config.get('SMTP_SECURE', { infer: true }),
        connectionTimeout: CHECK_TIMEOUT_MS,
        ...(this.config.get('SMTP_USER', { infer: true })
          ? {
              auth: {
                user: this.config.get('SMTP_USER', { infer: true }),
                pass: this.config.get('SMTP_PASS', { infer: true }) ?? '',
              },
            }
          : {}),
      });
      await withTimeout(transporter.verify());
      return true;
    } catch (error) {
      this.logger.warn(`SMTP verify failed: ${String(error).slice(0, 200)}`);
      return false;
    } finally {
      transporter?.close();
    }
  }

  /* -------------------------------- storage -------------------------------- */

  private async storage(): Promise<IntegrationStatus> {
    const driver = this.config.get('STORAGE_DRIVER', { infer: true });
    if (driver === StorageDriver.Local) {
      const root = this.config.get('STORAGE_LOCAL_DIR', { infer: true });
      let writable = false;
      try {
        await fs.mkdir(root, { recursive: true });
        const probe = `${root}/.probe-${Date.now()}`;
        await fs.writeFile(probe, 'ok');
        await fs.unlink(probe);
        writable = true;
      } catch {
        writable = false;
      }
      return {
        key: 'storage',
        label: 'فضای ذخیره‌سازی',
        mode: `local (${root})`,
        configured: existsSync(root),
        reachable: writable,
        detail: writable ? 'پوشهٔ محلی قابل نوشتن است.' : 'پوشهٔ محلی قابل نوشتن نیست!',
      };
    }
    const rawBucket = this.config.get('S3_BUCKET', { infer: true });
    const bucket = rawBucket?.trim() || '';
    const configured = bucket.length > 0;
    if (!configured) {
      return {
        key: 'storage',
        label: 'فضای ذخیره‌سازی',
        mode: 's3',
        configured: false,
        reachable: false,
        detail: 'S3_BUCKET تنظیم نشده است.',
      };
    }
    const reachable = await this.s3Ping(bucket);
    return {
      key: 'storage',
      label: 'فضای ذخیره‌سازی',
      mode: `s3 (${bucket})`,
      configured: true,
      reachable,
      detail: reachable
        ? 'باکت S3 پاسخ داد (HeadBucket).'
        : 'HeadBucket در مهلت ۵ ثانیه پاسخ نداد.',
    };
  }

  private async s3Ping(bucket: string): Promise<boolean> {
    const client = new S3Client({
      region: this.config.get('S3_REGION', { infer: true }),
      ...(this.config.get('S3_ENDPOINT', { infer: true })
        ? { endpoint: this.config.get('S3_ENDPOINT', { infer: true }), forcePathStyle: true }
        : {}),
      credentials: {
        accessKeyId: this.config.get('S3_ACCESS_KEY_ID', { infer: true }) ?? '',
        secretAccessKey: this.config.get('S3_SECRET_ACCESS_KEY', { infer: true }) ?? '',
      },
      requestHandler: { requestTimeout: CHECK_TIMEOUT_MS },
    });
    try {
      await withTimeout(client.send(new HeadBucketCommand({ Bucket: bucket })));
      return true;
    } catch (error) {
      this.logger.warn(`S3 HeadBucket failed: ${String(error).slice(0, 200)}`);
      return false;
    } finally {
      client.destroy();
    }
  }

  /* ------------------------------- spotplayer ------------------------------- */

  private async spotplayer(): Promise<IntegrationStatus> {
    const enabled = this.config.get('SPOTPLAYER_ENABLED', { infer: true });
    const apiKey = this.config.get('SPOTPLAYER_API_KEY', { infer: true });
    const configured = Boolean(apiKey?.trim());
    return {
      key: 'spotplayer',
      label: 'SpotPlayer',
      mode: enabled ? 'فعال' : 'خاموش',
      configured,
      reachable: null,
      detail: enabled
        ? configured
          ? 'کلید API تنظیم است؛ وضعیت دقیق‌تر در تب «لایسنس‌های ویدیو» (هندشیک در اولین صدور لایسنس انجام می‌شود).'
          : 'SPOTPLAYER_ENABLED=true است اما SPOTPLAYER_API_KEY تنظیم نشده است.'
        : 'پخش محافظت‌شده خاموش است؛ ویدیوها با پخش داخلی اجرا می‌شوند.',
    };
  }
}
