import type { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '../../config/env.validation.js';
import { IdpayGateway } from './idpay.gateway.js';
import { MockGateway } from './mock.gateway.js';
import { ZarinpalGateway } from './zarinpal.gateway.js';

function makeConfig(
  values: Record<string, unknown>,
): ConfigService<EnvironmentVariables, true> {
  return {
    get: (key: string) => values[key],
  } as unknown as ConfigService<EnvironmentVariables, true>;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const ZARINPAL_CONFIG = {
  ZARINPAL_MERCHANT_ID: '00000000-0000-0000-0000-000000000000',
  PAYMENT_SANDBOX: false,
};

describe('ZarinpalGateway', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('requests a payment in Rial and returns the StartPay URL', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ data: { code: 100, authority: 'A0000000001' } }));
    vi.stubGlobal('fetch', fetchMock);

    const gateway = new ZarinpalGateway(makeConfig(ZARINPAL_CONFIG));
    const result = await gateway.createPayment({
      orderId: 'o1',
      orderNumber: 'RD-1',
      amount: 150_000,
      description: 'خرید دوره',
      callbackUrl: 'https://api.raderah.ir/api/v1/payments/callback/zarinpal',
      mobile: '09120000000',
    });

    expect(result).toEqual({
      authority: 'A0000000001',
      redirectUrl: 'https://payment.zarinpal.com/pg/StartPay/A0000000001',
    });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://payment.zarinpal.com/pg/v4/payment/request.json');
    const body = JSON.parse(init.body as string);
    expect(body.amount).toBe(1_500_000); // Toman → Rial
    expect(body.merchant_id).toBe(ZARINPAL_CONFIG.ZARINPAL_MERCHANT_ID);
    expect(body.callback_url).toContain('/payments/callback/zarinpal');
    expect(body.metadata.mobile).toBe('09120000000');
  });

  it('uses the sandbox host when PAYMENT_SANDBOX is enabled', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ data: { code: 100, authority: 'A1' } }));
    vi.stubGlobal('fetch', fetchMock);

    const gateway = new ZarinpalGateway(
      makeConfig({ ...ZARINPAL_CONFIG, PAYMENT_SANDBOX: true }),
    );
    const result = await gateway.createPayment({
      orderId: 'o1',
      orderNumber: 'RD-1',
      amount: 1000,
      description: 'x',
      callbackUrl: 'https://api.raderah.ir/cb',
    });
    expect(result.redirectUrl).toBe('https://sandbox.zarinpal.com/pg/StartPay/A1');
    expect((fetchMock.mock.calls[0] as [string])[0]).toContain(
      'https://sandbox.zarinpal.com',
    );
  });

  it('throws when Zarinpal rejects the payment request', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse({ data: [], errors: { code: -9, message: 'invalid' } }),
      ),
    );
    const gateway = new ZarinpalGateway(makeConfig(ZARINPAL_CONFIG));
    await expect(
      gateway.createPayment({
        orderId: 'o1',
        orderNumber: 'RD-1',
        amount: 1000,
        description: 'x',
        callbackUrl: 'https://api.raderah.ir/cb',
      }),
    ).rejects.toThrow(/invalid/);
  });

  it('treats verify codes 100 and 101 as success', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ data: { code: 100, ref_id: 987654 } }))
      .mockResolvedValueOnce(jsonResponse({ data: { code: 101, ref_id: 987654 } }));
    vi.stubGlobal('fetch', fetchMock);

    const gateway = new ZarinpalGateway(makeConfig(ZARINPAL_CONFIG));
    const first = await gateway.verifyPayment({
      authority: 'A1',
      amount: 150_000,
      orderNumber: 'RD-1',
    });
    expect(first).toMatchObject({ ok: true, refId: '987654', code: '100' });
    const second = await gateway.verifyPayment({
      authority: 'A1',
      amount: 150_000,
      orderNumber: 'RD-1',
    });
    expect(second.ok).toBe(true);
    const body = JSON.parse(
      (fetchMock.mock.calls[0] as [string, RequestInit])[1].body as string,
    );
    expect(body.amount).toBe(1_500_000);
  });

  it('reports verification failures with the gateway code', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse({ data: { code: -51 }, errors: { code: -51, message: 'failed' } }),
      ),
    );
    const gateway = new ZarinpalGateway(makeConfig(ZARINPAL_CONFIG));
    const result = await gateway.verifyPayment({
      authority: 'A1',
      amount: 1000,
      orderNumber: 'RD-1',
    });
    expect(result.ok).toBe(false);
    expect(result.code).toBe('-51');
  });

  it('parses the official callback query', () => {
    const gateway = new ZarinpalGateway(makeConfig(ZARINPAL_CONFIG));
    expect(gateway.parseCallback({ Authority: 'A1', Status: 'OK' })).toEqual({
      authority: 'A1',
      canceled: false,
    });
    expect(gateway.parseCallback({ Authority: 'A1', Status: 'NOK' })).toEqual({
      authority: 'A1',
      canceled: true,
    });
  });
});

const IDPAY_CONFIG = { IDPAY_API_KEY: 'idpay-secret', PAYMENT_SANDBOX: false };

describe('IdpayGateway', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('creates a payment with API key headers and Rial amount', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ id: 'idp-1', link: 'https://idpay.ir/p/1' }));
    vi.stubGlobal('fetch', fetchMock);

    const gateway = new IdpayGateway(makeConfig(IDPAY_CONFIG));
    const result = await gateway.createPayment({
      orderId: 'o1',
      orderNumber: 'RD-1',
      amount: 200_000,
      description: 'خرید',
      callbackUrl: 'https://api.raderah.ir/cb',
      mobile: '09120000000',
    });
    expect(result).toEqual({ authority: 'idp-1', redirectUrl: 'https://idpay.ir/p/1' });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.idpay.ir/v1.1/payment');
    expect(init.headers).toMatchObject({ 'X-API-KEY': 'idpay-secret', 'X-SANDBOX': '0' });
    const body = JSON.parse(init.body as string);
    expect(body.amount).toBe(2_000_000);
    expect(body.order_id).toBe('RD-1');
  });

  it('verifies by id + order_id and accepts status 100/101', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ status: 100, track_id: 555 }))
      .mockResolvedValueOnce(jsonResponse({ status: 101, track_id: 555 }));
    vi.stubGlobal('fetch', fetchMock);

    const gateway = new IdpayGateway(makeConfig(IDPAY_CONFIG));
    const first = await gateway.verifyPayment({
      authority: 'idp-1',
      amount: 1000,
      orderNumber: 'RD-1',
    });
    expect(first).toMatchObject({ ok: true, refId: '555' });
    const second = await gateway.verifyPayment({
      authority: 'idp-1',
      amount: 1000,
      orderNumber: 'RD-1',
    });
    expect(second.ok).toBe(true);
    const body = JSON.parse(
      (fetchMock.mock.calls[0] as [string, RequestInit])[1].body as string,
    );
    expect(body).toEqual({ id: 'idp-1', order_id: 'RD-1' });
  });

  it('parses callback status codes', () => {
    const gateway = new IdpayGateway(makeConfig(IDPAY_CONFIG));
    expect(gateway.parseCallback({ id: 'idp-1', status: '100' })).toEqual({
      authority: 'idp-1',
      canceled: false,
    });
    expect(gateway.parseCallback({ id: 'idp-1', status: '7' })).toEqual({
      authority: 'idp-1',
      canceled: true,
    });
  });
});

describe('MockGateway', () => {
  it('creates and verifies a deterministic payment', async () => {
    const gateway = new MockGateway();
    const created = await gateway.createPayment({
      orderId: 'o1',
      orderNumber: 'RD-1',
      amount: 1000,
      description: 'x',
      callbackUrl: 'https://api.raderah.ir/cb',
    });
    expect(created.authority).toContain('RD-1');
    expect(created.redirectUrl).toContain('Status=OK');
    const verified = await gateway.verifyPayment({
      authority: created.authority,
      amount: 1000,
      orderNumber: 'RD-1',
    });
    expect(verified).toMatchObject({ ok: true, refId: 'MOCKREF-RD-1' });
  });

  it('can simulate a declined verification', async () => {
    const gateway = new MockGateway();
    gateway.failNextVerify = true;
    const result = await gateway.verifyPayment({
      authority: 'MOCK-X',
      amount: 1000,
      orderNumber: 'RD-1',
    });
    expect(result.ok).toBe(false);
    // the flag resets after one use
    const next = await gateway.verifyPayment({
      authority: 'MOCK-X',
      amount: 1000,
      orderNumber: 'RD-1',
    });
    expect(next.ok).toBe(true);
  });
});
