import 'reflect-metadata';
import { randomBytes } from 'node:crypto';
import { hash } from '@node-rs/argon2';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';
import {
  base32Encode,
  encryptSecret,
  generateRecoveryCode,
  hmacHex,
} from '../common/crypto.js';

/**
 * Administrator bootstrap / rotation CLI.
 *
 *   node dist/scripts/create-admin.js --email ops@raderah.ir --role superadmin [--name "Ops"]
 *
 * - The Argon2id password hash, the encrypted TOTP secret and the HMAC
 *   hashes of ten one-time recovery codes are written to the database.
 * - The password, the base32 TOTP secret (for authenticator apps) and the
 *   recovery codes are printed to the terminal exactly once and never
 *   stored anywhere in plain form.
 * - No default password exists: omitting --password makes the CLI
 *   generate a 24-character one.
 * - An existing administrator with the same email is updated (password
 *   and MFA rotated, existing sessions revoked) — idempotent bootstrap.
 */

function arg(name: string): string | undefined {
  const argv = process.argv.slice(2);
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
}

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  const appSecret = process.env.APP_SECRET;
  const email = arg('email');
  const role = (arg('role') ?? 'admin').toUpperCase();
  const name = arg('name');

  if (!databaseUrl || !appSecret) {
    throw new Error('DATABASE_URL and APP_SECRET must be set.');
  }
  if (appSecret.length < 32 || appSecret.startsWith('change-me-')) {
    throw new Error('APP_SECRET must be a non-placeholder secret of at least 32 characters.');
  }
  if (!email) {
    throw new Error(
      'Usage: node dist/scripts/create-admin.js --email you@example.com --role admin|editor|superadmin [--name "Full Name"]',
    );
  }
  if (!['ADMIN', 'EDITOR', 'SUPERADMIN'].includes(role)) {
    throw new Error('--role must be admin, editor or superadmin.');
  }

  // 24-char generated password (or the one supplied by the operator).
  const password =
    arg('password') ?? base32Encode(randomBytes(18)).slice(0, 24).toLowerCase();

  const totpSecret = base32Encode(randomBytes(20));
  const recoveryCodes = Array.from({ length: 10 }, () =>
    generateRecoveryCode(),
  );

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: databaseUrl }),
  });

  try {
    const [firstName, ...rest] = (name ?? '').split(/\s+/).filter(Boolean);
    const existing = await prisma.user.findUnique({ where: { email } });

    const user = await prisma.user.upsert({
      where: { email },
      update: {
        passwordHash: await hash(password, {
          algorithm: 2,
          memoryCost: 19456,
          timeCost: 2,
          parallelism: 1,
        }),
        totpSecretEnc: encryptSecret(appSecret, totpSecret).ciphertext,
        totpEnabled: true,
        totpLastUsedCounter: null,
        pendingTotpSecretEnc: null,
        authVersion: { increment: 1 },
        failedLoginAttempts: 0,
        lockedUntil: null,
        role: role as 'ADMIN' | 'EDITOR' | 'SUPERADMIN',
        ...(existing ? {} : { email }),
        ...(firstName ? { firstName, lastName: rest.join(' ') || null } : {}),
      },
      create: {
        email,
        role: role as 'ADMIN' | 'EDITOR' | 'SUPERADMIN',
        passwordHash: await hash(password, {
          algorithm: 2,
          memoryCost: 19456,
          timeCost: 2,
          parallelism: 1,
        }),
        totpSecretEnc: encryptSecret(appSecret, totpSecret).ciphertext,
        totpEnabled: true,
        ...(firstName ? { firstName, lastName: rest.join(' ') || null } : {}),
      },
    });

    await prisma.recoveryCode.deleteMany({ where: { userId: user.id } });
    await prisma.recoveryCode.createMany({
      data: recoveryCodes.map((code) => ({
        userId: user.id,
        codeHash: hmacHex(appSecret, `rc:${code.toUpperCase()}`),
      })),
    });

    // Rotating credentials invalidates existing sessions.
    await prisma.session.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    const issuer = 'RadeRah';
    const label = encodeURIComponent(`${issuer}:${email}`);
    console.log('──────────────────────────────────────────────────────');
    console.log(`Administrator ${existing ? 'updated' : 'created'}: ${email}`);
    console.log(`Role: ${role}`);
    console.log('');
    console.log('One-time secrets — displayed now, never again:');
    console.log(`  Password:      ${password}`);
    console.log(`  TOTP secret:   ${totpSecret}`);
    console.log(`  Authenticator: otpauth://totp/${label}?secret=${totpSecret}&issuer=${issuer}`);
    console.log('');
    console.log('  Recovery codes (each usable once):');
    for (const code of recoveryCodes) console.log(`    ${code}`);
    console.log('──────────────────────────────────────────────────────');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(String(error));
  process.exit(1);
});
