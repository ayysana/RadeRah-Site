import { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '../config/env.validation.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { HealthService } from './health.service.js';

describe('HealthService', () => {
  const buildService = (queryRawImpl: () => Promise<unknown>) => {
    const prisma = { $queryRaw: vi.fn(queryRawImpl) };
    const config = { get: vi.fn((key: string) => (key === 'NODE_ENV' ? 'test' : undefined)) };
    const service = new HealthService(
      prisma as unknown as PrismaService,
      config as unknown as ConfigService<EnvironmentVariables, true>,
    );
    return { service, prisma };
  };

  describe('getLiveness', () => {
    it('reports the service as alive without touching the database', async () => {
      const { service, prisma } = buildService(async () => []);

      const result = await service.getLiveness();

      expect(result.status).toBe('ok');
      expect(result.service).toBe('raderah-api');
      expect(result.environment).toBe('test');
      expect(result.uptimeSeconds).toBeGreaterThanOrEqual(0);
      expect(typeof result.timestamp).toBe('string');
      expect(prisma.$queryRaw).not.toHaveBeenCalled();
    });
  });

  describe('getReadiness', () => {
    it('reports the database as up when the query succeeds', async () => {
      const { service } = buildService(async () => [{ ok: 1 }]);

      const result = await service.getReadiness();

      expect(result.status).toBe('ok');
      expect(result.checks.database).toBe('up');
    });

    it('reports the database as down when the query fails', async () => {
      const { service } = buildService(async () => {
        throw new Error('connect ECONNREFUSED 127.0.0.1:5432');
      });

      const result = await service.getReadiness();

      expect(result.status).toBe('error');
      expect(result.checks.database).toBe('down');
    });
  });
});
