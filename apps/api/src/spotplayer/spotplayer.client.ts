import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '../config/env.validation.js';
import type {
  SpotplayerCourseSummary,
  SpotplayerCreateLicensePayload,
  SpotplayerLicenseResponse,
  SpotplayerUpdateLicensePayload,
} from './spotplayer.types.js';

const REQUEST_TIMEOUT_MS = 10_000;

/**
 * Raised when SpotPlayer rejects a request or cannot be reached. The message
 * is safe to surface to administrators (it never contains the API key).
 */
export class SpotplayerApiError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status?: number,
  ) {
    super(message);
    this.name = 'SpotplayerApiError';
  }
}

/**
 * Thin server-side client for the official SpotPlayer API.
 *
 * Endpoints (see https://spotplayer.ir/help/api):
 *   POST {base}/license/edit/          — create a license
 *   POST {base}/license/edit/{id}      — edit a license (device/limit/name)
 *   GET  {base}/course/?p=0            — list courses
 *   GET  {base}/course/edit/{id}       — course detail
 *   GET  {base}/license/?p=0           — list licenses
 *
 * The API key is read from configuration on every call and is never logged.
 */
@Injectable()
export class SpotplayerClient {
  private readonly logger = new Logger(SpotplayerClient.name);

  constructor(
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  isEnabled(): boolean {
    return this.config.get('SPOTPLAYER_ENABLED', { infer: true }) === true;
  }

  isConfigured(): boolean {
    return this.isEnabled() && Boolean(this.apiKey());
  }

  private apiKey(): string | undefined {
    const key = this.config.get('SPOTPLAYER_API_KEY', { infer: true });
    return key && key.trim() ? key.trim() : undefined;
  }

  private baseUrl(): string {
    return this.config
      .get('SPOTPLAYER_API_BASE', { infer: true })
      .replace(/\/+$/, '');
  }

  private async request<T>(
    path: string,
    options: { method: 'GET' | 'POST'; body?: unknown } = { method: 'GET' },
  ): Promise<T> {
    const key = this.apiKey();
    if (!key) {
      throw new SpotplayerApiError(
        'NOT_CONFIGURED',
        'SpotPlayer API key is not configured.',
      );
    }

    const url = `${this.baseUrl()}${path}`;
    let response: Response;
    try {
      response = await fetch(url, {
        method: options.method,
        headers: {
          Accept: 'application/json',
          ...(options.body !== undefined
            ? { 'Content-Type': 'application/json' }
            : {}),
          $API: key,
          $LEVEL: '-1',
        },
        body:
          options.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      // Never log the request headers (they carry the API key).
      this.logger.error(
        `SpotPlayer request failed (${options.method} ${path}): ${describeError(error)}`,
      );
      throw new SpotplayerApiError(
        'NETWORK_ERROR',
        'SpotPlayer could not be reached.',
      );
    }

    const text = await response.text();
    let json: unknown = null;
    if (text) {
      try {
        json = JSON.parse(text);
      } catch {
        throw new SpotplayerApiError(
          'INVALID_RESPONSE',
          'SpotPlayer returned a non-JSON response.',
          response.status,
        );
      }
    }

    if (!response.ok) {
      const message =
        extractSpotplayerError(json) ??
        `SpotPlayer responded with HTTP ${response.status}.`;
      throw new SpotplayerApiError('HTTP_ERROR', message, response.status);
    }

    const ex = extractSpotplayerError(json);
    if (ex) {
      throw new SpotplayerApiError('SPOTPLAYER_ERROR', ex, response.status);
    }

    return json as T;
  }

  createLicense(
    payload: SpotplayerCreateLicensePayload,
  ): Promise<SpotplayerLicenseResponse> {
    return this.request<SpotplayerLicenseResponse>('/license/edit/', {
      method: 'POST',
      body: payload,
    });
  }

  updateLicense(
    licenseId: string,
    payload: SpotplayerUpdateLicensePayload,
  ): Promise<Record<string, unknown>> {
    return this.request<Record<string, unknown>>(
      `/license/edit/${encodeURIComponent(licenseId)}`,
      { method: 'POST', body: payload },
    );
  }

  listCourses(): Promise<SpotplayerCourseSummary[]> {
    return this.request<SpotplayerCourseSummary[]>('/course/?p=0');
  }

  getCourse(courseId: string): Promise<SpotplayerCourseSummary> {
    return this.request<SpotplayerCourseSummary>(
      `/course/edit/${encodeURIComponent(courseId)}`,
    );
  }

  listLicenses(): Promise<unknown> {
    return this.request<unknown>('/license/?p=0');
  }
}

function extractSpotplayerError(json: unknown): string | null {
  if (json && typeof json === 'object' && 'ex' in json) {
    const ex = (json as { ex?: { msg?: unknown } }).ex;
    if (ex && typeof ex === 'object' && typeof ex.msg === 'string') {
      return ex.msg;
    }
    if (typeof ex === 'string') return ex;
  }
  return null;
}

function describeError(error: unknown): string {
  if (error instanceof Error) {
    return error.name === 'TimeoutError' ? 'timeout' : error.message;
  }
  return String(error);
}
