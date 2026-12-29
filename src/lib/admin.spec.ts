import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { adminApi, roleAtLeast, ROLE_LABELS } from "./admin";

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

describe("admin role helpers", () => {
  it("ranks roles in hierarchy order", () => {
    expect(roleAtLeast("SUPERADMIN", "ADMIN")).toBe(true);
    expect(roleAtLeast("ADMIN", "ADMIN")).toBe(true);
    expect(roleAtLeast("EDITOR", "ADMIN")).toBe(false);
    expect(roleAtLeast("STUDENT", "EDITOR")).toBe(false);
    expect(roleAtLeast(null, "EDITOR")).toBe(false);
  });

  it("labels every role in Persian", () => {
    expect(ROLE_LABELS.STUDENT).toBe("دانش‌آموز");
    expect(ROLE_LABELS.SUPERADMIN).toBe("مدیر ارشد");
  });
});

describe("admin api client", () => {
  beforeEach(() => {
    document.cookie = "raderah_csrf=csrf-admin; path=/";
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    document.cookie = "raderah_csrf=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT";
  });

  it("builds the users list query string", async () => {
    mockFetch({ items: [], page: 1, limit: 15, total: 0, totalPages: 1 });
    await adminApi.users({ role: "STUDENT", status: "ACTIVE", search: "سارا", page: 2, limit: 15 });
    const [url] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0] as unknown as [string];
    expect(url).toContain("/api/v1/admin/users?");
    expect(url).toContain("role=STUDENT");
    expect(url).toContain("status=ACTIVE");
    expect(url).toContain("page=2");
  });

  it("sends CSRF header on admin mutations", async () => {
    mockFetch({ ok: true });
    await adminApi.revokeSessions("user-1");
    const [url, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("/api/v1/admin/users/user-1/revoke-sessions");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>)["X-CSRF-Token"]).toBe("csrf-admin");
  });

  it("uploads files as multipart FormData without forcing JSON content type", async () => {
    mockFetch({ id: "f1", title: "جزوه" });
    const fd = new FormData();
    fd.append("title", "جزوه");
    fd.append("file", new Blob(["hello"], { type: "text/plain" }), "note.txt");
    await adminApi.uploadFile(fd);
    const [url, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("/api/v1/admin/files");
    expect(init.method).toBe("POST");
    expect(init.body).toBeInstanceOf(FormData);
    const headers = init.headers as Record<string, string>;
    expect(headers["Content-Type"]).toBeUndefined();
    expect(headers["X-CSRF-Token"]).toBe("csrf-admin");
  });

  it("encodes setting keys in the URL", async () => {
    mockFetch({ key: "site.title", value: "x" });
    await adminApi.upsertSetting("site.title", { value: "سلام" });
    const [url, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("/api/v1/admin/settings/site.title");
    expect(init.method).toBe("PUT");
    expect(init.body).toBe(JSON.stringify({ value: "سلام" }));
  });

  it("refunds a payment with a JSON body", async () => {
    mockFetch({ ok: true });
    await adminApi.refundPayment("pay-1", { reason: "درخواست کاربر", revokeAccess: true });
    const [url, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("/api/v1/admin/payments/pay-1/refund");
    expect(init.method).toBe("POST");
    expect(init.body).toBe(JSON.stringify({ reason: "درخواست کاربر", revokeAccess: true }));
  });
});
