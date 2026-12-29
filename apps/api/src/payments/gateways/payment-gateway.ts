/**
 * Payment gateway abstraction.
 *
 * Every Iranian gateway (Zarinpal, IDPay, …) is wrapped behind this small
 * interface so the order/payment workflow in PaymentsService never talks
 * to a provider directly. Amounts are always in Toman at this boundary;
 * gateways that expect Rial convert internally (×10).
 */

export const PAYMENT_GATEWAY_CLIENT = Symbol('PAYMENT_GATEWAY_CLIENT');

export interface CreatePaymentInput {
  orderId: string;
  orderNumber: string;
  /** Amount in Toman. */
  amount: number;
  description: string;
  callbackUrl: string;
  mobile?: string;
  email?: string;
}

export interface CreatePaymentResult {
  /** Gateway-issued payment reference (Zarinpal Authority / IDPay id). */
  authority: string;
  /** Browser URL the customer must be redirected to. */
  redirectUrl: string;
}

export interface VerifyPaymentInput {
  authority: string;
  /** Amount in Toman — always read from the stored payment, never the callback. */
  amount: number;
  orderNumber: string;
}

export interface VerifyPaymentResult {
  ok: boolean;
  refId?: string;
  code?: string;
  message?: string;
}

export interface ParsedCallback {
  authority: string | null;
  /** True when the gateway told us the customer canceled / payment failed. */
  canceled: boolean;
}

export interface PaymentGateway {
  readonly name: string;
  createPayment(input: CreatePaymentInput): Promise<CreatePaymentResult>;
  verifyPayment(input: VerifyPaymentInput): Promise<VerifyPaymentResult>;
  parseCallback(query: Record<string, unknown>): ParsedCallback;
}

export class PaymentGatewayError extends Error {
  constructor(
    message: string,
    readonly code?: string,
  ) {
    super(message);
    this.name = 'PaymentGatewayError';
  }
}

export function queryString(
  query: Record<string, unknown>,
  key: string,
): string | null {
  const value = query[key];
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (typeof value === 'number') return String(value);
  return null;
}
