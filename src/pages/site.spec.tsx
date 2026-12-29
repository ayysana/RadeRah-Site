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
  createTicket: vi.fn(),
  myTickets: vi.fn(),
}));

const bookingsMock = vi.hoisted(() => ({
  consultants: vi.fn(),
  slots: vi.fn(),
  book: vi.fn(),
  myBookings: vi.fn(),
  cancelBooking: vi.fn(),
  seminars: vi.fn(),
  seminar: vi.fn(),
  register: vi.fn(),
  myRegistrations: vi.fn(),
  cancelRegistration: vi.fn(),
}));

vi.mock("../lib/api", async () => {
  const actual = await vi.importActual<typeof import("../lib/api")>("../lib/api");
  return { ...actual, api: { ...actual.api, ...apiMock } };
});

vi.mock("../lib/bookings", async () => {
  const actual = await vi.importActual<typeof import("../lib/bookings")>("../lib/bookings");
  return { ...actual, bookingsApi: { ...actual.bookingsApi, ...bookingsMock } };
});

vi.mock("../lib/platform", () => ({ platform: { myEnrollments: vi.fn().mockResolvedValue([]) } }));
vi.mock("../lib/payments", () => ({
  newIdempotencyKey: () => "k",
  paymentsApi: {
    myOrders: vi.fn().mockResolvedValue({ items: [] }),
    myInvoices: vi.fn().mockResolvedValue([]),
    status: vi.fn().mockResolvedValue({ enabled: false, gateway: "none" }),
    payOrder: vi.fn(),
  },
}));

import Contact from "./Contact";
import Dashboard from "./Dashboard";
import Konkur from "./Konkur";
import { SeminarDetail } from "./Seminars";

const student = {
  id: "s1", name: "نگار موسوی", email: "negar@example.com", phone: "989120000001",
  role: "STUDENT", totpEnabled: false, createdAt: "2026-12-01T08:00:00.000Z",
};

const consultant = {
  id: "con-1", name: "دکتر آرش کمالی", field: "EXP", rank: "رتبهٔ ۱۲۰", yearsOfExperience: 9,
  sessionsCount: 2140, rating: 4.9, price: 450_000, bio: "پزشک", tags: [], avatarUrl: null,
  isActive: true, openSlots: 4, minPrice: 450_000,
};

const slot = {
  id: "slot-1", consultantId: "con-1", consultant: {
    id: "con-1", name: "دکتر آرش کمالی", field: "EXP", rank: "رتبهٔ ۱۲۰", rating: 4.9,
    price: 450_000, avatarUrl: null, isActive: true,
  },
  startsAt: "2027-01-05T13:30:00.000Z", durationMinutes: 60, format: "ONLINE",
  capacity: 1, price: 450_000, status: "OPEN", remaining: 1,
};

const freeSlot = { ...slot, id: "slot-free", price: 0, remaining: 1 };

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
  bookingsMock.myBookings.mockResolvedValue({ items: [] });
  bookingsMock.myRegistrations.mockResolvedValue({ items: [] });
  apiMock.myConsultations.mockResolvedValue({ items: [] });
  apiMock.myTickets.mockResolvedValue({ items: [] });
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

describe("Seminar detail — capacity-controlled registration", () => {
  const seminar = {
    id: "sem-1", slug: "seminar-medicine", title: "پزشکی", field: "EXP",
    teacherName: "دکتر آرش کمالی", teacherBio: "پزشک", intro: "معرفی رشته",
    agenda: [{ t: "معرفی", d: "کلیات" }], startsAt: "2027-01-10T13:00:00.000Z",
    endsAt: "2027-01-10T14:50:00.000Z", durationMinutes: 110, capacity: 500,
    price: 45_000, coverImageUrl: null, status: "PUBLISHED", registered: 463,
    remaining: 37, joinUrl: null, myRegistration: null,
  };

  it("shows remaining capacity and registers through the booking API", async () => {
    apiMock.me.mockResolvedValue({ user: student });
    bookingsMock.seminar.mockResolvedValue(seminar);
    bookingsMock.register.mockResolvedValue({
      registration: null,
      order: {
        id: "o1", orderNumber: "RD-1", userId: "s1", status: "PENDING", subtotal: 45_000,
        discount: 0, total: 45_000, currency: "IRT", paymentMethod: null, discountCode: null,
        paidAt: null, expiresAt: null, createdAt: "2026-12-30T00:00:00Z", updatedAt: "2026-12-30T00:00:00Z",
        items: [], payments: [], invoice: null,
      },
    });
    mount("/seminars/seminar-medicine", <SeminarDetail />, "/seminars/:slug");
    expect(await screen.findByText("سمینار معرفی رشتهٔ پزشکی")).toBeTruthy();
    expect(screen.getByText(/۳۷ جای خالی/)).toBeTruthy();
    expect(screen.queryByText(/موجودی کیف پول/)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /ثبت‌نام و پرداخت/ }));
    await waitFor(() => expect(bookingsMock.register).toHaveBeenCalledWith("sem-1", "k"));
  });

  it("shows the confirmed state with the join link for an existing registration", async () => {
    bookingsMock.seminar.mockResolvedValue({
      ...seminar,
      joinUrl: "https://meet.example.com/xyz",
      myRegistration: {
        id: "reg-1", status: "CONFIRMED", createdAt: "2026-12-28T10:00:00.000Z", canceledAt: null,
        orderId: null,
        seminar: {
          id: "sem-1", slug: "seminar-medicine", title: "پزشکی", field: "EXP",
          teacherName: "دکتر آرش کمالی", startsAt: seminar.startsAt, endsAt: seminar.endsAt,
          durationMinutes: 110, price: 45_000, coverImageUrl: null,
          joinUrl: "https://meet.example.com/xyz", status: "PUBLISHED",
        },
      },
    });
    mount("/seminars/seminar-medicine", <SeminarDetail />, "/seminars/:slug");
    expect(await screen.findByText("ثبت‌نام تأییدشده")).toBeTruthy();
    const join = screen.getByRole("link", { name: /ورود به سمینار/ });
    expect(join.getAttribute("href")).toBe("https://meet.example.com/xyz");
    expect(screen.queryByRole("button", { name: /ثبت‌نام و پرداخت/ })).toBeNull();
  });

  it("shows the server's refusal when capacity ran out instead of faking success", async () => {
    apiMock.me.mockResolvedValue({ user: student });
    bookingsMock.seminar.mockResolvedValue(seminar);
    bookingsMock.register.mockRejectedValue(new Error("ظرفیت این سمینار تکمیل است."));
    mount("/seminars/seminar-medicine", <SeminarDetail />, "/seminars/:slug");
    await screen.findByText("سمینار معرفی رشتهٔ پزشکی");
    fireEvent.click(screen.getByRole("button", { name: /ثبت‌نام و پرداخت/ }));
    expect(await screen.findByText("ظرفیت این سمینار تکمیل است.")).toBeTruthy();
    expect(screen.queryByText(/ثبت‌نامت نهایی شد/)).toBeNull();
  });

  it("hides registration for ended seminars", async () => {
    bookingsMock.seminar.mockResolvedValue({
      ...seminar,
      startsAt: "2026-12-01T10:00:00.000Z",
      endsAt: "2026-12-01T12:00:00.000Z",
    });
    mount("/seminars/seminar-medicine", <SeminarDetail />, "/seminars/:slug");
    await screen.findByText(/پایان یافته است/);
    expect(screen.queryByRole("button", { name: /ثبت‌نام/ })).toBeNull();
  });
});

describe("Counselling page — slot booking with real capacity", () => {
  it("loads consultants and their open slots, then books the chosen slot", async () => {
    apiMock.me.mockResolvedValue({ user: student });
    bookingsMock.consultants.mockResolvedValue({ items: [consultant] });
    bookingsMock.slots.mockResolvedValue({ items: [slot] });
    bookingsMock.book.mockResolvedValue({
      booking: null,
      order: {
        id: "o2", orderNumber: "RD-2", userId: "s1", status: "PENDING", subtotal: 450_000,
        discount: 0, total: 450_000, currency: "IRT", paymentMethod: null, discountCode: null,
        paidAt: null, expiresAt: null, createdAt: "2026-12-30T00:00:00Z", updatedAt: "2026-12-30T00:00:00Z",
        items: [], payments: [], invoice: null,
      },
    });
    mount("/konkur", <Konkur />);
    expect((await screen.findAllByText("دکتر آرش کمالی")).length).toBeGreaterThan(0);
    expect(await screen.findByText(/جای خالی/)).toBeTruthy();
    expect(screen.queryByText(/موجودی کیف پول/)).toBeNull();

    // The slot button is identified by its remaining-capacity text
    // (timezone-independent); select it and submit.
    fireEvent.click(screen.getByRole("button", { name: /جای خالی/ }));
    fireEvent.click(screen.getByRole("button", { name: /رزرو و پرداخت/ }));
    await waitFor(() => expect(bookingsMock.book).toHaveBeenCalledWith("slot-1", expect.anything(), "k"));
    // A paid session continues to the gateway — no fake success in the browser.
    expect(screen.queryByText(/جلسه‌ات رزرو شد/)).toBeNull();
  });

  it("confirms a free session instantly after booking", async () => {
    apiMock.me.mockResolvedValue({ user: student });
    bookingsMock.consultants.mockResolvedValue({ items: [consultant] });
    bookingsMock.slots.mockResolvedValue({ items: [freeSlot] });
    bookingsMock.book.mockResolvedValue({
      booking: {
        id: "b1", status: "CONFIRMED", grade: "دوازدهم", note: null,
        createdAt: "2026-12-30T00:00:00Z", canceledAt: null, orderId: "o3",
        slot: {
          id: "slot-free", startsAt: freeSlot.startsAt, durationMinutes: 60, format: "ONLINE",
          price: 0, status: "OPEN", consultant: { id: "con-1", name: "دکتر آرش کمالی", field: "EXP", rank: "رتبهٔ ۱۲۰", avatarUrl: null },
        },
      },
      order: {
        id: "o3", orderNumber: "RD-3", userId: "s1", status: "PAID", subtotal: 0,
        discount: 0, total: 0, currency: "IRT", paymentMethod: null, discountCode: null,
        paidAt: "2026-12-30T00:00:00Z", expiresAt: null,
        createdAt: "2026-12-30T00:00:00Z", updatedAt: "2026-12-30T00:00:00Z",
        items: [], payments: [], invoice: null,
      },
    });
    mount("/konkur", <Konkur />);
    expect(await screen.findByText(/جای خالی/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /جای خالی/ }));
    fireEvent.click(screen.getByRole("button", { name: /رزرو جلسه/ }));
    expect(await screen.findByText("جلسه‌ات رزرو شد")).toBeTruthy();
    expect(screen.getByRole("link", { name: /مشاهده در داشبورد/ }).getAttribute("href")).toBe("/dashboard?tab=consultation");
  });

  it("shows the server's refusal instead of pretending success", async () => {
    apiMock.me.mockResolvedValue({ user: student });
    bookingsMock.consultants.mockResolvedValue({ items: [consultant] });
    bookingsMock.slots.mockResolvedValue({ items: [slot] });
    bookingsMock.book.mockRejectedValue(new Error("ظرفیت این زمان در همین لحظه تکمیل شد؛ زمان دیگری انتخاب کن."));
    mount("/konkur", <Konkur />);
    expect(await screen.findByText(/جای خالی/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /جای خالی/ }));
    fireEvent.click(screen.getByRole("button", { name: /رزرو و پرداخت/ }));
    expect(await screen.findByText(/ظرفیت این زمان در همین لحظه تکمیل شد/)).toBeTruthy();
    expect(screen.queryByText(/جلسه‌ات رزرو شد/)).toBeNull();
  });
});

describe("Dashboard — consultation & seminars tab", () => {
  it("lists the student's bookings and seminar registrations", async () => {
    apiMock.me.mockResolvedValue({ user: student });
    bookingsMock.myBookings.mockResolvedValue({
      items: [
        {
          id: "b1", status: "CONFIRMED", grade: "دوازدهم", note: "تست", createdAt: "2026-12-28T10:00:00.000Z",
          canceledAt: null, orderId: "o1",
          slot: {
            id: "slot-1", startsAt: "2027-01-05T13:30:00.000Z", durationMinutes: 60, format: "ONLINE",
            price: 450_000, status: "OPEN",
            consultant: { id: "con-1", name: "دکتر آرش کمالی", field: "EXP", rank: "رتبهٔ ۱۲۰", avatarUrl: null },
          },
        },
      ],
    });
    bookingsMock.myRegistrations.mockResolvedValue({
      items: [
        {
          id: "reg-1", status: "CONFIRMED", createdAt: "2026-12-28T10:00:00.000Z", canceledAt: null, orderId: "o2",
          seminar: {
            id: "sem-1", slug: "seminar-medicine", title: "پزشکی", field: "EXP",
            teacherName: "دکتر آرش کمالی", startsAt: "2027-01-10T13:00:00.000Z",
            endsAt: "2027-01-10T14:50:00.000Z", durationMinutes: 110, price: 0,
            coverImageUrl: null, joinUrl: "https://meet.example.com/xyz", status: "PUBLISHED",
          },
        },
      ],
    });
    mount("/dashboard?tab=consultation", <Dashboard />);
    expect(await screen.findByText("تأییدشده", { selector: "span" })).toBeTruthy();
    expect(screen.getByText(/جلسات مشاورهٔ من/)).toBeTruthy();
    expect(screen.getByText("سمینار پزشکی")).toBeTruthy();
    expect(screen.getByRole("link", { name: /ورود به سمینار/ }).getAttribute("href")).toBe("https://meet.example.com/xyz");
    expect(bookingsMock.myBookings).toHaveBeenCalledTimes(1);
  });

  it("shows the empty state when the student has no bookings", async () => {
    apiMock.me.mockResolvedValue({ user: student });
    bookingsMock.myBookings.mockResolvedValue({ items: [] });
    bookingsMock.myRegistrations.mockResolvedValue({ items: [] });
    mount("/dashboard?tab=consultation", <Dashboard />);
    expect(await screen.findByText(/هنوز جلسه‌ای رزرو نکرده‌ای/)).toBeTruthy();
    expect(screen.getByText(/هنوز در سمیناری ثبت‌نام نکرده‌ای/)).toBeTruthy();
  });

  it("lists older support-request consultations in the history section", async () => {
    apiMock.me.mockResolvedValue({ user: student });
    apiMock.myConsultations.mockResolvedValue({
      items: [
        {
          id: "r1", status: "ANSWERED", subject: "درخواست مشاوره با دکتر آرش کمالی — پایهٔ دوازدهم",
          reply: "جلسه برای سه‌شنبه ساعت ۱۷ تأیید شد.",
          details: { counselorName: "دکتر آرش کمالی", grade: "دوازدهم", date: "2027-01-05", time: "17:30", format: "online", quotedPrice: 450_000 },
          createdAt: "2026-12-28T10:00:00.000Z", updatedAt: "2026-12-28T12:00:00.000Z",
        },
      ],
    });
    mount("/dashboard?tab=consultation", <Dashboard />);
    expect(await screen.findByText(/جلسه برای سه‌شنبه ساعت ۱۷ تأیید شد/)).toBeTruthy();
    expect(screen.getByText(/درخواست‌های قبلی/)).toBeTruthy();
  });
});

describe("Dashboard — support tab", () => {
  it("opens a ticket and lists previous ones with replies", async () => {
    apiMock.me.mockResolvedValue({ user: student });
    apiMock.myTickets.mockResolvedValue({
      items: [
        {
          id: "t1", kind: "GENERAL", status: "ANSWERED",
          subject: "ویدیو باز نمی‌شود", body: "جلسهٔ ۳ زیست برای من پخش نمی‌شود.",
          reply: "لینک اصلاح شد؛ دوباره تلاش کن.",
          createdAt: "2026-12-28T10:00:00.000Z", updatedAt: "2026-12-28T12:00:00.000Z",
        },
      ],
    });
    apiMock.createTicket.mockResolvedValue({ ok: true, id: "t2" });
    mount("/dashboard?tab=support", <Dashboard />);
    expect(await screen.findByText(/پیام به پشتیبانی/)).toBeTruthy();
    expect(screen.getByText("ویدیو باز نمی‌شود")).toBeTruthy();
    expect(screen.getByText(/لینک اصلاح شد/)).toBeTruthy();

    fireEvent.change(screen.getByPlaceholderText("مثلاً: ویدیوی جلسهٔ ۳ باز نمی‌شود"), { target: { value: "مشکل فاکتور" } });
    fireEvent.change(screen.getByPlaceholderText(/جزئیات را کامل بنویس/), { target: { value: "فاکتور دورهٔ زیست برای من صادر نشده است." } });
    fireEvent.click(screen.getByRole("button", { name: /ارسال پیام/ }));
    await waitFor(() => expect(apiMock.createTicket).toHaveBeenCalledWith({
      subject: "مشکل فاکتور",
      body: "فاکتور دورهٔ زیست برای من صادر نشده است.",
    }));
  });

  it("shows the API refusal for an empty message", async () => {
    apiMock.me.mockResolvedValue({ user: student });
    mount("/dashboard?tab=support", <Dashboard />);
    expect(await screen.findByText(/پیام به پشتیبانی/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /ارسال پیام/ }));
    expect(await screen.findByText(/موضوع کوتاه است/)).toBeTruthy();
    expect(apiMock.createTicket).not.toHaveBeenCalled();
  });
});
