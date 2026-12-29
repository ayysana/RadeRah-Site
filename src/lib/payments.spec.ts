import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { newIdempotencyKey, paymentsApi } from "./payments";

function mockFetch(body: unknown): void {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    ),
  );
}

describe("payments api client", () => {
  beforeEach(() => {
    document.cookie = "raderah_csrf=csrf-456; path=/";
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    document.cookie = "raderah_csrf=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT";
  });

  it("reads the public gateway status", async () => {
    mockFetch({ enabled: false, gateway: "none", currency: "IRT" });
    const status = await paymentsApi.status();
    expect(status.enabled).toBe(false);
    const [url, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("/api/v1/payments/status");
    expect(init.method).toBe("GET");
  });

  it("creates an order with course ids and an idempotency key", async () => {
    mockFetch({ id: "o1", orderNumber: "RD-1", status: "PENDING" });
    await paymentsApi.createOrder(["c1", "c2"], { idempotencyKey: "order-key-1" });
    const [url, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("/api/v1/orders");
    expect(init.method).toBe("POST");
    expect(init.body).toBe(JSON.stringify({ courseIds: ["c1", "c2"] }));
    const headers = init.headers as Record<string, string>;
    expect(headers["Idempotency-Key"]).toBe("order-key-1");
    expect(headers["X-CSRF-Token"]).toBe("csrf-456");
  });

  it("initiates payment for an order and returns the redirect URL", async () => {
    mockFetch({ paymentId: "p1", authority: "A1", redirectUrl: "https://bank.example/pay", amount: 500_000 });
    const init = await paymentsApi.payOrder("o1", "pay-key-1");
    expect(init.redirectUrl).toBe("https://bank.example/pay");
    const [url, requestInit] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("/api/v1/orders/o1/pay");
    expect(requestInit.method).toBe("POST");
    expect((requestInit.headers as Record<string, string>)["Idempotency-Key"]).toBe("pay-key-1");
  });

  it("builds order list query strings", async () => {
    mockFetch({ items: [], page: 1, limit: 20, total: 0, totalPages: 1 });
    await paymentsApi.myOrders({ status: "PAID", page: 2, limit: 10 });
    const [url] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0] as unknown as [string];
    expect(url).toBe("/api/v1/orders/me?status=PAID&page=2&limit=10");
  });

  it("fetches an invoice by encoded order id", async () => {
    mockFetch({ id: "i1", invoiceNumber: "INV-RD-1" });
    await paymentsApi.invoice("order/1");
    const [url] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0] as unknown as [string];
    expect(url).toBe(`/api/v1/invoices/${encodeURIComponent("order/1")}`);
  });

  it("generates unique prefixed idempotency keys", () => {
    const a = newIdempotencyKey("order");
    const b = newIdempotencyKey("order");
    expect(a.startsWith("order-")).toBe(true);
    expect(a).not.toBe(b);
  });
});
