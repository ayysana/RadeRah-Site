import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError, SESSION_EXPIRED_EVENT } from './api';

/** jsdom fetch mock — the api client must never touch the network here. */
function mockFetch(status: number, body: unknown): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      new Response(body === undefined ? '' : JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
      }),
    ),
  );
}

describe('api client', () => {
  beforeEach(() => {
    document.cookie = 'raderah_csrf=test-csrf-token-123; path=/';
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    document.cookie = 'raderah_csrf=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT';
  });

  it('sends the CSRF header on mutations when the cookie exists', async () => {
    mockFetch(200, { ok: true });
    await api.logout();
    const call = (fetch as ReturnType<typeof vi.fn>).mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(call[0]).toBe('/api/v1/auth/logout');
    const headers = call[1].headers as Record<string, string>;
    expect(headers['X-CSRF-Token']).toBe('test-csrf-token-123');
    expect(call[1].credentials).toBe('include');
  });

  it('parses error payloads into ApiError with the server message', async () => {
    mockFetch(400, { message: 'شمارهٔ موبایل معتبر نیست.' });
    const err = await api.requestOtp('02112345678').catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(400);
    expect(err.message).toBe('شمارهٔ موبایل معتبر نیست.');
  });

  it('falls back to a friendly message when the network fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      }),
    );
    const err = await api.requestOtp('09123456789').catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(0);
    expect(err.message).toMatch(/ارتباط با سرور/);
  });

  it('emits the session-expired event on 401 from an authenticated route', async () => {
    mockFetch(401, { message: 'Session expired' });
    const fired = vi.fn();
    window.addEventListener(SESSION_EXPIRED_EVENT, fired);

    await api.me().catch(() => undefined);
    expect(fired).toHaveBeenCalledTimes(1);
  });

  it('does NOT emit session-expired for the login endpoints themselves', async () => {
    mockFetch(401, { message: 'wrong code' });
    const fired = vi.fn();
    window.addEventListener(SESSION_EXPIRED_EVENT, fired);

    await api.verifyOtp('09123456789', '000000').catch(() => undefined);
    await api.adminLogin('x@y.z', 'password').catch(() => undefined);
    expect(fired).not.toHaveBeenCalled();
  });
});
