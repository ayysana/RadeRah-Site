import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nodemailer, { type Transporter } from 'nodemailer';
import {
  EmailProviderName,
  type EnvironmentVariables,
} from '../../config/env.validation.js';
import { SmsProviderError } from './sms.provider.js';

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface EmailResult {
  messageId: string;
}

export interface EmailProvider {
  readonly name: string;
  send(message: EmailMessage): Promise<EmailResult>;
}

export const EMAIL_PROVIDER = Symbol('EMAIL_PROVIDER');

@Injectable()
class NoopEmailProvider implements EmailProvider {
  readonly name = 'none';
  async send(): Promise<EmailResult> {
    throw new SmsProviderError('E-mail provider is not configured', 'not_configured', false);
  }
}

/** LOCAL DEVELOPMENT ONLY — rejected by environment validation in production. */
@Injectable()
class ConsoleEmailProvider implements EmailProvider {
  readonly name = 'console';
  private readonly logger = new Logger('EmailDelivery');
  async send(message: EmailMessage): Promise<EmailResult> {
    // Subject only; bodies may contain links or codes.
    this.logger.log(`[console e-mail] to=${message.to} subject="${message.subject}"`);
    return { messageId: `console-${Date.now()}` };
  }
}

@Injectable()
class SmtpEmailProvider implements EmailProvider {
  readonly name = 'smtp';
  private readonly transporter: Transporter;

  constructor(
    host: string,
    port: number,
    secure: boolean,
    user: string | undefined,
    pass: string | undefined,
    private readonly from: string,
  ) {
    this.transporter = nodemailer.createTransport({
      host,
      port,
      secure,
      ...(user ? { auth: { user, pass: pass ?? '' } } : {}),
    });
  }

  async send(message: EmailMessage): Promise<EmailResult> {
    try {
      const info = await this.transporter.sendMail({
        from: this.from,
        to: message.to,
        subject: message.subject,
        text: message.text,
        ...(message.html ? { html: message.html } : {}),
      });
      return { messageId: info.messageId };
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      throw new SmsProviderError(`SMTP error: ${text.slice(0, 300)}`, 'smtp_error', true);
    }
  }
}

/** Factory: builds the e-mail provider selected by EMAIL_PROVIDER. */
export function emailProviderFactory(
  config: ConfigService<EnvironmentVariables, true>,
): EmailProvider {
  const name = config.get('EMAIL_PROVIDER', { infer: true });
  switch (name) {
    case EmailProviderName.Console:
      return new ConsoleEmailProvider();
    case EmailProviderName.Smtp:
      return new SmtpEmailProvider(
        config.get('SMTP_HOST', { infer: true })!,
        config.get('SMTP_PORT', { infer: true }),
        config.get('SMTP_SECURE', { infer: true }),
        config.get('SMTP_USER', { infer: true }),
        config.get('SMTP_PASS', { infer: true }),
        config.get('EMAIL_FROM', { infer: true }) ?? 'no-reply@raderah.ir',
      );
    default:
      return new NoopEmailProvider();
  }
}
