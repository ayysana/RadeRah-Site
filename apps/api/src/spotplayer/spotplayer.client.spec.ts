import type { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '../config/env.validation.js';
import { SpotplayerApiError, SpotplayerClient } from './spotplayer.client.js';
import { isCookieFresh } from './spotplayer.service.js';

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

const BASE_VALUES = {
  SPOTPLAYER_ENABLED: true,
  SPOTPLAYER_API_KEY: 'secret-api-key',
  SPOTPLAYER_API_BASE: 'https://panel.spotplayer.ir',
};

describe('SpotplayerClient', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('creates a license with the official headers and returns the key', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        _id: 'lic_1',
        key: 'license-key-abc',
        url: '/course/abc/',
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const client = new SpotplayerClient(makeConfig(BASE_VALUES));
    const result = await client.createLicense({
      course: ['sp_course_1'],
      name: '09120000000',
      watermark: { texts: [{ text: '09120000000' }] },
    });

    expect(result).toEqual({
      _id: 'lic_1',
      key: 'license-key-abc',
      url: '/course/abc/',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://panel.spotplayer.ir/license/edit/');
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({
      $API: 'secret-api-key',
      $LEVEL: '-1',
      'Content-Type': 'application/json',
    });
    expect(JSON.parse(init.body as string)).toMatchObject({
      course: ['sp_course_1'],
      name: '09120000000',
    });
  });

  it('surfaces SpotPlayer error messages', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(jsonResponse({ ex: { msg: 'اعتبار کافی نیست' } })),
    );
    const client = new SpotplayerClient(makeConfig(BASE_VALUES));
    await expect(
      client.createLicense({
        course: ['c'],
        name: 'n',
        watermark: { texts: [{ text: 't' }] },
      }),
    ).rejects.toMatchObject({
      code: 'SPOTPLAYER_ERROR',
      message: 'اعتبار کافی نیست',
    });
  });

  it('throws on non-OK HTTP responses', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(jsonResponse({ message: 'boom' }, 500)),
    );
    const client = new SpotplayerClient(makeConfig(BASE_VALUES));
    await expect(client.listCourses()).rejects.toBeInstanceOf(SpotplayerApiError);
  });

  it('refuses to call the API without a configured key', async () => {
    const client = new SpotplayerClient(
      makeConfig({ ...BASE_VALUES, SPOTPLAYER_API_KEY: '' }),
    );
    expect(client.isConfigured()).toBe(false);
    await expect(client.listCourses()).rejects.toMatchObject({
      code: 'NOT_CONFIGURED',
    });
  });

  it('edits an existing license (used for revocation)', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ ok: true }));
    vi.stubGlobal('fetch', fetchMock);
    const client = new SpotplayerClient(makeConfig(BASE_VALUES));
    await client.updateLicense('lic_1', {
      device: { p0: 0, p6: 0 },
    });
    const [url] = fetchMock.mock.calls[0] as [string];
    expect(url).toBe('https://panel.spotplayer.ir/license/edit/lic_1');
  });
});

describe('isCookieFresh', () => {
  it('reads the embedded hex expiry timestamp', () => {
    const expiry = (Date.now() + 60_000).toString(16).padStart(12, '0');
    const cookie = `${'a'.repeat(24)}${expiry}${'b'.repeat(72)}`;
    expect(cookie).toHaveLength(108);
    expect(isCookieFresh(cookie)).toBe(true);
  });

  it('rejects expired or malformed cookies', () => {
    const expiry = (Date.now() - 60_000).toString(16).padStart(12, '0');
    const stale = `${'a'.repeat(24)}${expiry}${'b'.repeat(72)}`;
    expect(isCookieFresh(stale)).toBe(false);
    expect(isCookieFresh('not-a-cookie')).toBe(false);
  });
});
