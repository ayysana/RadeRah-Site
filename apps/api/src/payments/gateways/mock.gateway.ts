import type {
  CreatePaymentInput,
  CreatePaymentResult,
  ParsedCallback,
  PaymentGateway,
  VerifyPaymentInput,
  VerifyPaymentResult,
} from './payment-gateway.js';
import { queryString } from './payment-gateway.js';

/**
 * Deterministic in-memory gateway used ONLY by automated tests. It is
 * rejected by environment validation in production, so it can never fake a
 * successful payment on a live deployment.
 *
 * Set `failNextVerify = true` to make the next verification fail, or use an
 * authority containing "FAIL" to simulate a declined payment.
 */
export class MockGateway implements PaymentGateway {
  readonly name = 'mock';
  failNextVerify = false;
  private counter = 0;

  async createPayment(input: CreatePaymentInput): Promise<CreatePaymentResult> {
    this.counter += 1;
    const authority = `MOCK-${input.orderNumber}-${this.counter}`;
    return {
      authority,
      redirectUrl: `${input.callbackUrl}?Authority=${encodeURIComponent(authority)}&Status=OK`,
    };
  }

  async verifyPayment(input: VerifyPaymentInput): Promise<VerifyPaymentResult> {
    const fail = this.failNextVerify || input.authority.includes('FAIL');
    this.failNextVerify = false;
    if (fail) {
      return { ok: false, code: 'MOCK_FAIL', message: 'Mock verification failed' };
    }
    return { ok: true, refId: `MOCKREF-${input.orderNumber}`, code: '100' };
  }

  parseCallback(query: Record<string, unknown>): ParsedCallback {
    return {
      authority: queryString(query, 'Authority'),
      canceled: queryString(query, 'Status') === 'CANCEL',
    };
  }
}
