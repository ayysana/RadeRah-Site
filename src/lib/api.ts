/* ================= کلاینت API احراز هویت ================= */

/**
 * Thin fetch wrapper for the RadeRah API.
 *
 * - Same-origin by default: the dev server proxies /api to the API, and
 *   production serves both under one origin (credentials included).
 * - Session cookie rides along automatically; mutations additionally send
 *   the double-submit CSRF token mirrored from the raderah_csrf cookie.
 * - 401 publishes a session-expired event so the store can drop the
 *   identity without throwing on every call site.
 */

const BASE = "/api/v1";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

function csrfToken(): string | null {
  const match = document.cookie
    .split(";")
    .map((c) => c.trim())
    .find((c) => c.startsWith("raderah_csrf="));
  return match ? decodeURIComponent(match.split("=").slice(1).join("=")) : null;
}

export const SESSION_EXPIRED_EVENT = "raderah:session-expired";

export async function request<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    headers?: Record<string, string>;
  } = {},
): Promise<T> {
  const method = options.method ?? "GET";
  const headers: Record<string, string> = {
    "X-Requested-With": "XMLHttpRequest",
    ...(options.headers ?? {}),
  };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (method !== "GET") {
    // Origin is a browser-controlled header — it is attached automatically.
    const token = csrfToken();
    if (token) headers["X-CSRF-Token"] = token;
  }

  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers,
      credentials: "include",
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch {
    throw new ApiError(0, "ارتباط با سرور برقرار نشد؛ اتصال اینترنت را بررسی کن.");
  }

  if (res.status === 401 && !path.startsWith("/auth/otp/") && !path.startsWith("/auth/admin") && !path.startsWith("/auth/mfa/recover")) {
    window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
  }

  const text = await res.text();
  const data = text ? JSON.parse(text) : null;

  if (!res.ok) {
    const message =
      (data && (data.message as string | undefined)) ||
      (res.status === 429 ? "درخواست‌های بیش از حد؛ کمی بعد تلاش کن." : "خطایی پیش آمد؛ دوباره تلاش کن.");
    throw new ApiError(res.status, message, data ?? undefined);
  }
  return data as T;
}

/**
 * Multipart upload (file/image) with the same CSRF and session handling as
 * `request`. Used by the admin panel for educational files and article images.
 */
export async function requestForm<T>(path: string, form: FormData): Promise<T> {
  const headers: Record<string, string> = { "X-Requested-With": "XMLHttpRequest" };
  const token = csrfToken();
  if (token) headers["X-CSRF-Token"] = token;
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, { method: "POST", headers, credentials: "include", body: form });
  } catch {
    throw new ApiError(0, "ارتباط با سرور برقرار نشد؛ اتصال اینترنت را بررسی کن.");
  }
  if (res.status === 401) window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const message =
      (data && (data.message as string | undefined)) ||
      (Array.isArray(data?.message) ? data.message.join("؛ ") : undefined) ||
      "خطایی پیش آمد؛ دوباره تلاش کن.";
    throw new ApiError(res.status, message, data ?? undefined);
  }
  return data as T;
}

/* ---------------------------- انواع عمومی ---------------------------- */

export type ApiRole = "STUDENT" | "EDITOR" | "ADMIN" | "SUPERADMIN";

export interface PublicUser {
  id: string;
  name: string | null;
  phone: string | null;
  email: string | null;
  role: ApiRole;
  totpEnabled: boolean;
  createdAt: string;
}

/* ------------------------------ فراخوانی‌ها ------------------------------ */

export const api = {
  me: () => request<{ user: PublicUser }>("/auth/me"),

  requestOtp: (phone: string) =>
    request<{ resendAfterMs: number }>("/auth/otp/request", {
      method: "POST",
      body: { phone },
    }),

  verifyOtp: (phone: string, code: string, name?: string) =>
    request<{ user: PublicUser }>("/auth/otp/verify", {
      method: "POST",
      body: { phone, code, name },
    }),

  adminLogin: (email: string, password: string, totpCode?: string) =>
    request<{ user: PublicUser }>("/auth/admin/login", {
      method: "POST",
      body: { email, password, totpCode },
    }),

  mfaRecover: (email: string, password: string, recoveryCode: string) =>
    request<{ user: PublicUser }>("/auth/mfa/recover", {
      method: "POST",
      body: { email, password, recoveryCode },
    }),

  mfaSetup: () => request<{ secret: string; uri: string }>("/auth/mfa/totp/setup", { method: "POST" }),
  mfaEnable: (code: string) => request<{ recoveryCodes: string[] }>("/auth/mfa/totp/enable", { method: "POST", body: { code } }),

  logout: () => request<{ ok: true }>("/auth/logout", { method: "POST" }),

  updateProfile: (body: { name?: string; email?: string }) =>
    request<{ user: PublicUser }>("/auth/me", { method: "PATCH", body }),

  /** Public «تماس با ما» form — stored server-side and forwarded to support. */
  sendContact: (body: { name: string; email?: string; phone?: string; subject: string; body: string; company?: string; seminarTitle?: string }) =>
    request<{ ok: true; id?: string }>("/contact", { method: "POST", body }),

  requestConsultation: (body: {
    counselorId: string; counselorName: string; fieldId: string; grade: string;
    date: string; time: string; format: "online" | "inperson"; note?: string; quotedPrice?: number;
  }) => request<{ ok: true; id: string }>("/consultations", { method: "POST", body }),

  myConsultations: () => request<{ items: MyConsultation[] }>("/consultations/mine"),

  /** Phase 14: dashboard support tickets. */
  createTicket: (body: { subject: string; body: string }) =>
    request<{ ok: true; id: string }>("/support/tickets", { method: "POST", body }),

  myTickets: () => request<{ items: MyTicket[] }>("/support/tickets/mine"),

  publicSettings: () => request<{ settings: PublicSettings }>("/settings/public"),
};

export interface MyConsultation {
  id: string;
  status: "NEW" | "READ" | "ANSWERED" | "ARCHIVED";
  subject: string;
  reply: string | null;
  details: {
    counselorName: string; grade: string; date: string; time: string;
    format: "online" | "inperson"; quotedPrice?: number;
  } | null;
  createdAt: string;
  updatedAt: string;
}

export type TicketKind = "GENERAL" | "SEMINAR" | "CONSULTATION";
export type TicketStatus = "NEW" | "READ" | "ANSWERED" | "ARCHIVED";

export interface MyTicket {
  id: string;
  kind: TicketKind;
  status: TicketStatus;
  subject: string;
  body: string;
  reply: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PublicSettings {
  "site.supportPhone"?: string;
  "site.supportEmail"?: string;
  "site.supportHours"?: string;
  "site.address"?: string;
}
