import { HealthController } from './health.controller.js';
import type { LivenessResponse, ReadinessResponse } from './health.service.js';

describe('HealthController', () => {
  const liveness: LivenessResponse = {
    status: 'ok',
    service: 'raderah-api',
    environment: 'test',
    uptimeSeconds: 12,
    timestamp: '2026-12-28T00:00:00.000Z',
  };
  const readiness: ReadinessResponse = {
    status: 'ok',
    checks: { database: 'up', storage: 'up' },
    databaseLatencyMs: 4,
    timestamp: '2026-12-28T00:00:00.000Z',
  };

  const service = {
    getLiveness: vi.fn(async () => liveness),
    getReadiness: vi.fn(async () => readiness),
  };
  const controller = new HealthController(service as never);

  it('returns the liveness report', async () => {
    await expect(controller.getLiveness()).resolves.toEqual(liveness);
    expect(service.getLiveness).toHaveBeenCalled();
  });

  it('returns the readiness report', async () => {
    const res = { status: vi.fn() };

    await expect(controller.getReadiness(res as never)).resolves.toEqual(
      readiness,
    );
    expect(service.getReadiness).toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
  });

  it('flags 503 when the readiness report is not ok', async () => {
    service.getReadiness.mockResolvedValueOnce({
      ...readiness,
      status: 'error',
      checks: { database: 'down', storage: 'up' },
    });
    const res = { status: vi.fn() };

    const result = await controller.getReadiness(res as never);

    expect(result.status).toBe('error');
    expect(res.status).toHaveBeenCalledWith(503);
  });
});
