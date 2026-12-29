import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StoreProvider as Provider } from "../../lib/store";
import NotificationsTab from "./NotificationsTab";

const status = {
  sms: { provider: "kavenegar", configured: true },
  email: { provider: "smtp", configured: false },
  otpDelivery: "sms",
  maxAttempts: 3,
  autoRetry: true,
  retryDelayMs: 30000,
};

const template = {
  id: "t1",
  key: "payment_success",
  channel: "SMS" as const,
  subject: null,
  body: "پرداخت {{amount}} تومان با موفقیت انجام شد.",
  description: "رسید پرداخت",
  isActive: true,
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const notification = {
  id: "n1",
  userId: "u1",
  channel: "SMS" as const,
  templateKey: "payment_success",
  recipient: "0912***6789",
  subject: null,
  body: "پرداخت انجام شد.",
  status: "SENT" as const,
  attempts: 1,
  maxAttempts: 3,
  lastError: null,
  providerMessageId: "prov-1",
  scheduledAt: null,
  sentAt: "2026-01-02T00:00:00.000Z",
  createdAt: "2026-01-02T00:00:00.000Z",
  updatedAt: "2026-01-02T00:00:00.000Z",
  user: { id: "u1", firstName: "زهرا", lastName: "محمدی", phone: "09123456789", email: null },
};

function jsonResponse(body: unknown, statusCode = 200): Response {
  return new Response(JSON.stringify(body), {
    status: statusCode,
    headers: { "content-type": "application/json" },
  });
}

function mockApi() {
  const fetchMock = vi.fn(async (input: unknown, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method ?? "GET").toUpperCase();
    if (url.includes("/auth/me")) return jsonResponse({ message: "unauthorized" }, 401);
    if (url.includes("/admin/notifications/status")) return jsonResponse(status);
    if (url.includes("/admin/notifications/templates") && method === "PATCH") {
      return jsonResponse({ ...template, body: "ویرایش شد" });
    }
    if (url.includes("/admin/notifications/templates")) return jsonResponse([template]);
    if (url.includes("/admin/notifications/test")) {
      return jsonResponse({ ...notification, id: "n-test" });
    }
    if (url.includes("/admin/notifications")) {
      return jsonResponse({ items: [notification], page: 1, limit: 15, total: 1, totalPages: 1 });
    }
    return jsonResponse({ message: "not found" }, 404);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function renderTab() {
  return render(
    <Provider>
      <NotificationsTab />
    </Provider>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Admin notifications tab", () => {
  it("renders provider status, templates and the delivery log", async () => {
    mockApi();
    renderTab();

    expect((await screen.findAllByText("payment_success")).length).toBeGreaterThan(0);
    expect(screen.getByText("آماده")).toBeTruthy(); // SMS configured
    expect(screen.getAllByText("پیکربندی نشده").length).toBeGreaterThan(0); // email not configured
    expect(screen.getByText("0912***6789")).toBeTruthy();
    expect(screen.getAllByText("ارسال شد").length).toBeGreaterThan(0);
  });

  it("sends a test notification through the API", async () => {
    const fetchMock = mockApi();
    renderTab();
    await screen.findAllByText("payment_success");

    await userEvent.click(screen.getByRole("button", { name: /ارسال آزمایشی/ }));
    const recipient = screen.getByPlaceholderText("09123456789");
    await userEvent.type(recipient, "09121234567");
    await userEvent.click(screen.getByRole("button", { name: /^ارسال$/ }));

    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([url, init]) =>
            String(url).includes("/admin/notifications/test") &&
            (init as RequestInit | undefined)?.method === "POST",
        ),
      ).toBe(true),
    );
  });

  it("saves an edited template", async () => {
    const fetchMock = mockApi();
    renderTab();
    await screen.findAllByText("payment_success");

    await userEvent.click(screen.getAllByTitle("ویرایش قالب")[0]);
    const body = screen.getByDisplayValue(template.body);
    await userEvent.clear(body);
    await userEvent.type(body, "متن تازه");
    await userEvent.click(screen.getByRole("button", { name: "ذخیرهٔ قالب" }));

    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([url, init]) =>
            String(url).includes("/admin/notifications/templates/payment_success") &&
            (init as RequestInit | undefined)?.method === "PATCH",
        ),
      ).toBe(true),
    );
  });
});
