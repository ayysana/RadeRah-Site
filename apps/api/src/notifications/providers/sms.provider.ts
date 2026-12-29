import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  SmsProviderName,
  type EnvironmentVariables,
} from '../../config/env.validation.js';

/**
 * Result of a successful SMS delivery. `messageId` is the provider's
 * reference, stored on the notification log for tracing.
 */
export interface SmsResult {
  messageId: string;
}

/** Error raised by a provider; the message never contains credentials. */
export class SmsProviderError extends Error {
  constructor(
    message: string,
    public readonly code = 'provider_error',
    public readonly retryable = true,
  ) {
    super(message);
    this.name = 'SmsProviderError';
  }
}

export interface SmsProvider {
  readonly name: string;
  send(to: string, text: string): Promise<SmsResult>;
}

export const SMS_PROVIDER = Symbol('SMS_PROVIDER');

@Injectable()
class NoopSmsProvider implements SmsProvider {
  readonly name = 'none';
  async send(): Promise<SmsResult> {
    throw new SmsProviderError('SMS provider is not configured', 'not_configured', false);
  }
}

/** LOCAL DEVELOPMENT ONLY — rejected by environment validation in production. */
@Injectable()
class ConsoleSmsProvider implements SmsProvider {
  readonly name = 'console';
  private readonly logger = new Logger('SmsDelivery');
  async send(to: string): Promise<SmsResult> {
    // The message body is deliberately NOT logged: it may carry one-time codes.
    this.logger.log(`[console SMS] to=+${to}`);
    return { messageId: `console-${Date.now()}` };
  }
}

/**
 * Kavenegar (https://kavenegar.com) — a widely used Iranian SMS gateway.
 * POST https://api.kavenegar.com/v1/{api-key}/sms/send.json
 * form fields: receptor (comma-separated numbers), token (text), sender (optional)
 * Response: { return: { status }, entries: [{ messageid, ... }] }
 */
@Injectable()
class KavenegarSmsProvider implements SmsProvider {
  /** Overridable origin (contract tests / private relays). */
  private baseUrl(): string {
    const base = (process.env.KAVENEGAR_BASE_URL ?? 'https://api.kavenegar.com').replace(/\/+$/, '');
    return `${base}/v1/${encodeURIComponent(this.apiKey)}/sms/send.json`;
  }

  readonly name = 'kavenegar';

  constructor(
    private readonly apiKey: string,
    private readonly sender: string | undefined,
    private readonly timeoutMs: number,
  ) {}

  async send(to: string, text: string): Promise<SmsResult> {
    const form = new URLSearchParams();
    // Kavenegar expects 09xx… numbers; our canonical form is 98XXXXXXXXXX.
    form.set('receptor', `0${to.slice(2)}`);
    form.set('token', text.slice(0, 1000));
    if (this.sender) form.set('sender', this.sender);

    let response: Response;
    try {
      response = await fetch(
        this.baseUrl(),
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            Accept: 'application/json',
          },
          body: form.toString(),
          signal: AbortSignal.timeout(this.timeoutMs),
        },
      );
    } catch (error) {
      throw new SmsProviderError(
        error instanceof Error && error.name === 'TimeoutError' ? 'Kavenegar timeout' : 'Kavenegar unreachable',
        'network_error',
        true,
      );
    }

    const json = (await response.json().catch(() => null)) as {
      return?: { status?: number; message?: string };
      entries?: Array<{ messageid?: number | string }>;
    } | null;
    const status = json?.return?.status ?? response.status;
    if (!response.ok || status !== 200) {
      // Kavenegar reports 4xx for bad receptor / insufficient credit — not retryable.
      throw new SmsProviderError(
        `Kavenegar error ${status}${json?.return?.message ? `: ${json.return.message}` : ''}`,
        'provider_rejected',
        response.status >= 500,
      );
    }
    const messageId = json?.entries?.[0]?.messageid;
    return { messageId: messageId === undefined ? `kavenegar-${status}` : String(messageId) };
  }
}

/**
 * Generic JSON/HTTP gateway for providers with a simple REST API. The URL,
 * headers and body templates are configured through the environment and may
 * contain {to} and {text} placeholders. A 2xx response counts as delivered.
 */
@Injectable()
class GenericHttpSmsProvider implements SmsProvider {
  readonly name = 'http';

  constructor(
    private readonly url: string,
    private readonly method: 'POST' | 'PUT',
    private readonly headers: Record<string, string>,
    private readonly bodyTemplate: string | undefined,
    private readonly timeoutMs: number,
  ) {}

  async send(to: string, text: string): Promise<SmsResult> {
    const fill = (value: string) =>
      value.replaceAll('{to}', encodeURIComponent(to)).replaceAll('{text}', encodeURIComponent(text));
    const headers: Record<string, string> = {};
    for (const [key, value] of Object.entries(this.headers)) headers[key] = fill(value);
    const init: RequestInit = {
      method: this.method,
      headers,
      signal: AbortSignal.timeout(this.timeoutMs),
    };
    if (this.bodyTemplate !== undefined) {
      headers['Content-Type'] ??= 'application/json';
      init.body = this.bodyTemplate
        .replaceAll('{to}', JSON.stringify(to).slice(1, -1))
        .replaceAll('{text}', JSON.stringify(text).slice(1, -1));
    }
    let response: Response;
    try {
      response = await fetch(fill(this.url), init);
    } catch (error) {
      throw new SmsProviderError(
        error instanceof Error && error.name === 'TimeoutError' ? 'SMS gateway timeout' : 'SMS gateway unreachable',
        'network_error',
        true,
      );
    }
    if (!response.ok) {
      throw new SmsProviderError(`SMS gateway HTTP ${response.status}`, 'provider_rejected', response.status >= 500);
    }
    const id = response.headers.get('x-message-id');
    return { messageId: id ?? `http-${Date.now()}` };
  }
}

/** Factory: builds the SMS provider selected by SMS_PROVIDER. */
export function smsProviderFactory(
  config: ConfigService<EnvironmentVariables, true>,
): SmsProvider {
  const name = config.get('SMS_PROVIDER', { infer: true });
  const timeout = config.get('NOTIFICATION_TIMEOUT_MS', { infer: true });
  switch (name) {
    case SmsProviderName.Console:
      return new ConsoleSmsProvider();
    case SmsProviderName.Kavenegar:
      return new KavenegarSmsProvider(
        config.get('KAVENEGAR_API_KEY', { infer: true })!,
        config.get('SMS_SENDER', { infer: true }),
        timeout,
      );
    case SmsProviderName.Http: {
      let headers: Record<string, string> = {};
      try {
        headers = JSON.parse(config.get('SMS_HTTP_HEADERS', { infer: true }) ?? '{}') as Record<string, string>;
      } catch {
        headers = {};
      }
      return new GenericHttpSmsProvider(
        config.get('SMS_HTTP_URL', { infer: true })!,
        config.get('SMS_HTTP_METHOD', { infer: true }) ?? 'POST',
        headers,
        config.get('SMS_HTTP_BODY', { infer: true }),
        timeout,
      );
    }
    default:
      return new NoopSmsProvider();
  }
}
