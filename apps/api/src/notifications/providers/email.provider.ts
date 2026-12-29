import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport, type Transporter } from 'nodemailer';
import type { EnvironmentVariables } from '../../config/env.validation.js';
import { maskEmail } from '../notification.utils.js';

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface EmailSendResult {
  providerMessageId?: string;
}

export interface EmailProvider {
  readonly name: string;
  readonly configured: boolean;
  send(message: EmailMessage): Promise<EmailSendResult>;
}

export const EMAIL_PROVIDER_CLIENT = Symbol('EMAIL_PROVIDER_CLIENT');

export class EmailProviderError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'EmailProviderError';
  }
}

/** Escapes plain text and renders it as a minimal RTL HTML email body. */
export function textToHtml(text: string): string {
  const escaped = text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
  return `<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;line-height:1.9">${escaped.replaceAll('\n', '<br />')}</div>`;
}

/** SMTP transport via nodemailer (works with any standard SMTP provider). */
export class SmtpEmailProvider implements EmailProvider {
  readonly name = 'smtp';
  readonly configured: boolean;
  private transporter: Transporter | null = null;

  constructor(
    private readonly host: string,
    private readonly port: number,
    private readonly secure: boolean,
    private readonly user: string | undefined,
    private readonly pass: string | undefined,
    private readonly from: string,
  ) {
    this.configured = Boolean(host.trim() && from.trim());
  }

  private getTransporter(): Transporter {
    if (!this.transporter) {
      this.transporter = createTransport({
        host: this.host,
        port: this.port,
        secure: this.secure,
        ...(this.user && this.pass
          ? { auth: { user: this.user, pass: this.pass } }
          : {}),
      });
    }
    return this.transporter;
  }

  async send(message: EmailMessage): Promise<EmailSendResult> {
    if (!this.configured) {
      throw new EmailProviderError(
        'email_not_configured',
        'Email provider is not configured.',
      );
    }
    try {
      const info = await this.getTransporter().sendMail({
        from: this.from,
        to: message.to,
        subject: message.subject,
        text: message.text,
        html: message.html ?? textToHtml(message.text),
      });
      return {
        providerMessageId:
          typeof info.messageId === 'string' ? info.messageId : undefined,
      };
    } catch (error) {
      // Never surface SMTP host/user details or raw transport errors.
      const rawCode =
        typeof error === 'object' && error !== null
          ? (error as { code?: unknown }).code
          : undefined;
      const code =
        typeof rawCode === 'string' && /^[A-Za-z0-9_]{1,40}$/.test(rawCode)
          ? rawCode
          : 'error';
      throw new EmailProviderError(`smtp_${code}`, 'SMTP delivery failed.');
    }
  }
}

/** Development-only provider: logs the masked recipient and subject only. */
export class ConsoleEmailProvider implements EmailProvider {
  readonly name = 'console';
  readonly configured = true;
  private readonly logger = new Logger('EmailProvider');

  async send(message: EmailMessage): Promise<EmailSendResult> {
    this.logger.log(
      `[console] EMAIL to ${maskEmail(message.to)} subject="${message.subject}"`,
    );
    return { providerMessageId: `console-${Date.now()}` };
  }
}

/** Default provider: refuses delivery until SMTP is configured. */
export class NoopEmailProvider implements EmailProvider {
  readonly name = 'none';
  readonly configured = false;

  async send(): Promise<EmailSendResult> {
    throw new EmailProviderError(
      'email_not_configured',
      'Email provider is not configured.',
    );
  }
}

export function emailProviderFactory(
  config: ConfigService<EnvironmentVariables, true>,
): EmailProvider {
  const provider = config.get('EMAIL_PROVIDER', { infer: true });
  if (provider === 'smtp') {
    return new SmtpEmailProvider(
      config.get('SMTP_HOST', { infer: true }) ?? '',
      config.get('SMTP_PORT', { infer: true }),
      config.get('SMTP_SECURE', { infer: true }),
      config.get('SMTP_USER', { infer: true }),
      config.get('SMTP_PASS', { infer: true }),
      config.get('EMAIL_FROM', { infer: true }) ?? '',
    );
  }
  if (
    provider === 'console' &&
    config.get('NODE_ENV', { infer: true }) !== 'production'
  ) {
    return new ConsoleEmailProvider();
  }
  return new NoopEmailProvider();
}
