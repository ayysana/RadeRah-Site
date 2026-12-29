import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { StoreProvider } from "../../lib/store";
import type { ApiOverview, ApiSupportRequest, ApiUserRow } from "../../lib/admin";
import { num } from "../../lib/data";

vi.mock("../../lib/api", async () => {
  const actual = await vi.importActual<typeof import("../../lib/api")>("../../lib/api");
  return { ...actual, api: { ...actual.api, me: vi.fn() } };
});

const adminApi = vi.hoisted(() => ({
  overview: vi.fn(),
  users: vi.fn(),
  updateUser: vi.fn(),
  staff: vi.fn(),
  settings: vi.fn(),
  setSetting: vi.fn(),
  resetSetting: vi.fn(),
  auditLogs: vi.fn(),
  auditActions: vi.fn(),
  categories: vi.fn(),
  instructors: vi.fn(),
  courses: vi.fn(),
  contentCategories: vi.fn(),
  articles: vi.fn(),
  files: vi.fn(),
  paymentStatus: vi.fn(),
  spotplayerStatus: vi.fn(),
  supportRequests: vi.fn(),
  setSupportStatus: vi.fn(),
}));

vi.mock("../../lib/admin", async () => {
  const actual = await vi.importActual<typeof import("../../lib/admin")>("../../lib/admin");
  return { ...actual, admin: { ...(actual.admin as object), ...adminApi } };
});

import { api } from "../../lib/api";
import AdminShell, { AdminIndex } from "./AdminShell";
import Overview from "./Overview";
import Students from "./Students";
import Settings from "./Settings";
import Requests from "./Requests";

const me = api.me as unknown as ReturnType<typeof vi.fn>;

function mountAs(role: "EDITOR" | "ADMIN" | "SUPERADMIN", path = "/admin/overview") {
  me.mockResolvedValue({ user: { id: "u1", name: "مدیر آزمایشی", email: "ops@raderah.test", phone: null, role, totpEnabled: true, createdAt: new Date().toISOString() } });
  return render(
    <StoreProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/admin" element={<AdminShell />}>
            <Route index element={<AdminIndex />} />
            <Route path="overview" element={<Overview />} />
            <Route path="students" element={<Students />} />
            <Route path="settings" element={<Settings />} />
            <Route path="requests" element={<Requests />} />
            <Route path="*" element={<p>other-tab</p>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </StoreProvider>,
  );
}

const paged = <T,>(items: T[]) => ({ items, page: 1, limit: 20, total: items.length, totalPages: 1 });

describe("admin shell — role-aware navigation", () => {
  beforeEach(() => vi.clearAllMocks());

  it("hides administration tabs from editors and keeps content tabs", async () => {
    adminApi.courses.mockResolvedValue(paged([]));
    adminApi.categories.mockResolvedValue({ categories: [] });
    adminApi.instructors.mockResolvedValue([]);
    mountAs("EDITOR", "/admin/courses");
    await waitFor(() => expect(me).toHaveBeenCalled());
    expect(await screen.findByText("دوره‌ها و دسته‌ها")).toBeTruthy();
    expect(screen.queryByText("کارکنان و نقش‌ها")).toBeNull();
    expect(screen.queryByText("دانشجوها")).toBeNull();
    expect(screen.queryByText("سفارش‌ها و پرداخت‌ها")).toBeNull();
    expect(screen.getByText("مقالات و فایل‌ها")).toBeTruthy();
  });

  it("shows every tab to a superadmin", async () => {
    mountAs("SUPERADMIN", "/admin/staff");
    adminApi.staff.mockResolvedValue(paged([]));
    await waitFor(() => expect(me).toHaveBeenCalled());
    for (const label of ["نمای کلی", "دانشجوها", "کارکنان و نقش‌ها", "دوره‌ها و دسته‌ها", "ثبت‌نام‌ها", "مقالات و فایل‌ها", "سفارش‌ها و پرداخت‌ها", "لایسنس‌های ویدیو", "گزارش فعالیت", "تنظیمات سیستم"]) {
      expect(screen.getByText(label)).toBeTruthy();
    }
    expect(screen.getByText("سوپرادمین")).toBeTruthy();
  });

  it("redirects /admin to the first tab the role may open", async () => {
    mountAs("EDITOR", "/admin");
    await waitFor(() => expect(me).toHaveBeenCalled());
    expect(await screen.findByText("other-tab")).toBeTruthy();
    adminApi.courses.mockResolvedValue(paged([]));
    adminApi.categories.mockResolvedValue({ categories: [] });
    adminApi.instructors.mockResolvedValue([]);
    await waitFor(() => expect(screen.queryByText("دوره‌ها و دسته‌ها")).toBeTruthy());
  });
});

describe("overview — real statistics only", () => {
  const overview: ApiOverview = {
    generatedAt: "2026-12-29T10:00:00.000Z",
    users: { students: 42, staff: 3, newStudentsToday: 2, newStudents30d: 11, disabledAccounts: 1 },
    courses: { total: 7, byStatus: { PUBLISHED: 5, DRAFT: 2 }, categories: 4, instructors: 2 },
    enrollments: { total: 90, active: 80, byStatus: { ACTIVE: 80, REVOKED: 10 }, new30d: 12 },
    content: { articles: { PUBLISHED: 3 }, files: { PUBLISHED: 8 }, totalDownloads: 120, pendingReviews: 4 },
    payments: { grossVerified: 9_000_000, refunded: 500_000, netRevenue: 8_500_000, ordersByStatus: { PAID: 30, PENDING: 2 }, paidOrders30d: 9, revenue30d: 2_700_000, needsRefundCount: 1, gatewayEnabled: false },
    video: { licensesByStatus: { ACTIVE: 20 }, configured: false },
    support: { byStatus: { NEW: 2, READ: 1, ANSWERED: 5 }, newCount: 2, open: 3 },
    series: Array.from({ length: 30 }, (_, i) => ({ date: `2026-12-${String(i + 1).padStart(2, "0")}`, students: i % 4, orders: i % 3, revenue: i * 1000 })),
    recentActivity: [{ id: "a1", action: "payment.verified", entityType: "payment", entityId: "abcdef123456", createdAt: "2026-12-29T09:00:00.000Z", user: { id: "u9", name: "مدیر", email: null, role: "ADMIN" } }],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    adminApi.overview.mockResolvedValue(overview);
  });

  it("renders the figures returned by the API", async () => {
    mountAs("ADMIN");
    expect(await screen.findByText("درآمد خالص (تومان)")).toBeTruthy();
    expect(screen.getByText(num(8_500_000))).toBeTruthy();
    expect(screen.getByText("۴۲")).toBeTruthy();
    expect(screen.getAllByText("۵").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("payment.verified")).toBeTruthy();
    expect(screen.getByText(/درگاه:/).textContent).toContain("غیرفعال");
    expect(adminApi.overview).toHaveBeenCalledTimes(1);
  });

  it("shows the error state with a retry when the request fails", async () => {
    adminApi.overview.mockRejectedValueOnce(new Error("خطای سرور"));
    mountAs("ADMIN");
    expect(await screen.findByText("خطای سرور")).toBeTruthy();
    fireEvent.click(screen.getByText("تلاش دوباره"));
    await waitFor(() => expect(adminApi.overview).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("۴۲")).toBeTruthy();
  });
});

describe("students — search, empty and detail states", () => {
  const row: ApiUserRow = {
    id: "s1", email: null, phone: "989121234567", firstName: "سارا", lastName: "محمدی", name: "سارا محمدی",
    role: "STUDENT", status: "ACTIVE", totpEnabled: false, createdAt: "2026-12-01T00:00:00.000Z", lastLoginAt: null, lockedUntil: null,
    activeSessions: 1, enrollmentCount: 2, orderCount: 1,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    adminApi.users.mockResolvedValue(paged([row]));
  });

  it("lists students from the API and passes the search term", async () => {
    mountAs("ADMIN", "/admin/students");
    expect(await screen.findByText("سارا محمدی")).toBeTruthy();
    expect(screen.getByText("2 / 1")).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText(/جستجو بر اساس نام/), { target: { value: "سارا" } });
    await waitFor(() => expect(adminApi.users).toHaveBeenCalledWith(expect.objectContaining({ role: "STUDENT", search: "سارا" })), { timeout: 3000 });
  });

  it("renders the empty state when there are no students", async () => {
    adminApi.users.mockResolvedValue(paged([]));
    mountAs("ADMIN", "/admin/students");
    expect(await screen.findByText("دانشجویی پیدا نشد")).toBeTruthy();
  });

  it("blocks a student and updates the row in place", async () => {
    adminApi.updateUser.mockResolvedValue({ ...row, status: "DISABLED", activeSessions: 0 });
    mountAs("ADMIN", "/admin/students");
    expect(await screen.findByText("سارا محمدی")).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByText("مسدود کردن"));
    });
    await waitFor(() => expect(adminApi.updateUser).toHaveBeenCalledWith("s1", { status: "DISABLED" }));
    expect(await screen.findByText("مسدود", { selector: "span" })).toBeTruthy();
    expect(screen.getByText("رفع مسدودی")).toBeTruthy();
  });
});

describe("settings — scoped editing", () => {
  const settings = [
    { key: "site.supportPhone", value: "", defaultValue: "", isDefault: true, type: "phone", label: "تلفن پشتیبانی", description: "", public: true, superadminOnly: false, updatedAt: null, updatedBy: null },
    { key: "platform.maintenanceMode", value: false, defaultValue: false, isDefault: true, type: "boolean", label: "حالت نگهداری سایت", description: "", public: false, superadminOnly: true, updatedAt: null, updatedBy: null },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    adminApi.settings.mockResolvedValue({ settings });
    adminApi.setSetting.mockResolvedValue({ setting: { ...settings[0], value: "989121234567", isDefault: false } });
  });

  it("lets an administrator edit ordinary settings", async () => {
    mountAs("ADMIN", "/admin/settings");
    expect(await screen.findByText("تلفن پشتیبانی")).toBeTruthy();
    fireEvent.change(screen.getByDisplayValue(""), { target: { value: "09121234567" } });
    fireEvent.click(screen.getAllByText("ذخیره")[0]);
    await waitFor(() => expect(adminApi.setSetting).toHaveBeenCalledWith("site.supportPhone", "09121234567"));
  });

  it("locks superadmin-only settings for administrators", async () => {
    mountAs("ADMIN", "/admin/settings");
    expect(await screen.findByText(/فقط سوپرادمین می‌تواند/)).toBeTruthy();
    expect(screen.queryByText("روشن")).toBeNull();
    expect(adminApi.setSetting).not.toHaveBeenCalledWith("platform.maintenanceMode", expect.anything());
  });
});

describe("support requests inbox", () => {
  const request: ApiSupportRequest = {
    id: "r1", kind: "CONSULTATION", status: "NEW", name: "نگار موسوی", email: null, phone: "989120000001",
    subject: "درخواست مشاوره با دکتر آرش کمالی — پایهٔ دوازدهم", body: "برنامهٔ هفتگی می‌خواهم.", reply: null, userId: "s1",
    details: { counselorId: "c1", counselorName: "دکتر آرش کمالی", fieldId: "exp", grade: "دوازدهم", date: "2027-01-05", time: "17:30", format: "online", quotedPrice: 450_000 },
    ipAddress: null, userAgent: null, readAt: null, createdAt: "2026-12-29T09:00:00.000Z", updatedAt: "2026-12-29T09:00:00.000Z",
  };

  beforeEach(() => {
    vi.clearAllMocks();
    adminApi.supportRequests.mockResolvedValue({ items: [request], page: 1, limit: 25, total: 1, totalPages: 1, newCount: 1 });
    adminApi.setSupportStatus.mockResolvedValue({ ...request, status: "ANSWERED", reply: "جلسه تأیید شد." });
  });

  it("lists requests from the API with the kind and status labels", async () => {
    mountAs("ADMIN", "/admin/requests");
    expect(await screen.findByText("درخواست مشاوره با دکتر آرش کمالی — پایهٔ دوازدهم")).toBeTruthy();
    expect(screen.getByText((_, el) => el?.tagName === "SPAN" && el.textContent === "درخواست مشاوره")).toBeTruthy();
    expect(screen.getByText((_, el) => el?.tagName === "SPAN" && el.textContent === "جدید")).toBeTruthy();
    expect(adminApi.supportRequests).toHaveBeenCalledWith({ status: "", kind: "", page: 1, limit: 25 });
  });

  it("submits the reply with the ANSWERED status", async () => {
    mountAs("ADMIN", "/admin/requests");
    fireEvent.click(await screen.findByText("مشاهده و پاسخ"));
    fireEvent.change(await screen.findByPlaceholderText(/لینک پرداخت ارسال می‌شود/), { target: { value: "جلسه برای سه‌شنبه ساعت ۱۷ تأیید شد." } });
    fireEvent.click(screen.getByRole("button", { name: "ثبت پاسخ" }));
    await waitFor(() => expect(adminApi.setSupportStatus).toHaveBeenCalledWith("r1", "ANSWERED", "جلسه برای سه‌شنبه ساعت ۱۷ تأیید شد."));
    // the dialog closes after a successful save
    await waitFor(() => expect(screen.queryByRole("button", { name: "ثبت پاسخ" })).toBeNull());
  });

  it("is hidden from editors", async () => {
    mountAs("EDITOR", "/admin/requests");
    await waitFor(() => expect(screen.queryByText("پیام‌ها و درخواست‌ها")).toBeNull());
    expect(screen.queryByText("صندوق ورودی")).toBeNull();
  });
});
