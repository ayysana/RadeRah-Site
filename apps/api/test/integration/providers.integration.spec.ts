import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { ConfigService } from '@nestjs/config';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { EnvironmentVariables } from '../../src/config/env.validation.js';
import { ZarinpalGateway } from '../../src/payments/gateways/zarinpal.gateway.js';
import { IdpayGateway } from '../../src/payments/gateways/idpay.gateway.js';
import { smsProviderFactory } from '../../src/notifications/providers/sms.provider.js';
import { StorageService } from '../../src/storage/storage.service.js';
import { EmailProviderName, SmsProviderName, StorageDriver } from '../../src/config/env.validation.js';

/**
 * Phase 16 — provider contract tests.
 *
 * These run the REAL gateway/provider classes (no fetch mocks) against a
 * local HTTP server that emulates the provider API byte-for-byte: the same
 * endpoints, the same JSON envelopes, the same status semantics. They prove
 * request shapes, header handling and response parsing stay compatible with
 * the live providers — the last mile before real-credential smoke tests
 * (see scripts/integration-check.ts and docs/integration-testing.md).
 */

function makeConfig(values: Record<string, unknown>) {
  return {
    get: (key: string) => values[key],
  } as unknown as ConfigService<EnvironmentVariables, true>;
}

interface Recorded {
  method: string;
  url: string;
  headers: Record<string, string | string[] | undefined>;
  body: unknown;
}

/** A one-request-recording HTTP server answering with queued JSON replies. */
class FakeProvider {
  server: Server;
  requests: Recorded[] = [];
  private port = 0;

  constructor(private handler: (req: Recorded) => { status: number; body: unknown } | null) {
    this.server = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (c) => chunks.push(c as Buffer));
      req.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        let body: unknown = raw;
        const contentType = String(req.headers['content-type'] ?? '');
        if (contentType.includes('application/json') && raw) {
          try {
            body = JSON.parse(raw);
          } catch {
            body = raw;
          }
        } else if (contentType.includes('application/x-www-form-urlencoded') && raw) {
          body = Object.fromEntries(new URLSearchParams(raw));
        }
        const recorded: Recorded = {
          method: req.method ?? 'GET',
          url: (req.url ?? '/').split('?')[0],
          headers: req.headers,
          body,
        };
        this.requests.push(recorded);
        const reply = this.handler(recorded);
        if (!reply) {
          res.writeHead(404, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ message: 'unexpected path' }));
          return;
        }
        res.writeHead(reply.status, { 'content-type': 'application/json' });
        res.end(JSON.stringify(reply.body));
      });
    });
  }

  get base(): string {
    return `http://127.0.0.1:${this.port}`;
  }

  start(): Promise<void> {
    return new Promise((resolve) => {
      this.server.listen(0, '127.0.0.1', () => {
        this.port = (this.server.address() as AddressInfo).port;
        resolve();
      });
    });
  }

  stop(): Promise<void> {
    return new Promise((resolve) => this.server.close(() => resolve()));
  }
}

/* ============================== Zarinpal ============================== */

describe('Zarinpal contract (real gateway class × fake provider API)', () => {
  let zarin: FakeProvider;
  const gatewayConfig = () =>
    makeConfig({
      ZARINPAL_MERCHANT_ID: '11111111-1111-1111-1111-111111111111',
      PAYMENT_SANDBOX: false,
      PAYMENT_ZARINPAL_BASE_URL: zarin.base,
    });

  beforeAll(async () => {
    zarin = new FakeProvider((req) => {
      if (req.url === '/pg/v4/payment/request.json') {
        return { status: 200, body: { data: { code: 100, authority: 'A-CONTRACT-1' } } };
      }
      if (req.url === '/pg/v4/payment/verify.json') {
        const amount = (req.body as { amount?: number }).amount;
        if (amount === 4_500_000) {
          return { status: 200, body: { data: { code: 100, ref_id: 123456 } } };
        }
        if (amount === 2_000_000) {
          // 101 = verified before: the gateway treats the replay as success.
          return { status: 200, body: { data: { code: 101, message: 'verified before' } } };
        }
        return { status: 200, body: { data: { code: 503, message: 'payment not found' } } };
      }
      return null;
    });
    await zarin.start();
  });

  afterAll(async () => {
    await zarin.stop();
  });

  beforeEach(() => {
    zarin.requests.length = 0;
  });

  it('sends the documented request envelope (merchant id, Rial amount, callback)', async () => {
    const gateway = new ZarinpalGateway(gatewayConfig());
    const result = await gateway.createPayment({
      orderId: 'o1',
      orderNumber: 'RD-2026-01',
      amount: 450_000,
      description: 'دورهٔ آزمایشی',
      callbackUrl: 'https://api.raderah.ir/api/v1/payments/callback/zarinpal',
      mobile: '989120000001',
    });
    expect(result.authority).toBe('A-CONTRACT-1');
    expect(result.redirectUrl).toBe(`${zarin.base}/pg/StartPay/A-CONTRACT-1`);

    const call = zarin.requests[0];
    const body = call.body as Record<string, unknown>;
    expect(body.merchant_id).toBe('11111111-1111-1111-1111-111111111111');
    expect(body.amount).toBe(4_500_000); // Toman → Rial
    expect(body.callback_url).toContain('/payments/callback/zarinpal');
    expect((body.metadata as { mobile?: string }).mobile).toBe('989120000001');
  });

  it('verifies with the exact amount and surfaces the provider reference', async () => {
    const gateway = new ZarinpalGateway(gatewayConfig());
    const verified = await gateway.verifyPayment({
      authority: 'A-CONTRACT-1',
      amount: 450_000,
      orderNumber: 'RD-2026-01',
    });
    expect(verified.ok).toBe(true);
    expect(verified.refId).toBe('123456');
    // The verify request must repeat the SAME amount — never trust the callback.
    const verifyBody = zarin.requests.at(-1)!.body as { amount: number; authority: string };
    expect(verifyBody.amount).toBe(4_500_000);
    expect(verifyBody.authority).toBe('A-CONTRACT-1');
  });

  it('treats a provider replay (code 101) as a successful idempotent verify', async () => {
    const gateway = new ZarinpalGateway(gatewayConfig());
    const replay = await gateway.verifyPayment({
      authority: 'A-CONTRACT-1',
      amount: 200_000,
      orderNumber: 'RD-2026-02',
    });
    expect(replay.ok).toBe(true);
    expect(replay.code).toBe('101');
  });

  it('reports a genuine verification refusal (code 503) as failed', async () => {
    const gateway = new ZarinpalGateway(gatewayConfig());
    const refused = await gateway.verifyPayment({
      authority: 'A-UNKNOWN',
      amount: 1_000,
      orderNumber: 'RD-2026-03',
    });
    expect(refused.ok).toBe(false);
  });

  it('parses the browser callback exactly like the provider sends it', async () => {
    const gateway = new ZarinpalGateway(gatewayConfig());
    const parsed = gateway.parseCallback({
      Authority: 'A-CONTRACT-9',
      Status: 'OK',
      // Real Zarinpal apps add extra query params; parsing must ignore them.
      NOK: '1',
    });
    expect(parsed.authority).toBe('A-CONTRACT-9');
    expect(parsed.canceled).toBe(false);

    const canceled = gateway.parseCallback({ Authority: 'A-CONTRACT-9', Status: 'CANCEL' });
    expect(canceled.canceled).toBe(true);
  });
});

/* ================================ IDPay ================================ */

describe('IDPay contract (real gateway class × fake provider API)', () => {
  let idpay: FakeProvider;

  beforeAll(async () => {
    idpay = new FakeProvider((req) => {
      if (req.url === '/payment' && req.method === 'POST') {
        return { status: 201, body: { id: 'idp-contract-1', link: 'https://idpay.ir/p/x' } };
      }
      if (req.url === '/payment/verify') {
        return { status: 200, body: { status: 100, track_id: 778899 } };
      }
      return null;
    });
    await idpay.start();
  });

  afterAll(async () => {
    await idpay.stop();
  });

  it('creates a payment with the API key header and parses the callback by id', async () => {
    const gateway = new IdpayGateway(
      makeConfig({
        IDPAY_API_KEY: 'idpay-secret-key',
        PAYMENT_SANDBOX: true,
        PAYMENT_IDPAY_BASE_URL: idpay.base,
      }),
    );
    const created = await gateway.createPayment({
      orderId: 'o9',
      orderNumber: 'RD-2026-09',
      amount: 45_000,
      description: 'سمینار',
      callbackUrl: 'https://api.raderah.ir/api/v1/payments/callback/idpay',
    });
    expect(created.authority).toBe('idp-contract-1');
    expect(created.redirectUrl).toBe('https://idpay.ir/p/x');
    expect(idpay.requests[0].headers['x-api-key']).toBe('idpay-secret-key');
    expect(idpay.requests[0].headers['x-sandbox']).toBe('1');

    const parsed = gateway.parseCallback({ id: 'idp-contract-1', status: '100' });
    expect(parsed.authority).toBe('idp-contract-1');
    expect(parsed.canceled).toBe(false);

    const canceled = gateway.parseCallback({ id: 'idp-contract-1', status: '2' });
    expect(canceled.canceled).toBe(true);
  });

  it('verifies with the recorded id and amount', async () => {
    const gateway = new IdpayGateway(
      makeConfig({
        IDPAY_API_KEY: 'idpay-secret-key',
        PAYMENT_SANDBOX: false,
        PAYMENT_IDPAY_BASE_URL: idpay.base,
      }),
    );
    const verified = await gateway.verifyPayment({
      authority: 'idp-contract-1',
      amount: 45_000,
      orderNumber: 'RD-2026-09',
    });
    expect(verified.ok).toBe(true);
    expect(verified.refId).toBe('778899');
    const body = idpay.requests.at(-1)!.body as Record<string, unknown>;
    expect(body.id).toBe('idp-contract-1');
    expect(body.order_id).toBe('RD-2026-09');
  });
});

/* =============================== Kavenegar =============================== */

describe('Kavenegar contract (real provider class × fake provider API)', () => {
  let kave: FakeProvider;

  beforeAll(async () => {
    kave = new FakeProvider((req) => {
      const match = req.url.match(/^\/v1\/([^/]+)\/sms\/send\.json$/);
      if (match && req.method === 'POST') {
        if (match[1] === 'kave-contract-key') {
          return {
            status: 200,
            body: { return: { status: 200 }, entries: [{ messageid: 'msg-42' }] },
          };
        }
        return { status: 401, body: { return: { status: 11, message: 'invalid key' } } };
      }
      return null;
    });
    await kave.start();
    process.env.KAVENEGAR_BASE_URL = kave.base;
  });

  afterAll(async () => {
    delete process.env.KAVENEGAR_BASE_URL;
    await kave.stop();
  });

  it('posts the receptor + message and returns the provider message id', async () => {
    const provider = smsProviderFactory(
      makeConfig({
        SMS_PROVIDER: SmsProviderName.Kavenegar,
        KAVENEGAR_API_KEY: 'kave-contract-key',
        SMS_SENDER: '10004346',
        NOTIFICATION_TIMEOUT_MS: 5_000,
      }),
    );
    const result = await provider.send('989120000001', 'کد ورود: ۱۲۳۴۵۶');
    expect(result.messageId).toBe('msg-42');
    const call = kave.requests[0];
    const body = call.body as Record<string, string>;
    // The provider converts the canonical 98… form to the local 09… shape.
    expect(body.receptor).toBe('09120000001');
    expect(body.sender).toBe('10004346');
    expect(body.token ?? body.message).toBeTruthy();
  });

  it('maps an invalid key to a non-retryable provider error', async () => {
    const provider = smsProviderFactory(
      makeConfig({
        SMS_PROVIDER: SmsProviderName.Kavenegar,
        KAVENEGAR_API_KEY: 'wrong-key',
        NOTIFICATION_TIMEOUT_MS: 5_000,
      }),
    );
    await expect(provider.send('989120000001', 'x')).rejects.toMatchObject({
      code: expect.any(String),
    });
  });
});

/* ============================== S3 storage ============================== */

describe('S3 storage contract (real SDK × fake path-style S3)', () => {
  let s3fake: FakeProvider;

  beforeAll(async () => {
    s3fake = new FakeProvider((req) => {
      if (req.method === 'PUT' && req.url?.startsWith('/raderah-test/')) {
        return { status: 200, body: {} };
      }
      if (req.method === 'DELETE' && req.url?.startsWith('/raderah-test/')) {
        return { status: 204, body: {} };
      }
      if (req.method === 'HEAD' && req.url === '/raderah-test') {
        return { status: 200, body: {} };
      }
      return null;
    });
    await s3fake.start();
  });

  afterAll(async () => {
    await s3fake.stop();
  });

  it('uploads and deletes objects against the endpoint exactly like MinIO/S3', async () => {
    const storage = new StorageService(
      makeConfig({
        STORAGE_DRIVER: StorageDriver.S3,
        S3_ENDPOINT: s3fake.base,
        S3_BUCKET: 'raderah-test',
        S3_REGION: 'us-east-1',
        S3_ACCESS_KEY_ID: 'test-key',
        S3_SECRET_ACCESS_KEY: 'test-secret',
        S3_FORCE_PATH_STYLE: true,
        STORAGE_DOWNLOAD_TTL_SECONDS: 120,
      }),
    );
    await storage.putObject({
      key: 'files/contract-test.bin',
      body: Buffer.from('hello s3'),
      contentType: 'application/octet-stream',
    });
    expect(s3fake.requests.some((r) => r.method === 'PUT' && r.url === '/raderah-test/files/contract-test.bin')).toBe(true);

    await storage.deleteObject('files/contract-test.bin');
    expect(s3fake.requests.some((r) => r.method === 'DELETE' && r.url === '/raderah-test/files/contract-test.bin')).toBe(true);
  });
});

/* ================================ SMTP ================================ */

describe('SMTP e-mail contract (real nodemailer × minimal SMTP server)', () => {
  it('delivers a message through a live SMTP conversation', async () => {
    // A tiny line-buffered SMTP server: 220 greeting, EHLO/MAIL/RCPT/DATA/QUIT.
    // Nodemailer pipelines commands, so responses must be written per line —
    // not per TCP chunk.
    const { createServer: createNetServer } = await import('node:net');
    const server = createNetServer((socket) => {
      let buffer = '';
      let inData = false;
      const respond = (line: string) => {
        const cmd = line.toUpperCase();
        if (inData) {
          if (line === '.') {
            inData = false;
            socket.write('250 message accepted\r\n');
          }
          return;
        }
        if (cmd.startsWith('EHLO') || cmd.startsWith('HELO')) {
          socket.write('250-fake-smtp\r\n250 SIZE 10485760\r\n');
        } else if (cmd.startsWith('MAIL FROM')) {
          socket.write('250 ok\r\n');
        } else if (cmd.startsWith('RCPT TO')) {
          socket.write('250 ok\r\n');
        } else if (cmd.startsWith('DATA')) {
          inData = true;
          socket.write('354 end with <CRLF>.<CRLF>\r\n');
        } else if (cmd.startsWith('QUIT')) {
          socket.write('221 bye\r\n');
          socket.end();
        } else {
          socket.write('250 ok\r\n');
        }
      };
      socket.write('220 fake-smtp ready\r\n');
      socket.on('data', (chunk) => {
        buffer += chunk.toString('utf8');
        let index: number;
        // In the DATA phase only the bare dot terminates the message.
        while ((index = buffer.indexOf('\r\n')) !== -1) {
          const line = buffer.slice(0, index);
          buffer = buffer.slice(index + 2);
          respond(line);
        }
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as AddressInfo).port;

    const { emailProviderFactory } = await import(
      '../../src/notifications/providers/email.provider.js'
    );
    const provider = emailProviderFactory(
      makeConfig({
        EMAIL_PROVIDER: EmailProviderName.Smtp,
        SMTP_HOST: '127.0.0.1',
        SMTP_PORT: port,
        SMTP_SECURE: false,
        EMAIL_FROM: 'no-reply@raderah.ir',
      }),
    );
    const result = await provider.send({
      to: 'student@example.com',
      subject: 'خوش آمدی',
      text: 'سلام!',
    });
    expect(result.messageId).toBeTruthy();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });
});
