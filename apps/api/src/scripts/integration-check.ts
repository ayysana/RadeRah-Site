import 'reflect-metadata';
import { promises as fs } from 'node:fs';

/**
 * Phase 16 — live integration smoke check.
 *
 *   pnpm --filter @raderah/api build
 *   pnpm --filter @raderah/api check:integrations
 *   pnpm --filter @raderah/api check:integrations -- --send-sms 98912xxxxxxx
 *
 * Unlike the automated contract tests (test/integration/…), this script runs
 * against the REAL providers with the REAL credentials from apps/api/.env.
 * It never sends paid traffic: no payment is created, no license issued and
 * no SMS is sent unless you explicitly pass --send-sms <number>.
 *
 * Exit code is non-zero when an integration that the environment has
 * ENABLED fails its live probe — safe to use as a pre-launch gate.
 */

interface Row {
  label: string;
  configured: boolean;
  live: 'ok' | 'fail' | 'skipped' | 'disabled';
  detail: string;
}

const rows: Row[] = [];
const arg = (name: string) => {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
};

function env(key: string): string | undefined {
  const value = process.env[key];
  return value && value.trim() ? value.trim() : undefined;
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error('timeout')), ms)),
  ]);
}

async function main(): Promise<void> {
  // Load apps/api/.env like the API does (Prisma config loads it for us).
  const nodeEnv = env('NODE_ENV') ?? 'production';
  console.log(`raderah integration check — NODE_ENV=${nodeEnv}\n`);

  /* ------------------------------ database ------------------------------ */
  try {
    const url = env('DATABASE_URL');
    if (!url) throw new Error('DATABASE_URL is not set');
    const { PrismaPg } = await import('@prisma/adapter-pg');
    const { PrismaClient } = await import('../generated/prisma/client.js');
    const prisma = new PrismaClient({
      adapter: new (PrismaPg as new (o: { connectionString: string }) => unknown)({
        connectionString: url,
      }) as never,
    });
    await withTimeout(prisma.$queryRaw`SELECT 1`, 5_000);
    await prisma.$disconnect();
    rows.push({ label: 'database', configured: true, live: 'ok', detail: 'SELECT 1 answered' });
  } catch (error) {
    rows.push({ label: 'database', configured: false, live: 'fail', detail: String(error).slice(0, 160) });
  }

  /* ------------------------------- payments ------------------------------- */
  const gateway = env('PAYMENT_GATEWAY');
  const enabled = (env('PAYMENT_ENABLED') ?? 'false').toLowerCase() === 'true';
  const gatewayConfigured =
    (gateway === 'zarinpal' && Boolean(env('ZARINPAL_MERCHANT_ID'))) ||
    (gateway === 'idpay' && Boolean(env('IDPAY_API_KEY')));
  rows.push({
    label: 'payments',
    configured: Boolean(gatewayConfigured),
    live: enabled ? 'skipped' : 'disabled',
    detail: enabled
      ? 'gateway live probes create real charges — do one real sandbox purchase instead (see docs/integration-testing.md)'
      : `PAYMENT_ENABLED=false (gateway=${gateway ?? 'none'})`,
  });

  /* --------------------------------- SMS --------------------------------- */
  const smsProvider = env('SMS_PROVIDER');
  const smsTarget = arg('send-sms');
  if (smsProvider === 'kavenegar') {
    const apiKey = env('KAVENEGAR_API_KEY');
    if (!apiKey) {
      rows.push({ label: 'sms (kavenegar)', configured: false, live: 'fail', detail: 'KAVENEGAR_API_KEY missing' });
    } else if (smsTarget) {
      try {
        const form = new URLSearchParams({ receptor: smsTarget, token: 'پیامک آزمایشی رَدِ راه' });
        const res = await withTimeout(
          fetch(`https://api.kavenegar.com/v1/${encodeURIComponent(apiKey)}/sms/send.json`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: form.toString(),
          }),
          10_000,
        );
        const json = (await res.json()) as { return?: { status?: number; message?: string } };
        if (res.ok && json.return?.status === 200) {
          rows.push({ label: 'sms (kavenegar)', configured: true, live: 'ok', detail: `test SMS delivered to ${smsTarget}` });
        } else {
          rows.push({ label: 'sms (kavenegar)', configured: true, live: 'fail', detail: `provider answered ${json.return?.status}: ${json.return?.message ?? 'unknown'}` });
        }
      } catch (error) {
        rows.push({ label: 'sms (kavenegar)', configured: true, live: 'fail', detail: String(error).slice(0, 160) });
      }
    } else {
      rows.push({ label: 'sms (kavenegar)', configured: true, live: 'skipped', detail: 'pass --send-sms <number> to deliver a real test SMS' });
    }
  } else {
    rows.push({ label: `sms (${smsProvider ?? 'none'})`, configured: false, live: 'disabled', detail: 'no live provider selected' });
  }

  /* -------------------------------- e-mail -------------------------------- */
  const emailProvider = env('EMAIL_PROVIDER');
  if (emailProvider === 'smtp') {
    const host = env('SMTP_HOST');
    if (!host) {
      rows.push({ label: 'email (smtp)', configured: false, live: 'fail', detail: 'SMTP_HOST missing' });
    } else {
      try {
        const nodemailer = await import('nodemailer');
        const transporter = nodemailer.default.createTransport({
          host,
          port: Number(env('SMTP_PORT') ?? 587),
          secure: (env('SMTP_SECURE') ?? 'false').toLowerCase() === 'true',
          connectionTimeout: 5_000,
          ...(env('SMTP_USER')
            ? { auth: { user: env('SMTP_USER')!, pass: env('SMTP_PASS') ?? '' } }
            : {}),
        });
        await withTimeout(transporter.verify(), 6_000);
        transporter.close();
        rows.push({ label: 'email (smtp)', configured: true, live: 'ok', detail: `SMTP handshake with ${host} succeeded` });
      } catch (error) {
        rows.push({ label: 'email (smtp)', configured: true, live: 'fail', detail: String(error).slice(0, 160) });
      }
    }
  } else {
    rows.push({ label: `email (${emailProvider ?? 'none'})`, configured: false, live: 'disabled', detail: 'no live provider selected' });
  }

  /* -------------------------------- storage -------------------------------- */
  const storageDriver = env('STORAGE_DRIVER') ?? 'local';
  if (storageDriver === 's3') {
    const bucket = env('S3_BUCKET');
    if (!bucket) {
      rows.push({ label: 'storage (s3)', configured: false, live: 'fail', detail: 'S3_BUCKET missing' });
    } else {
      try {
        const { S3Client, HeadBucketCommand } = await import('@aws-sdk/client-s3');
        const client = new S3Client({
          region: env('S3_REGION') ?? 'us-east-1',
          ...(env('S3_ENDPOINT')
            ? { endpoint: env('S3_ENDPOINT'), forcePathStyle: true }
            : {}),
          credentials: {
            accessKeyId: env('S3_ACCESS_KEY_ID') ?? '',
            secretAccessKey: env('S3_SECRET_ACCESS_KEY') ?? '',
          },
        });
        await withTimeout(client.send(new HeadBucketCommand({ Bucket: bucket })), 6_000);
        client.destroy();
        rows.push({ label: 'storage (s3)', configured: true, live: 'ok', detail: `HeadBucket ${bucket} succeeded` });
      } catch (error) {
        rows.push({ label: 'storage (s3)', configured: true, live: 'fail', detail: String(error).slice(0, 160) });
      }
    }
  } else {
    const dir = env('STORAGE_LOCAL_DIR') ?? '/tmp/raderah-storage';
    try {
      await fs.mkdir(dir, { recursive: true });
      const probe = `${dir}/.probe-${Date.now()}`;
      await fs.writeFile(probe, 'ok');
      await fs.unlink(probe);
      rows.push({ label: 'storage (local)', configured: true, live: 'ok', detail: `${dir} is writable` });
    } catch (error) {
      rows.push({ label: 'storage (local)', configured: true, live: 'fail', detail: String(error).slice(0, 160) });
    }
  }

  /* ------------------------------- spotplayer ------------------------------- */
  if ((env('SPOTPLAYER_ENABLED') ?? 'false').toLowerCase() === 'true') {
    const apiKey = env('SPOTPLAYER_API_KEY');
    const base = env('SPOTPLAYER_API_BASE') ?? 'https://panel.spotplayer.ir';
    if (!apiKey) {
      rows.push({ label: 'spotplayer', configured: false, live: 'fail', detail: 'SPOTPLAYER_API_KEY missing while SPOTPLAYER_ENABLED=true' });
    } else {
      try {
        const res = await withTimeout(
          fetch(`${base.replace(/\/+$/, '')}/course/?p=0`, {
            headers: { Authorization: `apikey ${apiKey}` },
          }),
          8_000,
        );
        if (res.ok) {
          rows.push({ label: 'spotplayer', configured: true, live: 'ok', detail: `course list handshake with ${base} succeeded` });
        } else {
          rows.push({ label: 'spotplayer', configured: true, live: 'fail', detail: `panel answered HTTP ${res.status}` });
        }
      } catch (error) {
        rows.push({ label: 'spotplayer', configured: true, live: 'fail', detail: String(error).slice(0, 160) });
      }
    }
  } else {
    rows.push({ label: 'spotplayer', configured: Boolean(env('SPOTPLAYER_API_KEY')), live: 'disabled', detail: 'SPOTPLAYER_ENABLED=false' });
  }

  /* --------------------------------- report --------------------------------- */
  const labelWidth = Math.max(...rows.map((r) => r.label.length));
  console.log(
    rows
      .map(
        (r) =>
          `  ${r.label.padEnd(labelWidth)}  ${{
            ok: '✅ ok      ',
            fail: '❌ fail    ',
            skipped: '⏭️  skipped ',
            disabled: '💤 disabled',
          }[r.live]}  ${r.detail}`,
      )
      .join('\n'),
  );

  const enabledFailures = rows.filter(
    (r) => r.live === 'fail' && (r.configured || r.label === 'database'),
  );
  console.log('');
  if (enabledFailures.length > 0) {
    console.error(`integration check FAILED: ${enabledFailures.length} enabled integration(s) failed.`);
    process.exitCode = 1;
  } else {
    console.log('integration check passed.');
  }
}

const invokedDirectly =
  process.argv[1]?.endsWith('integration-check.js') ||
  process.argv[1]?.endsWith('integration-check.ts');
if (invokedDirectly) {
  void main();
}
