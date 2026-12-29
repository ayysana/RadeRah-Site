import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  NOTIFICATION_CHANNEL_LABELS,
  NOTIFICATION_STATUS_LABELS,
  NOTIFICATION_STATUS_TONES,
  OTP_DELIVERY_LABELS,
  notificationsApi,
} from "./notifications";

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

describe("notification labels", () => {
  it("labels channels and statuses in Persian", () => {
    expect(NOTIFICATION_CHANNEL_LABELS.SMS).toBe("پیامک");
    expect(NOTIFICATION_CHANNEL_LABELS.EMAIL).toBe("ایمیل");
    expect(NOTIFICATION_STATUS_LABELS.SENT).toBe("ارسال شد");
    expect(NOTIFICATION_STATUS_TONES.FAILED).toBe("danger");
    expect(OTP_DELIVERY_LABELS.sms).toBe("پیامک");
  });
});

describe("notifications api client", () => {
  beforeEach(() => {
    document.cookie = "raderah_csrf=csrf-notify; path=/";
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    document.cookie = "raderah_csrf=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT";
  });

  it("builds the delivery log query string", async () => {
    mockFetch({ items: [], page: 1, limit: 15, total: 0, totalPages: 1 });
    await notificationsApi.list({ channel: "SMS", status: "FAILED", search: "سارا", page: 2 });
    const [url] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0] as unknown as [string];
    expect(url).toContain("/api/v1/admin/notifications?");
    expect(url).toContain("channel=SMS");
    expect(url).toContain("status=FAILED");
    expect(url).toContain("page=2");
  });

  it("sends CSRF header on template updates and retries", async () => {
    mockFetch({ ok: true });
    await notificationsApi.updateTemplate("enrollment_confirmed", { body: "x" });
    await notificationsApi.retry("notif-1");
    const calls = (fetch as ReturnType<typeof vi.fn>).mock.calls as unknown as Array<
      [string, RequestInit]
    >;
    expect(calls[0][0]).toBe(
      "/api/v1/admin/notifications/templates/enrollment_confirmed",
    );
    expect(calls[0][1].method).toBe("PATCH");
    expect((calls[0][1].headers as Record<string, string>)["X-CSRF-Token"]).toBe(
      "csrf-notify",
    );
    expect(calls[1][0]).toBe("/api/v1/admin/notifications/notif-1/retry");
    expect(calls[1][1].method).toBe("POST");
  });

  it("posts a test notification", async () => {
    mockFetch({ id: "n1", status: "SENT" });
    await notificationsApi.test({ channel: "EMAIL", recipient: "a@example.com" });
    const [url, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("/api/v1/admin/notifications/test");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({
      channel: "EMAIL",
      recipient: "a@example.com",
    });
  });
});
