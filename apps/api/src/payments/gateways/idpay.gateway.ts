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

interface IdpayPaymentResponse {
  id?: string;
  link?: string;
  status?: number;
  track_id?: number | string;
  error_code?: number;
  error_message?: string;
}

/**
 * IDPay REST API v1.1 (https://idpay.ir/web-service/v1.1/).
 *
 * - Create: POST {base}/payment
 * - Verify: POST {base}/payment/verify
 *
 * Amounts are in Rial. Sandbox mode is toggled with the X-SANDBOX header.
 */
export class IdpayGateway implements PaymentGateway {
  readonly name = 'idpay';
  private readonly logger = new Logger(IdpayGateway.name);

  constructor(private readonly config: ConfigService<EnvironmentVariables, true>) {}

  private baseUrl(): string {
    const override = this.config.get('PAYMENT_IDPAY_BASE_URL', { infer: true });
    return override ? override.replace(/\/+$/, '') : 'https://api.idpay.ir/v1.1';
  }

  private headers(): Record<string, string> {
    const apiKey = this.config.get('IDPAY_API_KEY', { infer: true });
    if (!apiKey) throw new PaymentGatewayError('IDPAY_API_KEY is not configured');
    const sandbox = this.config.get('PAYMENT_SANDBOX', { infer: true });
    return {
      'content-type': 'application/json',
      accept: 'application/json',
      'X-API-KEY': apiKey,
      'X-SANDBOX': sandbox ? '1' : '0',
    };
  }

  async createPayment(input: CreatePaymentInput): Promise<CreatePaymentResult> {
    const body = {
      order_id: input.orderNumber,
      amount: input.amount * 10,
      ...(input.mobile ? { phone: input.mobile } : {}),
      ...(input.email ? { mail: input.email } : {}),
      desc: input.description,
      callback: input.callbackUrl,
    };
    const payload = await this.post('/payment', body);
    if (!payload.id || !payload.link) {
      throw new PaymentGatewayError(
        payload.error_message ?? 'IDPay payment request failed',
        String(payload.error_code ?? 'unknown'),
      );
    }
    return { authority: String(payload.id), redirectUrl: payload.link };
  }

  async verifyPayment(input: VerifyPaymentInput): Promise<VerifyPaymentResult> {
    const payload = await this.post('/payment/verify', {
      id: input.authority,
      order_id: input.orderNumber,
    });
    // 100 = verified, 101 = already verified.
    if (payload.status === 100 || payload.status === 101) {
      return {
        ok: true,
        refId: payload.track_id !== undefined ? String(payload.track_id) : undefined,
        code: String(payload.status),
      };
    }
    return {
      ok: false,
      code: String(payload.status ?? payload.error_code ?? 'unknown'),
      message: payload.error_message ?? 'IDPay verification failed',
    };
  }

  parseCallback(query: Record<string, unknown>): ParsedCallback {
    const status = queryString(query, 'status');
    return {
      authority: queryString(query, 'id'),
      canceled: status !== '100' && status !== '101',
    };
  }

  private async post(path: string, body: unknown): Promise<IdpayPaymentResponse> {
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl()}${path}`, {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      this.logger.warn(`IDPay request error: ${String(error)}`);
      throw new PaymentGatewayError('IDPay is unreachable');
    }
    try {
      return (await response.json()) as IdpayPaymentResponse;
    } catch {
      throw new PaymentGatewayError(
        `IDPay returned an invalid response (HTTP ${response.status})`,
      );
    }
  }
}
