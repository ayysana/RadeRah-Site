import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { StoreProvider } from "../lib/store";

const cmsMock = vi.hoisted(() => ({
  page: vi.fn(),
  banners: vi.fn().mockResolvedValue({ items: [] }),
}));

vi.mock("../lib/cms", async () => {
  const actual = await vi.importActual<typeof import("../lib/cms")>("../lib/cms");
  return { ...actual, cmsApi: { ...actual.cmsApi, ...cmsMock } };
});

import CmsPageView from "./CmsPageView";
import Checkout from "./Checkout";

const course = {
  id: "c1", slug: "course-1", title: "دورهٔ جامع پزشکی", subtitle: null,
  field: "exp" as const, category: null, instructor: null, teacherName: "دکتر آرش",
  price: 1_000_000, compareAtPrice: 1_200_000, durationHours: 100, status: "PUBLISHED" as const,
  featured: false, coverImageUrl: null, lessonCount: 10, sectionCount: 2, studentCount: 5,
  rating: { avg: 4.5, count: 3 }, createdAt: "2026-12-01T00:00:00Z", publishedAt: null,
  description: "توضیح", sections: [], reviews: [], enrolled: false, enrollment: null,
  progress: { completed: 0, total: 10, percent: 0 },
};

const platformMock = vi.hoisted(() => ({ course: vi.fn() }));
vi.mock("../lib/platform", () => ({ platform: platformMock }));

const paymentsMock = vi.hoisted(() => ({
  status: vi.fn().mockResolvedValue({ enabled: true, gateway: "mock", currency: "IRT" }),
  myOrders: vi.fn().mockResolvedValue({ items: [] }),
  myInvoices: vi.fn().mockResolvedValue([]),
  checkDiscount: vi.fn(),
  createOrder: vi.fn(),
  payOrder: vi.fn().mockResolvedValue({ paymentId: "p1", authority: "A1", redirectUrl: "https://pay", amount: 900_000 }),
}));
vi.mock("../lib/payments", () => ({ paymentsApi: paymentsMock, newIdempotencyKey: () => "k" }));

function mount(path: string, element: React.ReactNode, pattern = "*") {
  return render(
    <StoreProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes><Route path={pattern} element={element} /></Routes>
      </MemoryRouter>
    </StoreProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("CMS public page", () => {
  it("renders the published blocks and the not-found state for missing pages", async () => {
    cmsMock.page.mockResolvedValue({
      id: "pg1", slug: "about", title: "دربارهٔ ما",
      blocks: [
        { type: "heading", text: "سلام رَدِ راه" },
        { type: "paragraph", text: "معرفی کامل" },
        { type: "list", text: "خدمات", items: ["مشاوره", "سمینار"] },
        { type: "faq", faq: [{ q: "هزینه؟", a: "متغیر" }] },
        { type: "cta", text: "شروع کن", linkUrl: "/konkur", linkLabel: "مشاوره" },
      ],
      seoTitle: null, seoDescription: null, status: "PUBLISHED",
      publishedAt: null, createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-01T00:00:00Z",
    });
    mount("/p/about", <CmsPageView />, "/p/:slug");
    expect(await screen.findByText("دربارهٔ ما")).toBeTruthy();
    expect(screen.getByText("سلام رَدِ راه")).toBeTruthy();
    expect(screen.getByText("معرفی کامل")).toBeTruthy();
    expect(screen.getByText("هزینه؟")).toBeTruthy();
    expect(screen.getByRole("link", { name: /مشاوره/ }).getAttribute("href")).toBe("/konkur");

    // FAQ expands on click.
    fireEvent.click(screen.getByText("هزینه؟"));
    expect(await screen.findByText("متغیر")).toBeTruthy();
  });

  it("shows the Persian not-found state when the slug does not exist", async () => {
    cmsMock.page.mockRejectedValue(new Error("not found"));
    mount("/p/missing", <CmsPageView />, "/p/:slug");
    expect(await screen.findByText(/پیدا نشد/)).toBeTruthy();
  });
});

describe("Checkout — discount code", () => {
  it("previews a valid code and sends it with the order", async () => {
    platformMock.course.mockResolvedValue(course);
    paymentsMock.checkDiscount.mockResolvedValue({
      code: "WELCOME10", type: "PERCENT", value: 10, discount: 100_000, total: 900_000,
    });
    paymentsMock.createOrder.mockResolvedValue({
      id: "o1", orderNumber: "RD-1", userId: "u1", status: "PENDING", subtotal: 1_000_000,
      discount: 100_000, total: 900_000, currency: "IRT", paymentMethod: null, discountCode: "WELCOME10",
      paidAt: null, expiresAt: null, createdAt: "2026-12-30T00:00:00Z", updatedAt: "2026-12-30T00:00:00Z",
      items: [], payments: [], invoice: null,
    });
    mount("/checkout/course-1", <Checkout />, "/checkout/:slug");
    expect(await screen.findByText("تکمیل خرید دوره")).toBeTruthy();

    fireEvent.change(await screen.findByPlaceholderText("کد تخفیف داری؟"), { target: { value: "welcome10" } });
    fireEvent.click(screen.getByRole("button", { name: "اعمال" }));
    expect(await screen.findByText("کد تخفیف اعمال شد")).toBeTruthy();
    expect(screen.getByText(/−۱۰۰٬۰۰۰/)).toBeTruthy();
    expect(screen.getByText(/۹۰۰٬۰۰۰ تومان/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /پرداخت و شروع دوره/ }));
    await waitFor(() => expect(paymentsMock.createOrder).toHaveBeenCalled());
    expect(paymentsMock.createOrder.mock.calls[0][1]).toMatchObject({ discountCode: "WELCOME10" });
  });

  it("shows the server's refusal for an invalid code and still allows plain purchase", async () => {
    platformMock.course.mockResolvedValue(course);
    paymentsMock.checkDiscount.mockRejectedValue(new Error("کد تخفیف معتبر نیست."));
    mount("/checkout/course-1", <Checkout />, "/checkout/:slug");
    expect(await screen.findByText("تکمیل خرید دوره")).toBeTruthy();

    fireEvent.change(await screen.findByPlaceholderText("کد تخفیف داری؟"), { target: { value: "NOPE" } });
    fireEvent.click(screen.getByRole("button", { name: "اعمال" }));
    expect(await screen.findByText("کد تخفیف معتبر نیست.")).toBeTruthy();

    // Purchase without discount still possible.
    fireEvent.click(screen.getByRole("button", { name: /پرداخت و شروع دوره/ }));
    await waitFor(() =>
      expect(paymentsMock.createOrder.mock.calls[0][1].discountCode).toBeUndefined(),
    );
  });
});
