import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

describe('Health (e2e)', () => {
  let app: INestApplication;
  let prisma: { $queryRaw: ReturnType<typeof vi.fn>; $disconnect: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    // The notification template seed runs at boot; keep it a no-op here.
    prisma = {
      $queryRaw: vi.fn(),
      $disconnect: vi.fn(),
      notificationTemplate: { createMany: vi.fn(async () => ({ count: 0 })), findMany: vi.fn(async () => []) },
    } as unknown as typeof prisma;

    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(prisma)
      .compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('GET /api/v1/health returns the liveness report', () =>
    request(app.getHttpServer())
      .get('/api/v1/health')
      .expect(200)
      .expect((res) => {
        expect(res.body.status).toBe('ok');
        expect(res.body.service).toBe('raderah-api');
        expect(typeof res.body.uptimeSeconds).toBe('number');
      }));

  it('GET /api/v1/health/ready returns 200 when the database is reachable', async () => {
    prisma.$queryRaw.mockResolvedValueOnce([{ result: 1 }]);

    return request(app.getHttpServer())
      .get('/api/v1/health/ready')
      .expect(200)
      .expect((res) => {
        expect(res.body.status).toBe('ok');
        expect(res.body.checks.database).toBe('up');
      });
  });

  it('GET /api/v1/health/ready returns 503 when the database is unreachable', async () => {
    prisma.$queryRaw.mockRejectedValueOnce(
      new Error('connect ECONNREFUSED 127.0.0.1:5432'),
    );

    return request(app.getHttpServer())
      .get('/api/v1/health/ready')
      .expect(503)
      .expect((res) => {
        expect(res.body.status).toBe('error');
        expect(res.body.checks.database).toBe('down');
      });
  });
});
