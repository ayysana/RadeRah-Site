import { request } from "./api";
import type { Paginated } from "./platform";

export type NotificationChannel = "SMS" | "EMAIL";
export type NotificationStatusValue = "QUEUED" | "SENT" | "FAILED" | "RETRYING";
export type NotificationTone = "ok" | "warn" | "danger" | "muted";

export interface NotificationProviderStatus {
  provider: string;
  configured: boolean;
}

export interface NotificationsStatus {
  sms: NotificationProviderStatus;
  email: NotificationProviderStatus;
  otpDelivery: string;
  maxAttempts: number;
  autoRetry: boolean;
  retryDelayMs: number;
}

export interface NotificationTemplate {
  id: string;
  key: string;
  channel: NotificationChannel;
  subject: string | null;
  body: string;
  description: string | null;
  isActive: boolean;
  updatedAt: string;
}

export interface AdminNotification {
  id: string;
  userId: string | null;
  channel: NotificationChannel;
  templateKey: string;
  recipient: string;
  subject: string | null;
  body: string;
  status: NotificationStatusValue;
  attempts: number;
  maxAttempts: number;
  lastError: string | null;
  providerMessageId: string | null;
  scheduledAt: string | null;
  sentAt: string | null;
  createdAt: string;
  updatedAt: string;
  user: {
    id: string;
    firstName: string | null;
    lastName: string | null;
    phone: string | null;
    email: string | null;
  } | null;
}

export interface TestNotificationBody {
  channel: NotificationChannel;
  recipient: string;
  templateKey?: string;
  vars?: Record<string, string>;
}

export const NOTIFICATION_CHANNEL_LABELS: Record<NotificationChannel, string> = {
  SMS: "پیامک",
  EMAIL: "ایمیل",
};

export const NOTIFICATION_STATUS_LABELS: Record<NotificationStatusValue, string> = {
  QUEUED: "در صف",
  SENT: "ارسال شد",
  FAILED: "ناموفق",
  RETRYING: "تلاش مجدد",
};

export const NOTIFICATION_STATUS_TONES: Record<NotificationStatusValue, NotificationTone> = {
  QUEUED: "muted",
  SENT: "ok",
  FAILED: "danger",
  RETRYING: "warn",
};

export const OTP_DELIVERY_LABELS: Record<string, string> = {
  none: "غیرفعال",
  console: "کنسول (توسعه)",
  sms: "پیامک",
};

function qs(params: Record<string, string | number | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") {
      search.set(key, String(value));
    }
  }
  const query = search.toString();
  return query ? `?${query}` : "";
}

export const notificationsApi = {
  status: () => request<NotificationsStatus>("/admin/notifications/status"),
  templates: () => request<NotificationTemplate[]>("/admin/notifications/templates"),
  updateTemplate: (
    key: string,
    body: { subject?: string; body?: string; description?: string; isActive?: boolean },
  ) =>
    request<NotificationTemplate>(
      `/admin/notifications/templates/${encodeURIComponent(key)}`,
      { method: "PATCH", body },
    ),
  list: (
    params: {
      channel?: string;
      status?: string;
      templateKey?: string;
      search?: string;
      page?: number;
      limit?: number;
    } = {},
  ) => request<Paginated<AdminNotification>>(`/admin/notifications${qs(params)}`),
  test: (body: TestNotificationBody) =>
    request<AdminNotification>("/admin/notifications/test", { method: "POST", body }),
  retry: (id: string) =>
    request<AdminNotification>(
      `/admin/notifications/${encodeURIComponent(id)}/retry`,
      { method: "POST" },
    ),
  resend: (id: string) =>
    request<AdminNotification>(
      `/admin/notifications/${encodeURIComponent(id)}/resend`,
      { method: "POST" },
    ),
};
