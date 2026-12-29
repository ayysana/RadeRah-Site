import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { StoreProvider } from "../lib/store";

const apiMock = vi.hoisted(() => ({
  me: vi.fn(),
  publicSettings: vi.fn(),
  sendContact: vi.fn(),
  requestConsultation: vi.fn(),
  myConsultations: vi.fn(),
}));

vi.mock("../lib/api", async () => {
  const actual = await vi.importActual<typeof import("../lib/api")>("../lib/api");
  return { ...actual, api: { ...actual.api, ...apiMock } };
});

vi.mock("../lib/platform", () => ({ platform: { myEnrollments: vi.fn().mockResolvedValue([]) } }));
vi.mock("../lib/payments", () => ({
  newIdempotencyKey: () => "k",
  paymentsApi: {
    myOrders: vi.fn().mockResolvedValue({ items: [] }),
    myInvoices: vi.fn().mockResolvedValue([]),
    status: vi.fn().mockResolvedValue({ enabled: false, gateway: "none" }),
  },
}));

import Contact from "./Contact";
import Dashboard from "./Dashboard";
import Konkur from "./Konkur";
import { SeminarDetail } from "./Seminars";
import { SEMINARS, seminarStatus } from "../lib/data";

const student = {
  id: "s1", name: "نگار موسوی", email: "negar@example.com", phone: "989120000001",
  role: "STUDENT", totpEnabled: false, createdAt: "2026-12-01T08:00:00.000Z",
};

function mount(path: string, element: React.ReactNode, pattern = "*") {
  return render(
    <StoreProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path={pattern} element={element} />
        </Routes>
      </MemoryRouter>
    </StoreProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  apiMock.me.mockResolvedValue({ user: null });
  apiMock.publicSettings.mockResolvedValue({ settings: {} });
});

describe("Contact page — messages go to the API", () => {
  it("sends the form to the contact endpoint and shows the success state", async () => {
    apiMock.sendContact.mockResolvedValue({ ok: true, id: "r1" });
    mount("/contact", <Contact />);
    fireEvent.change(screen.getByPlaceholderText("مثلاً نگار موسوی"), { target: { value: "رضا محمدی" } });
    fireEvent.change(screen.getByPlaceholderText("you@email.com"), { target: { value: "reza@example.com" } });
    fireEvent.change(screen.getByPlaceholderText("مثلاً سوال دربارهٔ دورهٔ جامع پزشکی"), { target: { value: "سوال دربارهٔ دوره" } });
    fireEvent.change(screen.getByPlaceholderText("هرچه می‌خواهی بگو…"), { target: { value: "این دوره برای پشت کنکورها مناسب است؟" } });
    fireEvent.click(screen.getByRole("button", { name: /ارسال پیام/ }));
    await waitFor(() => expect(apiMock.sendContact).toHaveBeenCalledTimes(1));
    expect(apiMock.sendContact.mock.calls[0][0]).toMatchObject({ name: "رضا محمدی", email: "reza@example.com", company: "" });
    expect(await screen.findByText(/پیام رسید/)).toBeTruthy();
  });

  it("refuses to send without a way to reply and shows the API error", async () => {
    mount("/contact", <Contact />);
    fireEvent.change(screen.getByPlaceholderText("مثلاً نگار موسوی"), { target: { value: "رضا محمدی" } });
    fireEvent.change(screen.getByPlaceholderText("مثلاً سوال دربارهٔ دورهٔ جامع پزشکی"), { target: { value: "سوال" } });
    fireEvent.change(screen.getByPlaceholderText("هرچه می‌خواهی بگو…"), { target: { value: "یک پیام نسبتاً بلند برای آزمون" } });
    fireEvent.click(screen.getByRole("button", { name: /ارسال پیام/ }));
    expect(await screen.findByText(/ایمیل یا شماره موبایل را بنویس/)).toBeTruthy();
    expect(apiMock.sendContact).not.toHaveBeenCalled();

    apiMock.sendContact.mockRejectedValue(new Error("بیش از حد تلاش کرده‌ای"));
    fireEvent.change(screen.getByPlaceholderText("0912…"), { target: { value: "09120000000" } });
    fireEvent.click(screen.getByRole("button", { name: /ارسال پیام/ }));
    expect(await screen.findByText("بیش از حد تلاش کرده‌ای")).toBeTruthy();
  });

  it("pre-fills the seminar subject from the query string and forwards the seminar title", async () => {
    apiMock.sendContact.mockResolvedValue({ ok: true, id: "r2" });
    mount("/contact?seminar=پزشکی", <Contact />);
    expect((screen.getByPlaceholderText("مثلاً سوال دربارهٔ دورهٔ جامع پزشکی") as HTMLInputElement).value).toBe("درخواست شرکت در سمینار: پزشکی");
    expect(screen.getByText(/درخواست شرکت در «پزشکی»/)).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText("مثلاً نگار موسوی"), { target: { value: "رضا محمدی" } });
    fireEvent.change(screen.getByPlaceholderText("0912…"), { target: { value: "09120000000" } });
    fireEvent.change(screen.getByPlaceholderText("هرچه می‌خواهی بگو…"), { target: { value: "لطفاً ظرفیت و هزینه را اعلام کنید." } });
    fireEvent.click(screen.getByRole("button", { name: /ارسال پیام/ }));
    await waitFor(() => expect(apiMock.sendContact).toHaveBeenCalledTimes(1));
    expect(apiMock.sendContact.mock.calls[0][0]).toMatchObject({ seminarTitle: "پزشکی" });
  });
});

describe("Seminar detail — registration is a request, not a fake purchase", () => {
  it("links to the contact form with the seminar title and shows no wallet or live-entry controls", async () => {
    // Pick a seminar that has not ended (the page offers no request button for ended ones).
    const upcoming = SEMINARS.find((sm) => seminarStatus(sm) !== "ended") ?? SEMINARS[0];
    mount(`/seminars/${upcoming.id}`, <SeminarDetail />, "/seminars/:id");
    const link = await screen.findByRole("link", { name: /درخواست شرکت در این سمینار/ });
    expect(link.getAttribute("href")).toBe(`/contact?seminar=${encodeURIComponent(upcoming.title)}`);
    expect(screen.queryByText(/موجودی کیف پول/)).toBeNull();
    expect(screen.queryByText(/ورود به سمینار زنده/)).toBeNull();
    expect(screen.queryByText(/نظرسنجی سمینار/)).toBeNull();
    expect(screen.queryByText(/ثبت‌نام کرد/)).toBeNull();
  });
});

describe("Counselling page — booking is a tracked request", () => {
  it("submits the chosen counsellor and slot to the API without any wallet balance", async () => {
    apiMock.me.mockResolvedValue({ user: student });
    apiMock.requestConsultation.mockResolvedValue({ ok: true, id: "c1" });
    mount("/konkur", <Konkur />);
    await screen.findByText("خلاصهٔ درخواست");
    expect(screen.queryByText(/موجودی کیف پول/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /ثبت درخواست مشاوره/ }));
    await waitFor(() => expect(apiMock.requestConsultation).toHaveBeenCalledTimes(1));
    const body = apiMock.requestConsultation.mock.calls[0][0];
    expect(body).toMatchObject({ counselorId: "c1", fieldId: "exp", grade: "دوازدهم", format: "online" });
    expect(body.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(body.time).toMatch(/^\d{2}:\d{2}$/);
    expect(await screen.findByText("درخواست ثبت شد")).toBeTruthy();
    expect(screen.getByRole("link", { name: /پیگیری درخواست در داشبورد/ }).getAttribute("href")).toBe("/dashboard?tab=consultation");
  });

  it("shows the server's refusal instead of pretending success", async () => {
    apiMock.me.mockResolvedValue({ user: student });
    apiMock.requestConsultation.mockRejectedValue(new Error("شما ۳ درخواست مشاورهٔ باز دارید"));
    mount("/konkur", <Konkur />);
    await screen.findByText("خلاصهٔ درخواست");
    fireEvent.click(screen.getByRole("button", { name: /ثبت درخواست مشاوره/ }));
    expect(await screen.findByText("شما ۳ درخواست مشاورهٔ باز دارید")).toBeTruthy();
    expect(screen.queryByText("درخواست ثبت شد")).toBeNull();
  });
});

describe("Dashboard — consultation tab", () => {
  it("lists the student's requests with the team's reply", async () => {
    apiMock.me.mockResolvedValue({ user: student });
    apiMock.myConsultations.mockResolvedValue({
      items: [
        {
          id: "r1", status: "ANSWERED", subject: "درخواست مشاوره با دکتر آرش کمالی — پایهٔ دوازدهم", reply: "جلسه برای سه‌شنبه ساعت ۱۷ تأیید شد.",
          details: { counselorName: "دکتر آرش کمالی", grade: "دوازدهم", date: "2027-01-05", time: "17:30", format: "online", quotedPrice: 450_000 },
          createdAt: "2026-12-28T10:00:00.000Z", updatedAt: "2026-12-28T12:00:00.000Z",
        },
        {
          id: "r2", status: "NEW", subject: "درخواست ۲", reply: null,
          details: { counselorName: "مهندس سارا محمدی", grade: "یازدهم", date: "2027-01-07", time: "19:00", format: "inperson" },
          createdAt: "2026-12-29T10:00:00.000Z", updatedAt: "2026-12-29T10:00:00.000Z",
        },
      ],
    });
    mount("/dashboard?tab=consultation", <Dashboard />);
    expect(await screen.findByText(/جلسه برای سه‌شنبه ساعت ۱۷ تأیید شد/)).toBeTruthy();
    expect(screen.getByText("پاسخ داده شد")).toBeTruthy();
    expect(screen.getAllByText(/ثبت شده — در انتظار بررسی/).length).toBe(1);
    expect(apiMock.myConsultations).toHaveBeenCalledTimes(1);
  });

  it("shows the empty state when the student has no requests", async () => {
    apiMock.me.mockResolvedValue({ user: student });
    apiMock.myConsultations.mockResolvedValue({ items: [] });
    mount("/dashboard?tab=consultation", <Dashboard />);
    expect(await screen.findByText(/هنوز درخواست مشاوره‌ای نداری/)).toBeTruthy();
  });
});
