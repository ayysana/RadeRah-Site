import 'reflect-metadata';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';

const studentPhone = '989120000001';
const adminEmail = 'admin.local@raderah.test';

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  if (process.env.NODE_ENV !== 'development' || !databaseUrl) {
    throw new Error('Local accounts require NODE_ENV=development and DATABASE_URL.');
  }
  const database = new URL(databaseUrl);
  if (!['localhost', '127.0.0.1', '[::1]'].includes(database.hostname)) {
    throw new Error('Local accounts require a PostgreSQL database on localhost.');
  }
  if (process.env.OTP_DELIVERY !== 'console') {
    throw new Error('Set OTP_DELIVERY=console in apps/api/.env for local login.');
  }

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: databaseUrl }),
  });
  try {
    const existingStudent = await prisma.user.findUnique({ where: { phone: studentPhone } });
    if (existingStudent && existingStudent.role !== 'STUDENT') {
      throw new Error('The local student phone belongs to a staff account; choose another database.');
    }
    if (!existingStudent) {
      await prisma.user.create({
        data: { phone: studentPhone, firstName: 'کاربر آزمایشی', role: 'STUDENT' },
      });
    }
    console.log('Local student: 09120000001 (OTP is printed in the API terminal).');

    const existingAdmin = await prisma.user.findUnique({ where: { email: adminEmail } });
    if (existingAdmin) {
      console.log('Local admin already exists; its credentials were not changed.');
      return;
    }
    const result = spawnSync(process.execPath, [
      fileURLToPath(new URL('./create-admin.js', import.meta.url)),
      '--email', adminEmail, '--role', 'superadmin', '--name', 'Local Admin',
    ], { stdio: 'inherit', env: process.env });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error('Local admin creation failed.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(String(error));
  process.exitCode = 1;
});
