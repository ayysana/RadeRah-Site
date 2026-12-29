import { request } from "./api";
import type { ApiOrder } from "./payments";

/* ================= کلاینت رزرو مشاوره و سمینار ================= */

export type BookingField = "EXP" | "MATH" | "HUM";
export type ConsultationFormat = "ONLINE" | "INPERSON";
export type BookingStatus =
  | "PENDING"
  | "CONFIRMED"
  | "CANCELED"
  | "COMPLETED"
  | "NO_SHOW";
export type RegistrationStatus = "PENDING" | "CONFIRMED" | "CANCELED" | "ATTENDED";

export interface ApiConsultant {
  id: string;
  name: string;
  field: BookingField;
  rank: string | null;
  yearsOfExperience: number;
  sessionsCount: number;
  rating: number;
  price: number;
  bio: string | null;
  tags: string[];
  avatarUrl: string | null;
  isActive: boolean;
  openSlots: number;
  minPrice: number;
}

export interface ApiSlot {
  id: string;
  consultantId: string;
  consultant: Pick<
    ApiConsultant,
    "id" | "name" | "field" | "rank" | "rating" | "price" | "avatarUrl" | "isActive"
  >;
  startsAt: string;
  durationMinutes: number;
  format: ConsultationFormat;
  capacity: number;
  price: number;
  status: "OPEN" | "CLOSED" | "CANCELLED";
  remaining: number;
}

export interface ApiBooking {
  id: string;
  status: BookingStatus;
  grade: string | null;
  note: string | null;
  createdAt: string;
  canceledAt: string | null;
  slot: {
    id: string;
    startsAt: string;
    durationMinutes: number;
    format: ConsultationFormat;
    price: number;
    status: "OPEN" | "CLOSED" | "CANCELLED";
    consultant: Pick<ApiConsultant, "id" | "name" | "field" | "rank" | "avatarUrl">;
  };
  orderId: string | null;
}

export interface ApiSeminar {
  id: string;
  slug: string;
  title: string;
  field: BookingField;
  teacherName: string;
  teacherBio: string | null;
  intro: string | null;
  agenda: Array<{ t: string; d: string }> | null;
  startsAt: string;
  endsAt: string;
  durationMinutes: number;
  capacity: number;
  price: number;
  coverImageUrl: string | null;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  registered: number;
  remaining: number;
}

export interface ApiSeminarRegistration {
  id: string;
  status: RegistrationStatus;
  createdAt: string;
  canceledAt: string | null;
  seminar: {
    id: string;
    slug: string;
    title: string;
    field: BookingField;
    teacherName: string;
    startsAt: string;
    endsAt: string;
    durationMinutes: number;
    price: number;
    coverImageUrl: string | null;
    joinUrl: string | null;
    status: string;
  };
  orderId: string | null;
}

export interface BookingResult {
  booking: ApiBooking | null;
  order: ApiOrder;
}

export interface RegisterResult {
  registration: ApiSeminarRegistration | null;
  order: ApiOrder;
}

export const bookingsApi = {
  /* ------------------------------ مشاوره‌ها ------------------------------ */

  consultants: (field?: BookingField) =>
    request<{ items: ApiConsultant[] }>(
      `/consultations/consultants${field ? `?field=${field}` : ""}`,
    ),

  slots: (consultantId: string, days = 14) =>
    request<{ items: ApiSlot[] }>(
      `/consultations/consultants/${encodeURIComponent(consultantId)}/slots?days=${days}`,
    ),

  book: (slotId: string, opts: { grade?: string; note?: string }, idempotencyKey?: string) =>
    request<BookingResult>("/consultations/bookings", {
      method: "POST",
      body: { slotId, ...opts },
      headers: idempotencyKey ? { "Idempotency-Key": idempotencyKey } : undefined,
    }),

  myBookings: () => request<{ items: ApiBooking[] }>("/consultations/bookings/mine"),

  cancelBooking: (id: string) =>
    request<{ ok: true }>(`/consultations/bookings/${encodeURIComponent(id)}/cancel`, {
      method: "POST",
    }),

  /* ------------------------------- سمینارها ------------------------------- */

  seminars: (opts: { field?: BookingField; includeEnded?: boolean } = {}) => {
    const search = new URLSearchParams();
    if (opts.field) search.set("field", opts.field);
    if (opts.includeEnded) search.set("includeEnded", "true");
    const qs = search.toString();
    return request<{ items: ApiSeminar[] }>(`/seminars${qs ? `?${qs}` : ""}`);
  },

  seminar: (slug: string) =>
    request<
      ApiSeminar & {
        joinUrl: string | null;
        myRegistration: ApiSeminarRegistration | null;
      }
    >(`/seminars/${encodeURIComponent(slug)}`),

  register: (seminarId: string, idempotencyKey?: string) =>
    request<RegisterResult>(`/seminars/${encodeURIComponent(seminarId)}/register`, {
      method: "POST",
      headers: idempotencyKey ? { "Idempotency-Key": idempotencyKey } : undefined,
    }),

  myRegistrations: () =>
    request<{ items: ApiSeminarRegistration[] }>("/seminars/mine/registrations"),

  cancelRegistration: (id: string) =>
    request<{ ok: true }>(`/seminars/registrations/${encodeURIComponent(id)}/cancel`, {
      method: "POST",
    }),
};

export const BOOKING_STATUS_FA: Record<BookingStatus, string> = {
  PENDING: "در انتظار پرداخت",
  CONFIRMED: "تأییدشده",
  CANCELED: "لغوشده",
  COMPLETED: "برگزار شد",
  NO_SHOW: "عدم حضور",
};

export const REGISTRATION_STATUS_FA: Record<RegistrationStatus, string> = {
  PENDING: "در انتظار پرداخت",
  CONFIRMED: "ثبت‌نام تأییدشده",
  CANCELED: "لغوشده",
  ATTENDED: "شرکت کردی",
};
