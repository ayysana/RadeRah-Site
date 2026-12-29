import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '../../config/env.validation.js';
import {
  PaymentGatewayError,
  queryString,
  type CreatePaymentInput,
  type CreatePaymentResult,
  type ParsedCallback,
  type PaymentGateway,
  type VerifyPaymentInput,
  type VerifyPaymentResult,
} from './payment-gateway.js';

const REQUEST_TIMEOUT_MS = 15_000;

interface ZarinpalEnvelope<T> {
  data?: T;
  errors?: { code?: number; message?: string } | unknown[];
}

/**
 * Zarinpal REST API v4 (https://docs.zarinpal.com).
 *
 * - Request: POST {base}/pg/v4/payment/request.json
 * - StartPay: {base}/pg/StartPay/{authority}
 * - Verify:  POST {base}/pg/v4/payment/verify.json
 *
 * Zarinpal expects amounts in Rial, so Toman values are multiplied by 10.
 */
export class ZarinpalGateway implements PaymentGateway {
  readonly name = 'zarinpal';
  private readonly logger = new Logger(ZarinpalGateway.name);

  constructor(private readonly config: ConfigService<EnvironmentVariables, true>) {}

  private baseUrl(): string {
    const override = this.config.get('PAYMENT_ZARINPAL_BASE_URL', { infer: true });
    if (override) return override.replace(/\/+$/, '');
    const sandbox = this.config.get('PAYMENT_SANDBOX', { infer: true });
    return sandbox
      ? 'https://sandbox.zarinpal.com'
      : 'https://payment.zarinpal.com';
  }

  private merchantId(): string {
    const merchantId = this.config.get('ZARINPAL_MERCHANT_ID', { infer: true });
    if (!merchantId) {
      throw new PaymentGatewayError('ZARINPAL_MERCHANT_ID is not configured');
    }
    return merchantId;
  }

  async createPayment(input: CreatePaymentInput): Promise<CreatePaymentResult> {
    const body = {
      merchant_id: this.merchantId(),
      amount: input.amount * 10,
      callback_url: input.callbackUrl,
      description: input.description,
      metadata: {
        ...(input.mobile ? { mobile: input.mobile } : {}),
        ...(input.email ? { email: input.email } : {}),
      },
    };
    const response = await this.post<{ code?: number; authority?: string; message?: string }>(
      '/pg/v4/payment/request.json',
      body,
    );
    const data = response.data;
    if (!data?.authority || data.code !== 100) {
      const error = Array.isArray(response.errors)
        ? undefined
        : (response.errors as { code?: number; message?: string } | undefined);
      throw new PaymentGatewayError(
        data?.message ?? error?.message ?? 'Zarinpal payment request failed',
        String(data?.code ?? error?.code ?? 'unknown'),
      );
    }
    return {
      authority: data.authority,
      redirectUrl: `${this.baseUrl()}/pg/StartPay/${data.authority}`,
    };
  }

  async verifyPayment(input: VerifyPaymentInput): Promise<VerifyPaymentResult> {
    const body = {
      merchant_id: this.merchantId(),
      amount: input.amount * 10,
      authority: input.authority,
    };
    const response = await this.post<{ code?: number; ref_id?: number; message?: string }>(
      '/pg/v4/payment/verify.json',
      body,
    );
    const data = response.data;
    const code = data?.code;
    // 100 = verified, 101 = already verified (idempotent replay).
    if (code === 100 || code === 101) {
      return {
        ok: true,
        refId: data?.ref_id !== undefined ? String(data.ref_id) : undefined,
        code: String(code),
      };
    }
    const error = Array.isArray(response.errors)
      ? undefined
      : (response.errors as { code?: number; message?: string } | undefined);
    return {
      ok: false,
      code: String(code ?? error?.code ?? 'unknown'),
      message: data?.message ?? error?.message ?? 'Zarinpal verification failed',
    };
  }

  parseCallback(query: Record<string, unknown>): ParsedCallback {
    return {
      authority: queryString(query, 'Authority'),
      canceled: queryString(query, 'Status') !== 'OK',
    };
  }

  private async post<T>(path: string, body: unknown): Promise<ZarinpalEnvelope<T>> {
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl()}${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      this.logger.warn(`Zarinpal request error: ${String(error)}`);
      throw new PaymentGatewayError('Zarinpal is unreachable');
    }
    let payload: ZarinpalEnvelope<T>;
    try {
      payload = (await response.json()) as ZarinpalEnvelope<T>;
    } catch {
      throw new PaymentGatewayError(
        `Zarinpal returned an invalid response (HTTP ${response.status})`,
      );
    }
    if (!response.ok && !payload.data) {
      throw new PaymentGatewayError(
        `Zarinpal HTTP error ${response.status}`,
        String(response.status),
      );
    }
    return payload;
  }
}
