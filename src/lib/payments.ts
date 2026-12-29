import { request } from "./api";
import type { Paginated } from "./platform";

export type ApiOrderStatus =
  | "PENDING"
  | "PAID"
  | "FAILED"
  | "CANCELED"
  | "REFUNDED";

export type ApiPaymentStatusValue =
  | "INITIATED"
  | "VERIFIED"
  | "FAILED"
  | "REFUNDED"
  | "CANCELED";

export interface ApiGatewayStatus {
  enabled: boolean;
  gateway: string;
  currency: string;
}

export interface ApiOrderItem {
  id: string;
  courseId: string | null;
  seminarRegistrationId: string | null;
  consultationBookingId: string | null;
  kind: "COURSE" | "SEMINAR" | "CONSULTATION" | "OTHER";
  title: string;
  unitPrice: number;
  quantity: number;
}

export interface ApiPayment {
  id: string;
  orderId: string;
  gateway: string;
  authority: string | null;
  redirectUrl: string | null;
  refId: string | null;
  amount: number;
  status: ApiPaymentStatusValue;
  errorCode: string | null;
  errorMessage: string | null;
  verifiedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ApiInvoiceSummary {
  id: string;
  invoiceNumber: string;
  issuedAt: string;
}

export interface ApiOrder {
  id: string;
  orderNumber: string;
  userId: string;
  status: ApiOrderStatus;
  subtotal: number;
  discount: number;
  total: number;
  currency: string;
  paymentMethod: string | null;
  discountCode: string | null;
  paidAt: string | null;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
  items: ApiOrderItem[];
  payments: ApiPayment[];
  invoice: ApiInvoiceSummary | null;
}

/** Checkout discount preview (Phase 13). */
export interface ApiDiscountPreview {
  code: string;
  type: "PERCENT" | "FIXED";
  value: number;
  discount: number;
  total: number;
}

export interface ApiPaymentInit {
  paymentId: string;
  authority: string;
  redirectUrl: string;
  amount: number;
}

export interface ApiInvoiceDetail {
  id: string;
  invoiceNumber: string;
  issuedAt: string;
  orderId: string;
  orderNumber: string;
  snapshot: {
    orderNumber: string;
    issuedAt: string;
    buyer: { name: string | null; phone: string | null; email: string | null };
    items: Array<{
      courseId: string | null;
      title: string;
      unitPrice: number;
      quantity: number;
    }>;
    subtotal: number;
    discount: number;
    total: number;
    currency: string;
    payment: {
      gateway: string;
      refId: string | null;
      verifiedAt: string;
    } | null;
  };
}

export interface ApiMyPayment extends ApiPayment {
  order: { id: string; orderNumber: string; status: ApiOrderStatus; total: number };
}

export interface ApiMyInvoice {
  id: string;
  invoiceNumber: string;
  issuedAt: string;
  order: { id: string; orderNumber: string; status: ApiOrderStatus; total: number };
  snapshot: unknown;
}

/** A fresh idempotency key so retries of the same click cannot double-charge. */
export function newIdempotencyKey(prefix: string): string {
  const random =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `${prefix}-${random}`;
}

export const paymentsApi = {
  status: () => request<ApiGatewayStatus>("/payments/status"),

  createOrder: (
    courseIds: string[],
    opts: { discountCode?: string; idempotencyKey?: string } = {},
  ) =>
    request<ApiOrder>("/orders", {
      method: "POST",
      body: {
        courseIds,
        ...(opts.discountCode ? { discountCode: opts.discountCode } : {}),
      },
      headers: opts.idempotencyKey ? { "Idempotency-Key": opts.idempotencyKey } : undefined,
    }),

  /** Preview a discount code for an amount without creating an order. */
  checkDiscount: (code: string, amount: number) =>
    request<ApiDiscountPreview>("/payments/discounts/check", {
      method: "POST",
      body: { code, amount },
    }),

  myOrders: (params: { status?: ApiOrderStatus; page?: number; limit?: number } = {}) => {
    const search = new URLSearchParams();
    if (params.status) search.set("status", params.status);
    if (params.page) search.set("page", String(params.page));
    if (params.limit) search.set("limit", String(params.limit));
    const qs = search.toString();
    return request<Paginated<ApiOrder>>(`/orders/me${qs ? `?${qs}` : ""}`);
  },

  order: (id: string) => request<ApiOrder>(`/orders/${encodeURIComponent(id)}`),

  payOrder: (id: string, idempotencyKey?: string) =>
    request<ApiPaymentInit>(`/orders/${encodeURIComponent(id)}/pay`, {
      method: "POST",
      headers: idempotencyKey ? { "Idempotency-Key": idempotencyKey } : undefined,
    }),

  cancelOrder: (id: string) =>
    request<ApiOrder>(`/orders/${encodeURIComponent(id)}/cancel`, { method: "POST" }),

  myPayments: () => request<ApiMyPayment[]>("/payments/me"),

  myInvoices: () => request<ApiMyInvoice[]>("/invoices/me"),

  invoice: (orderId: string) =>
    request<ApiInvoiceDetail>(`/invoices/${encodeURIComponent(orderId)}`),
};
