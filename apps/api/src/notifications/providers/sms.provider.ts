import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '../../config/env.validation.js';
import { maskPhone } from '../notification.utils.js';

export interface SmsMessage {
  phone: string;
  message: string;
  tag?: string;
}

export interface SmsSendResult {
  providerMessageId?: string;
}

export interface SmsProvider {
  readonly name: string;
  readonly configured: boolean;
  send(message: SmsMessage): Promise<SmsSendResult>;
}

export const SMS_PROVIDER_CLIENT = Symbol('SMS_PROVIDER_CLIENT');

export class SmsProviderError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'SmsProviderError';
  }
}

export interface KavenegarParsedResponse {
  ok: boolean;
  status: number;
  message: string;
  messageId?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Parses a Kavenegar `sms/send.json` response.
 * Docs: https://kavenegar.com/rest.html — `return.status` is 200 when the
 * request was accepted; per-entry status 1..5 means queued/scheduled/sent,
 * while 6..10 are delivery errors.
 */
export function parseKavenegarResponse(
  payload: unknown,
): KavenegarParsedResponse {
  const root = isRecord(payload) ? payload : {};
  const ret = isRecord(root.return) ? root.return : {};
  const status = typeof ret.status === 'number' ? ret.status : 0;
  const message = typeof ret.message === 'string' ? ret.message : 'unknown';
  const entries = Array.isArray(root.entries) ? root.entries : [];
  const first = entries.length > 0 && isRecord(entries[0]) ? entries[0] : null;
  const entryStatus =
    first && typeof first.status === 'number' ? first.status : undefined;
  const entryText =
    first && typeof first.statustext === 'string' ? first.statustext : undefined;
  const entryId =
    first &&
    (typeof first.messageid === 'number' || typeof first.messageid === 'string')
      ? String(first.messageid)
      : undefined;

  const ok = status === 200 && (entryStatus === undefined || entryStatus <= 5);
  return {
    ok,
    status: entryStatus !== undefined && entryStatus > 5 ? entryStatus : status,
    message: !ok && entryText ? entryText : message,
    messageId: entryId,
  };
}

/**
 * Kavenegar REST SMS gateway. The API key is embedded in the request URL by
 * Kavenegar's API design, so it is never logged, never included in thrown
 * errors, and never returned to clients.
 */
export class KavenegarSmsProvider implements SmsProvider {
  readonly name = 'kavenegar';
  readonly configured: boolean;

  constructor(
    private readonly apiKey: string,
    private readonly sender: string,
    private readonly apiBase: string,
    private readonly timeoutMs: number,
    private readonly defaultTag?: string,
  ) {
    this.configured = Boolean(apiKey.trim() && sender.trim());
  }

  async send(message: SmsMessage): Promise<SmsSendResult> {
    if (!this.configured) {
      throw new SmsProviderError(
        'sms_not_configured',
        'SMS provider is not configured.',
      );
    }
    const url = `${this.apiBase.replace(/\/+$/, '')}/v1/${encodeURIComponent(this.apiKey)}/sms/send.json`;
    const form = new URLSearchParams();
    form.set('receptor', message.phone);
    form.set('sender', this.sender);
    form.set('message', message.message);
    const tag = message.tag ?? this.defaultTag;
    if (tag) form.set('tag', tag);

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      // Deliberately omit the request URL — it embeds the API key.
      throw new SmsProviderError(
        'kavenegar_unreachable',
        'SMS gateway is unreachable.',
      );
    }

    if (!response.ok) {
      throw new SmsProviderError(
        `kavenegar_http_${response.status}`,
        `SMS gateway returned HTTP ${response.status}.`,
      );
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new SmsProviderError(
        'kavenegar_invalid_response',
        'SMS gateway returned an invalid response.',
      );
    }

    const parsed = parseKavenegarResponse(payload);
    if (!parsed.ok) {
      throw new SmsProviderError(
        `kavenegar_${parsed.status}`,
        parsed.message.slice(0, 200),
      );
    }
    return { providerMessageId: parsed.messageId };
  }
}

/** Development-only provider: logs the masked recipient, never the body. */
export class ConsoleSmsProvider implements SmsProvider {
  readonly name = 'console';
  readonly configured = true;
  private readonly logger = new Logger('SmsProvider');

  async send(message: SmsMessage): Promise<SmsSendResult> {
    this.logger.log(
      `[console] SMS to ${maskPhone(message.phone)} (${message.message.length} chars)`,
    );
    return { providerMessageId: `console-${Date.now()}` };
  }
}

/** Default provider: refuses delivery until a real gateway is configured. */
export class NoopSmsProvider implements SmsProvider {
  readonly name = 'none';
  readonly configured = false;

  async send(): Promise<SmsSendResult> {
    throw new SmsProviderError(
      'sms_not_configured',
      'SMS provider is not configured.',
    );
  }
}

export function smsProviderFactory(
  config: ConfigService<EnvironmentVariables, true>,
): SmsProvider {
  const provider = config.get('SMS_PROVIDER', { infer: true });
  if (provider === 'kavenegar') {
    return new KavenegarSmsProvider(
      config.get('KAVENEGAR_API_KEY', { infer: true }) ?? '',
      config.get('KAVENEGAR_SENDER', { infer: true }) ?? '',
      config.get('KAVENEGAR_API_BASE', { infer: true }),
      config.get('SMS_TIMEOUT_MS', { infer: true }),
      config.get('SMS_DEFAULT_TAG', { infer: true }),
    );
  }
  if (
    provider === 'console' &&
    config.get('NODE_ENV', { infer: true }) !== 'production'
  ) {
    return new ConsoleSmsProvider();
  }
  return new NoopSmsProvider();
}
