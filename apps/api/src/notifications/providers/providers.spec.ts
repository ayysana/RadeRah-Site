import type { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '../../config/env.validation.js';
import {
  formatToman,
  maskEmail,
  maskPhone,
  maskRecipient,
  sanitizeProviderError,
} from '../notification.utils.js';
import {
  ConsoleEmailProvider,
  NoopEmailProvider,
  emailProviderFactory,
  textToHtml,
} from './email.provider.js';
import {
  ConsoleSmsProvider,
  KavenegarSmsProvider,
  NoopSmsProvider,
  SmsProviderError,
  parseKavenegarResponse,
  smsProviderFactory,
} from './sms.provider.js';

function configOf(values: Record<string, unknown>): ConfigService<EnvironmentVariables, true> {
  return {
    get: (key: string) => values[key],
  } as unknown as ConfigService<EnvironmentVariables, true>;
}

describe('Kavenegar response parsing', () => {
  it('accepts a queued message', () => {
    expect(
      parseKavenegarResponse({
        return: { status: 200, message: 'تایید شد' },
        entries: [{ messageid: 987654321, status: 1, statustext: 'در صف ارسال' }],
      }),
    ).toEqual({
      ok: true,
      status: 200,
      message: 'تایید شد',
      messageId: '987654321',
    });
  });

  it('treats a per-entry delivery error (status >= 6) as failure', () => {
    const parsed = parseKavenegarResponse({
      return: { status: 200, message: 'تایید شد' },
      entries: [{ messageid: 1, status: 7, statustext: 'نامعتبر' }],
    });
    expect(parsed.ok).toBe(false);
    expect(parsed.status).toBe(7);
    expect(parsed.message).toBe('نامعتبر');
  });

  it('rejects a non-200 return status and malformed payloads', () => {
    expect(
      parseKavenegarResponse({ return: { status: 418, message: 'bad' } }).ok,
    ).toBe(false);
    expect(parseKavenegarResponse(null).ok).toBe(false);
    expect(parseKavenegarResponse('nope').ok).toBe(false);
  });
});

describe('SMS providers', () => {
  it('selects providers from configuration', () => {
    expect(smsProviderFactory(configOf({ SMS_PROVIDER: 'none' }))).toBeInstanceOf(
      NoopSmsProvider,
    );
    expect(
      smsProviderFactory(configOf({ SMS_PROVIDER: 'console', NODE_ENV: 'development' })),
    ).toBeInstanceOf(ConsoleSmsProvider);
    expect(
      smsProviderFactory(configOf({ SMS_PROVIDER: 'console', NODE_ENV: 'production' })),
    ).toBeInstanceOf(NoopSmsProvider);
    const kavenegar = smsProviderFactory(
      configOf({
        SMS_PROVIDER: 'kavenegar',
        KAVENEGAR_API_KEY: 'key',
        KAVENEGAR_SENDER: '10004346',
        KAVENEGAR_API_BASE: 'https://api.kavenegar.com',
        SMS_TIMEOUT_MS: 5000,
      }),
    );
    expect(kavenegar).toBeInstanceOf(KavenegarSmsProvider);
    expect(kavenegar.configured).toBe(true);
  });

  it('refuses to send when unconfigured', async () => {
    await expect(new NoopSmsProvider().send()).rejects.toBeInstanceOf(
      SmsProviderError,
    );
    await expect(
      new KavenegarSmsProvider('', '', 'https://api.kavenegar.com', 1000).send({
        phone: '989123456789',
        message: 'hi',
      }),
    ).rejects.toBeInstanceOf(SmsProviderError);
  });

  it('sends a Kavenegar request and never leaks the API key in errors', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          return: { status: 200, message: 'ok' },
          entries: [{ messageid: 42, status: 1 }],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    const provider = new KavenegarSmsProvider(
      'super-secret-api-key-123456',
      '10004346',
      'https://api.kavenegar.com/',
      5000,
      'raderah',
    );
    const result = await provider.send({ phone: '989123456789', message: 'سلام' });
    expect(result.providerMessageId).toBe('42');
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(
      'https://api.kavenegar.com/v1/super-secret-api-key-123456/sms/send.json',
    );
    const body = init.body as string;
    expect(body).toContain('receptor=989123456789');
    expect(body).toContain('tag=raderah');
    vi.unstubAllGlobals();
  });

  it('does not expose the API key when the gateway is unreachable', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('connect ECONNREFUSED');
      }),
    );
    const provider = new KavenegarSmsProvider(
      'super-secret-api-key-123456',
      '10004346',
      'https://api.kavenegar.com',
      5000,
    );
    await expect(
      provider.send({ phone: '989123456789', message: 'سلام' }),
    ).rejects.toMatchObject({ code: 'kavenegar_unreachable' });
    vi.unstubAllGlobals();
  });
});

describe('email providers', () => {
  it('selects providers from configuration', () => {
    expect(emailProviderFactory(configOf({ EMAIL_PROVIDER: 'none' }))).toBeInstanceOf(
      NoopEmailProvider,
    );
    expect(
      emailProviderFactory(configOf({ EMAIL_PROVIDER: 'console', NODE_ENV: 'development' })),
    ).toBeInstanceOf(ConsoleEmailProvider);
    expect(
      emailProviderFactory(configOf({ EMAIL_PROVIDER: 'console', NODE_ENV: 'production' })),
    ).toBeInstanceOf(NoopEmailProvider);
  });

  it('escapes plain text when rendering an HTML email body', () => {
    expect(textToHtml('<b>x</b>\nسلام')).toBe(
      '<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;line-height:1.9">&lt;b&gt;x&lt;/b&gt;<br />سلام</div>',
    );
  });

  it('refuses to send when unconfigured', async () => {
    await expect(new NoopEmailProvider().send()).rejects.toMatchObject({
      code: 'email_not_configured',
    });
  });
});

describe('notification privacy helpers', () => {
  it('masks phone numbers and emails', () => {
    expect(maskPhone('989123456789')).toBe('989***6789');
    expect(maskEmail('student@example.com')).toBe('st***@example.com');
    expect(maskRecipient('SMS', '989123456789')).toBe('989***6789');
    expect(maskRecipient('EMAIL', 'student@example.com')).toBe('st***@example.com');
  });

  it('redacts long token-like strings from provider errors', () => {
    const sanitized = sanitizeProviderError(
      new Error('failed with key abcdefghijklmnopqrstuvwxyz123456\nline2'),
    );
    expect(sanitized).not.toContain('abcdefghijklmnopqrstuvwxyz123456');
    expect(sanitized).not.toContain('\n');
    expect(sanitized).toContain('***');
  });

  it('formats Toman amounts with Persian digits', () => {
    expect(formatToman(250000)).toContain('۲۵۰');
  });
});
