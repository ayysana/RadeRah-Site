/**
 * Admin panel API client. Every call maps 1:1 to a server endpoint under
 * /api/v1/admin (plus the few public endpoints the panel reuses). The
 * panel renders only what these functions return — no demo data.
 */
import { request, requestForm, type ApiRole } from "./api";
import type { Paginated } from "./platform";

/* ------------------------------ shared ------------------------------ */

export interface ApiUserRow {
  id: string;
  email: string | null;
  phone: string | null;
  firstName: string | null;
  lastName: string | null;
  name: string | null;
  role: ApiRole;
  status: "ACTIVE" | "DISABLED";
  totpEnabled: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  lockedUntil: string | null;
  activeSessions?: number;
  enrollmentCount?: number;
  orderCount?: number;
}

export interface ApiUserDetail extends ApiUserRow {
  failedLoginAttempts: number;
  counts: { enrollments: number; orders: number; sessions: number; reviews: number };
  enrollments: Array<{ id: string; status: string; source: string; createdAt: string; expiresAt: string | null; course: { id: string; title: string; slug: string } }>;
  orders: Array<{ id: string; orderNumber: string; status: string; total: number; createdAt: string; paidAt: string | null }>;
  licenses: Array<{ id: string; status: string; expiresAt: string | null; course: { title: string } }>;
}

/* ------------------------------ overview ------------------------------ */

export interface ApiOverview {
  generatedAt: string;
  users: { students: number; staff: number; newStudentsToday: number; newStudents30d: number; disabledAccounts: number };
  courses: { total: number; byStatus: Record<string, number>; categories: number; instructors: number };
  enrollments: { total: number; active: number; byStatus: Record<string, number>; new30d: number };
  content: { articles: Record<string, number>; files: Record<string, number>; totalDownloads: number; pendingReviews: number };
  payments: {
    grossVerified: number;
    refunded: number;
    netRevenue: number;
    ordersByStatus: Record<string, number>;
    paidOrders30d: number;
    revenue30d: number;
    needsRefundCount: number;
    gatewayEnabled: boolean;
  };
  video: { licensesByStatus: Record<string, number>; configured: boolean };
  support: { byStatus: Record<string, number>; newCount: number; open: number };
  series: Array<{ date: string; students: number; orders: number; revenue: number }>;
  recentActivity: Array<{
    id: string;
    action: string;
    entityType: string | null;
    entityId: string | null;
    createdAt: string;
    user: { id: string; name: string | null; email: string | null; role: ApiRole } | null;
  }>;
}

/* ------------------------------ integrations ------------------------------ */

/** One row of the GET /admin/integrations snapshot (فاز ۱۶). */
export interface ApiIntegrationStatus {
  key: string;
  label: string;
  /** Which provider/mode the server environment selected. */
  mode: string;
  /** Credentials present (values never leave the server). */
  configured: boolean;
  /** Live probe result; null = nothing to ping (e.g. the payment gateway). */
  reachable: boolean | null;
  detail: string;
}

/* ------------------------------ settings ------------------------------ */

export interface ApiSetting {
  key: string;
  value: string | number | boolean;
  defaultValue: string | number | boolean;
  isDefault: boolean;
  type: "string" | "email" | "phone" | "integer" | "boolean";
  label: string;
  description: string;
  public: boolean;
  superadminOnly: boolean;
  updatedAt: string | null;
  updatedBy: { id: string; name: string | null; email: string | null } | null;
}

/* ------------------------------ audit ------------------------------ */

export interface ApiAuditEntry {
  id: string;
  action: string;
  entityType: string | null;
  entityId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  metadata: unknown;
  createdAt: string;
  user: { id: string; name: string | null; email: string | null; role: ApiRole } | null;
}

/* ------------------------------ catalog ------------------------------ */

export interface ApiAdminCategory {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  parentId: string | null;
  order: number;
  isActive: boolean;
  courseCount?: number;
  children?: ApiAdminCategory[];
}

export interface ApiInstructor {
  id: string;
  name: string;
  bio: string | null;
  avatarUrl: string | null;
  userId: string | null;
}

export interface ApiAdminCourseRow {
  id: string;
  slug: string;
  title: string;
  field: "EXP" | "MATH" | "HUM";
  teacherName: string;
  price: number;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  featured: boolean;
  studentCount: number;
  lessonCount: number;
  updatedAt: string;
  createdAt: string;
}

export interface ApiAdminCourseDetail {
  id: string;
  slug: string;
  title: string;
  subtitle: string | null;
  description: string;
  field: "EXP" | "MATH" | "HUM";
  categoryId: string | null;
  instructorId: string | null;
  teacherName: string | null;
  price: number;
  compareAtPrice: number | null;
  durationHours: number;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  featured: boolean;
  coverImageUrl: string | null;
  spotplayerCourseId: string | null;
  sections: Array<{
    id: string;
    title: string;
    description: string | null;
    order: number;
    lessons: Array<{ id: string; title: string; description: string | null; order: number; durationMinutes: number; isFreePreview: boolean; spotplayerLessonKey: string | null }>;
  }>;
}

export interface ApiAdminReview {
  id: string;
  rating: number;
  comment: string;
  approved: boolean;
  createdAt: string;
  user?: { id: string; firstName: string | null; lastName: string | null } | null;
  course?: { id: string; title: string } | null;
}

export interface CourseInput {
  title: string;
  slug?: string;
  subtitle?: string;
  description: string;
  field: "EXP" | "MATH" | "HUM";
  categoryId?: string | null;
  instructorId?: string | null;
  teacherName?: string | null;
  price: number;
  compareAtPrice?: number | null;
  durationHours?: number;
  status?: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  featured?: boolean;
  coverImageUrl?: string | null;
  spotplayerCourseId?: string | null;
  sections?: Array<{ id?: string; title: string; description?: string; order?: number; lessons?: Array<{ id?: string; title: string; description?: string; order?: number; durationMinutes?: number; isFreePreview?: boolean; spotplayerLessonKey?: string }> }>;
}

/* ---------------------------- enrollments ---------------------------- */

export interface ApiAdminEnrollment {
  id: string;
  userId: string;
  courseId: string;
  status: "ACTIVE" | "EXPIRED" | "REVOKED";
  source: string;
  expiresAt: string | null;
  createdAt: string;
  user: { id: string; firstName: string | null; lastName: string | null; phone: string | null; email: string | null };
  course: { id: string; title: string; slug: string; price: number };
}

/* ------------------------------ content ------------------------------ */

export interface ApiContentCategory {
  id: string;
  kind: "ARTICLE" | "FILE";
  slug: string;
  name: string;
  description: string | null;
  order: number;
  isActive: boolean;
}

export interface ApiAdminFile {
  id: string;
  title: string;
  description: string | null;
  categoryId: string | null;
  courseId: string | null;
  subject: string | null;
  fileName: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  access: "PUBLIC" | "ENROLLED";
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  downloadCount: number;
  createdAt: string;
  updatedAt: string;
  category?: { id: string; name: string } | null;
  course?: { id: string; title: string } | null;
}

export interface ApiAdminArticle {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  coverImageUrl: string | null;
  categoryId: string | null;
  tags: string[];
  seoTitle: string | null;
  seoDescription: string | null;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  viewCount: number;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  author?: { id: string; firstName: string | null; lastName: string | null } | null;
  content?: string;
}

export interface ArticleInput {
  title: string;
  slug?: string;
  excerpt?: string;
  content: string;
  coverImageUrl?: string | null;
  categoryId?: string | null;
  tags?: string[];
  seoTitle?: string;
  seoDescription?: string;
  status?: "DRAFT" | "PUBLISHED" | "ARCHIVED";
}

/* ------------------------------ payments ------------------------------ */

export interface ApiAdminOrder {
  id: string;
  orderNumber: string;
  userId: string;
  status: "PENDING" | "PAID" | "FAILED" | "CANCELED" | "REFUNDED";
  subtotal: number;
  discount: number;
  total: number;
  currency: string;
  paymentMethod: string | null;
  paidAt: string | null;
  createdAt: string;
  items: Array<{ id: string; courseId: string | null; title: string; unitPrice: number; quantity: number }>;
  payments: Array<{ id: string; gateway: string; amount: number; status: string; refId: string | null; createdAt: string }>;
  invoice: { id: string; invoiceNumber: string; issuedAt: string } | null;
  user: { id: string; firstName: string | null; lastName: string | null; phone: string | null; email: string | null };
}

export interface ApiAdminPayment {
  id: string;
  orderId: string;
  gateway: string;
  authority: string | null;
  refId: string | null;
  amount: number;
  status: "INITIATED" | "VERIFIED" | "FAILED" | "REFUNDED" | "CANCELED";
  errorCode: string | null;
  errorMessage: string | null;
  verifiedAt: string | null;
  createdAt: string;
  refunds: Array<{ id: string; amount: number; reason: string | null; status: string; createdAt: string }>;
  order: { id: string; orderNumber: string; status: string; user: { id: string; firstName: string | null; lastName: string | null; phone: string | null } };
}

export interface ApiPaymentReports {
  totals: {
    paidAmount: number;
    paidCount: number;
    refundedAmount: number;
    refundedCount: number;
    pendingOrders: number;
    failedPayments: number;
    initiatedPayments: number;
  };
  byStatus: Record<string, number>;
  byGateway: Array<{ gateway: string; amount: number; count: number }>;
  daily: Array<{ date: string; amount: number; count: number }>;
}

/* ------------------------------ video ------------------------------ */

export interface ApiLicense {
  id: string;
  userId: string;
  courseId: string;
  spotplayerCourseId: string;
  spotplayerLicenseId: string | null;
  status: "ACTIVE" | "EXPIRED" | "REVOKED" | "FAILED";
  deviceLimit: number;
  expiresAt: string | null;
  lastCheckedAt: string | null;
  revokedAt: string | null;
  errorMessage: string | null;
  createdAt: string;
  user?: { id: string; firstName: string | null; lastName: string | null; phone: string | null; email: string | null };
  course?: { id: string; title: string; slug: string };
}

export interface ApiSpotplayerStatus {
  enabled: boolean;
  configured: boolean;
  webScriptUrl: string;
  cookieUrl: string;
  deviceLimit: number;
  webDeviceLimit: number;
  licenseDays: number;
}

/* ---------------------------- notifications ---------------------------- */

export interface ApiNotification {
  id: string;
  templateKey: string;
  channel: "SMS" | "EMAIL";
  recipient: string;
  userId: string | null;
  user: { id: string; name: string | null } | null;
  subject: string | null;
  body: string | null;
  status: "PENDING" | "SENT" | "FAILED";
  attempts: number;
  maxAttempts: number;
  nextAttemptAt: string | null;
  lastError: string | null;
  providerId: string | null;
  entityType: string | null;
  entityId: string | null;
  sentAt: string | null;
  createdAt: string;
}

export interface ApiNotificationTemplate {
  key: string;
  channel: "SMS" | "EMAIL";
  title: string | null;
  body: string;
  variables: string[];
  storeBody: boolean;
  enabled: boolean;
  builtIn: boolean;
  updatedAt: string;
}

export type ApiSupportKind = "GENERAL" | "SEMINAR" | "CONSULTATION";
export type ApiSupportStatus = "NEW" | "READ" | "ANSWERED" | "ARCHIVED";

export interface ApiConsultationDetails {
  counselorId: string;
  counselorName: string;
  fieldId: string;
  grade: string;
  date: string;
  time: string;
  format: "online" | "inperson";
  quotedPrice?: number;
}

export interface ApiSupportRequest {
  id: string;
  kind: ApiSupportKind;
  status: ApiSupportStatus;
  name: string;
  email: string | null;
  phone: string | null;
  subject: string;
  body: string;
  reply: string | null;
  userId: string | null;
  details: (Partial<ApiConsultationDetails> & { seminarTitle?: string }) | null;
  ipAddress: string | null;
  userAgent: string | null;
  readAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ApiNotificationStatus {
  sms: { provider: string; configured: boolean };
  email: { provider: string; configured: boolean };
  otpDelivery: string;
  workerEnabled: boolean;
  maxAttempts: number;
}

/* --------------------- consultations & seminars --------------------- */

export interface ApiAdminConsultant {
  id: string;
  name: string;
  field: "EXP" | "MATH" | "HUM";
  rank: string | null;
  yearsOfExperience: number;
  sessionsCount: number;
  rating: number;
  price: number;
  bio: string | null;
  tags: string[];
  avatarUrl: string | null;
  isActive: boolean;
  createdAt: string;
  openSlots: number;
  activeBookings: number;
}

export interface ApiAdminSlot {
  id: string;
  consultantId: string;
  consultant: { id: string; name: string; field: string; rank: string | null; rating: number; price: number; avatarUrl: string | null; isActive: boolean };
  startsAt: string;
  durationMinutes: number;
  format: "ONLINE" | "INPERSON";
  capacity: number;
  price: number;
  status: "OPEN" | "CLOSED" | "CANCELLED";
  remaining: number;
}

export interface ApiAdminBooking {
  id: string;
  status: "PENDING" | "CONFIRMED" | "CANCELED" | "COMPLETED" | "NO_SHOW";
  grade: string | null;
  note: string | null;
  createdAt: string;
  canceledAt: string | null;
  orderId: string | null;
  slot: {
    id: string;
    startsAt: string;
    durationMinutes: number;
    format: "ONLINE" | "INPERSON";
    price: number;
    status: string;
    consultant: { id: string; name: string; field: string; rank: string | null; avatarUrl: string | null };
  };
  user?: { id: string; firstName: string | null; lastName: string | null; phone: string | null; email: string | null };
}

export interface ApiAdminSeminar {
  id: string;
  slug: string;
  title: string;
  field: "EXP" | "MATH" | "HUM";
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
  joinUrl: string | null;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  publishedAt: string | null;
  createdAt: string;
  registered: number;
  remaining: number;
}

export interface ApiAdminSeminarRegistration {
  id: string;
  seminarId: string;
  userId: string;
  status: "PENDING" | "CONFIRMED" | "CANCELED" | "ATTENDED";
  createdAt: string;
  canceledAt: string | null;
  seminarTitle: string;
  user: { id: string; firstName: string | null; lastName: string | null; phone: string | null; email: string | null };
}

/* ------------------------------ CMS & reports ------------------------------ */

export interface ApiAdminCmsPage {
  id: string;
  slug: string;
  title: string;
  blocks: unknown[];
  seoTitle: string | null;
  seoDescription: string | null;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ApiAdminBanner {
  id: string;
  position: "HOME_HERO" | "HOME_STRIP";
  title: string;
  subtitle: string | null;
  imageUrl: string | null;
  linkUrl: string | null;
  buttonLabel: string | null;
  order: number;
  isActive: boolean;
  startsAt: string | null;
  endsAt: string | null;
  createdAt: string;
}

export interface ApiAdminDiscount {
  id: string;
  code: string;
  type: "PERCENT" | "FIXED";
  value: number;
  minAmount: number;
  maxUses: number;
  usedCount: number;
  expiresAt: string | null;
  isActive: boolean;
  note: string | null;
  createdAt: string;
}

export interface ApiReports {
  generatedAt: string;
  revenueMonthly: Array<{ month: string; revenue: number; orders: number; refunds: number }>;
  topCourses: Array<{ courseId: string; title: string; sales: number; revenue: number }>;
  salesByKind: Array<{ kind: string; count: number; revenue: number }>;
  studentsMonthly: Array<{ month: string; students: number }>;
  seminars: { upcoming: number; registered: number; revenue: number };
  consultations: { upcoming: number; completed: number; revenue: number };
  discounts: Array<{ code: string; usedCount: number; maxUses: number; revenueImpact: number }>;
}

/* ------------------------------ helpers ------------------------------ */

function qs(params: Record<string, string | number | boolean | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") search.set(key, String(value));
  }
  const s = search.toString();
  return s ? `?${s}` : "";
}

type Paged<T> = Paginated<T>;

export const admin = {
  /* ------------------------------ overview ------------------------------ */
  overview: () => request<ApiOverview>("/admin/stats"),

  /* ------------------------------ users ------------------------------ */
  users: (params: { role?: string; status?: string; search?: string; sort?: string; page?: number; limit?: number } = {}) =>
    request<Paged<ApiUserRow>>(`/admin/users${qs(params)}`),
  user: (id: string) => request<ApiUserDetail>(`/admin/users/${encodeURIComponent(id)}`),
  updateUser: (id: string, body: { firstName?: string; lastName?: string; status?: "ACTIVE" | "DISABLED" }) =>
    request<ApiUserRow>(`/admin/users/${encodeURIComponent(id)}`, { method: "PATCH", body }),
  revokeSessions: (id: string) =>
    request<{ ok: true; revoked: number }>(`/admin/users/${encodeURIComponent(id)}/revoke-sessions`, { method: "POST" }),

  /* ------------------------------ staff ------------------------------ */
  staff: (params: { search?: string; status?: string; page?: number; limit?: number } = {}) =>
    request<Paged<ApiUserRow>>(`/admin/staff${qs(params)}`),
  createStaff: (body: { email: string; firstName: string; lastName?: string; role: "EDITOR" | "ADMIN" | "SUPERADMIN" }) =>
    request<{ user: ApiUserRow; credentials: StaffCredentials }>("/admin/staff", { method: "POST", body }),
  updateStaff: (id: string, body: { firstName?: string; lastName?: string; status?: "ACTIVE" | "DISABLED"; role?: "EDITOR" | "ADMIN" | "SUPERADMIN" }) =>
    request<ApiUserRow>(`/admin/staff/${encodeURIComponent(id)}`, { method: "PATCH", body }),
  rotateCredentials: (id: string, body: { rotatePassword?: boolean; rotateTotp?: boolean }) =>
    request<{ user: { id: string; email: string | null; name: string | null }; credentials: StaffCredentials }>(
      `/admin/staff/${encodeURIComponent(id)}/rotate-credentials`,
      { method: "POST", body },
    ),

  /* ------------------------------ audit ------------------------------ */
  auditLogs: (params: { action?: string; entityType?: string; userId?: string; from?: string; to?: string; page?: number; limit?: number } = {}) =>
    request<Paged<ApiAuditEntry>>(`/admin/audit-logs${qs(params)}`),
  auditActions: () => request<{ actions: string[] }>("/admin/audit-logs/actions"),

  /* ------------------------------ settings ------------------------------ */
  settings: () => request<{ settings: ApiSetting[] }>("/admin/settings"),
  setSetting: (key: string, value: string | number | boolean, note?: string) =>
    request<{ setting: ApiSetting }>(`/admin/settings/${encodeURIComponent(key)}`, { method: "POST", body: { value, note } }),
  resetSetting: (key: string) =>
    request<{ setting: ApiSetting }>(`/admin/settings/${encodeURIComponent(key)}/reset`, { method: "POST" }),

  /* ------------------------------ integrations ------------------------------ */
  integrations: () => request<{ generatedAt: string; integrations: ApiIntegrationStatus[] }>("/admin/integrations"),

  /* ------------------------------ catalog ------------------------------ */
  categories: () => request<{ categories: ApiAdminCategory[] }>("/admin/categories"),
  createCategory: (body: { name: string; slug?: string; description?: string; parentId?: string | null; order?: number; isActive?: boolean }) =>
    request<ApiAdminCategory>("/admin/categories", { method: "POST", body }),
  updateCategory: (id: string, body: { name?: string; slug?: string; description?: string | null; parentId?: string | null; order?: number; isActive?: boolean }) =>
    request<ApiAdminCategory>(`/admin/categories/${encodeURIComponent(id)}`, { method: "PATCH", body }),
  deleteCategory: (id: string) =>
    request<{ ok: true }>(`/admin/categories/${encodeURIComponent(id)}`, { method: "DELETE" }),

  instructors: () => request<ApiInstructor[]&{ _count: { courses: number } }[]>("/admin/instructors"),
  createInstructor: (body: { name: string; bio?: string; avatarUrl?: string; userId?: string }) =>
    request<ApiInstructor>("/admin/instructors", { method: "POST", body }),
  updateInstructor: (id: string, body: { name?: string; bio?: string | null; avatarUrl?: string | null; userId?: string | null }) =>
    request<ApiInstructor>(`/admin/instructors/${encodeURIComponent(id)}`, { method: "PATCH", body }),
  deleteInstructor: (id: string) =>
    request<{ ok: true }>(`/admin/instructors/${encodeURIComponent(id)}`, { method: "DELETE" }),

  courses: (params: { status?: string; field?: string; search?: string; page?: number; limit?: number } = {}) =>
    request<Paged<ApiAdminCourseRow>>(`/admin/courses${qs(params)}`),
  course: (id: string) => request<ApiAdminCourseDetail>(`/admin/courses/${encodeURIComponent(id)}`),
  createCourse: (body: CourseInput) => request<ApiAdminCourseDetail>("/admin/courses", { method: "POST", body }),
  updateCourse: (id: string, body: Partial<CourseInput>) =>
    request<ApiAdminCourseDetail>(`/admin/courses/${encodeURIComponent(id)}`, { method: "PATCH", body }),
  publishCourse: (id: string) => request<ApiAdminCourseDetail>(`/admin/courses/${encodeURIComponent(id)}/publish`, { method: "POST" }),
  archiveCourse: (id: string) => request<ApiAdminCourseDetail>(`/admin/courses/${encodeURIComponent(id)}/archive`, { method: "POST" }),
  deleteCourse: (id: string) => request<{ ok: true }>(`/admin/courses/${encodeURIComponent(id)}`, { method: "DELETE" }),

  reviews: (params: { page?: number; limit?: number } = {}) =>
    request<Paged<ApiAdminReview>>(`/admin/reviews${qs(params)}`),
  moderateReview: (id: string, approved: boolean) =>
    request<ApiAdminReview>(`/admin/reviews/${encodeURIComponent(id)}`, { method: "PATCH", body: { approved } }),

  /* ---------------------------- enrollments ---------------------------- */
  enrollments: (params: { status?: string; courseId?: string; userId?: string; page?: number; limit?: number } = {}) =>
    request<Paged<ApiAdminEnrollment>>(`/admin/enrollments${qs(params)}`),
  createEnrollment: (body: { userId: string; courseId: string; status?: string; expiresAt?: string; source?: string }) =>
    request<ApiAdminEnrollment>("/admin/enrollments", { method: "POST", body }),
  updateEnrollment: (id: string, body: { status?: "ACTIVE" | "EXPIRED" | "REVOKED"; expiresAt?: string | null }) =>
    request<ApiAdminEnrollment>(`/admin/enrollments/${encodeURIComponent(id)}`, { method: "PATCH", body }),
  deleteEnrollment: (id: string) =>
    request<{ ok: true }>(`/admin/enrollments/${encodeURIComponent(id)}`, { method: "DELETE" }),

  /* ------------------------------ content ------------------------------ */
  contentCategories: (kind?: "ARTICLE" | "FILE") =>
    request<{ categories: ApiContentCategory[] }>(`/admin/content/categories${qs({ kind })}`),
  createContentCategory: (body: { kind: "ARTICLE" | "FILE"; name: string; slug?: string; description?: string; order?: number; isActive?: boolean }) =>
    request<ApiContentCategory>("/admin/content/categories", { method: "POST", body }),
  updateContentCategory: (id: string, body: { name?: string; slug?: string; description?: string | null; order?: number; isActive?: boolean }) =>
    request<ApiContentCategory>(`/admin/content/categories/${encodeURIComponent(id)}`, { method: "PATCH", body }),
  deleteContentCategory: (id: string) =>
    request<{ ok: true }>(`/admin/content/categories/${encodeURIComponent(id)}`, { method: "DELETE" }),

  articles: (params: { status?: string; search?: string; page?: number; limit?: number } = {}) =>
    request<Paged<ApiAdminArticle>>(`/admin/articles${qs(params)}`),
  article: (id: string) => request<ApiAdminArticle>(`/admin/articles/${encodeURIComponent(id)}`),
  createArticle: (body: ArticleInput) => request<ApiAdminArticle>("/admin/articles", { method: "POST", body }),
  updateArticle: (id: string, body: Partial<ArticleInput>) =>
    request<ApiAdminArticle>(`/admin/articles/${encodeURIComponent(id)}`, { method: "PATCH", body }),
  publishArticle: (id: string) => request<ApiAdminArticle>(`/admin/articles/${encodeURIComponent(id)}/publish`, { method: "POST" }),
  archiveArticle: (id: string) => request<ApiAdminArticle>(`/admin/articles/${encodeURIComponent(id)}/archive`, { method: "POST" }),
  deleteArticle: (id: string) => request<{ ok: true }>(`/admin/articles/${encodeURIComponent(id)}`, { method: "DELETE" }),
  importArticleZip: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return requestForm<{ article: ApiAdminArticle; warnings: string[] }>("/admin/articles/import-zip", form);
  },
  replaceArticleZip: (id: string, file: File) => {
    const form = new FormData();
    form.append("file", file);
    return requestForm<{ article: ApiAdminArticle; warnings: string[] }>(`/admin/articles/${encodeURIComponent(id)}/import-zip`, form);
  },
  uploadArticleImage: (file: File) => {
    const form = new FormData();
    form.append("image", file);
    return requestForm<{ url: string }>("/admin/articles/images", form);
  },

  files: (params: { status?: string; search?: string; courseId?: string; page?: number; limit?: number } = {}) =>
    request<Paged<ApiAdminFile>>(`/admin/files${qs(params)}`),
  uploadFile: (file: File, meta: { title: string; description?: string; categoryId?: string; courseId?: string; subject?: string; access?: "PUBLIC" | "ENROLLED" }) => {
    const form = new FormData();
    form.append("file", file);
    for (const [key, value] of Object.entries(meta)) {
      if (value !== undefined && value !== "") form.append(key, String(value));
    }
    return requestForm<ApiAdminFile>("/admin/files", form);
  },
  updateFile: (id: string, body: { title?: string; description?: string | null; categoryId?: string | null; courseId?: string | null; subject?: string | null; access?: "PUBLIC" | "ENROLLED" }) =>
    request<ApiAdminFile>(`/admin/files/${encodeURIComponent(id)}`, { method: "PATCH", body }),
  publishFile: (id: string) => request<ApiAdminFile>(`/admin/files/${encodeURIComponent(id)}/publish`, { method: "POST" }),
  archiveFile: (id: string) => request<ApiAdminFile>(`/admin/files/${encodeURIComponent(id)}/archive`, { method: "POST" }),
  deleteFile: (id: string) => request<{ ok: true }>(`/admin/files/${encodeURIComponent(id)}`, { method: "DELETE" }),

  /* ------------------------------ payments ------------------------------ */
  orders: (params: { status?: string; userId?: string; search?: string; from?: string; to?: string; page?: number; limit?: number } = {}) =>
    request<Paged<ApiAdminOrder>>(`/admin/orders${qs(params)}`),
  order: (id: string) => request<ApiAdminOrder>(`/admin/orders/${encodeURIComponent(id)}`),
  payments: (params: { status?: string; gateway?: string; userId?: string; search?: string; from?: string; to?: string; page?: number; limit?: number } = {}) =>
    request<Paged<ApiAdminPayment>>(`/admin/payments${qs(params)}`),
  paymentReports: () => request<ApiPaymentReports>("/admin/payments/reports"),
  refund: (id: string, body: { amount?: number; reason?: string; revokeAccess?: boolean }) =>
    request<ApiAdminPayment>(`/admin/payments/${encodeURIComponent(id)}/refund`, { method: "POST", body }),
  paymentStatus: () => request<{ enabled: boolean; gateway: string; currency: string }>("/payments/status"),

  /* ---------------------------- notifications ---------------------------- */
  notifications: (params: { status?: string; channel?: string; templateKey?: string; userId?: string; page?: number; limit?: number } = {}) =>
    request<Paged<ApiNotification> & { byStatus: Record<string, number> }>(`/admin/notifications${qs(params)}`),
  notificationStatus: () => request<ApiNotificationStatus>("/admin/notifications/status"),
  dispatchNotifications: () =>
    request<{ processed: number; sent: number; failed: number }>("/admin/notifications/dispatch", { method: "POST" }),
  resendNotification: (id: string) =>
    request<{ ok: true }>(`/admin/notifications/${encodeURIComponent(id)}/resend`, { method: "POST" }),
  notificationTemplates: () => request<{ templates: ApiNotificationTemplate[] }>("/admin/notifications/templates"),
  updateNotificationTemplate: (key: string, body: { title?: string | null; body?: string; enabled?: boolean }) =>
    request<{ template: ApiNotificationTemplate }>(`/admin/notifications/templates/${encodeURIComponent(key)}`, { method: "PATCH", body }),
  supportRequests: (params: { status?: string; kind?: string; page?: number; limit?: number } = {}) =>
    request<Paged<ApiSupportRequest> & { newCount: number }>(`/admin/contact${qs(params)}`),
  setSupportStatus: (id: string, status: ApiSupportStatus, reply?: string) =>
    request<ApiSupportRequest>(`/admin/contact/${encodeURIComponent(id)}`, { method: "PATCH", body: { status, ...(reply !== undefined ? { reply } : {}) } }),
  notificationTest: (to: string) =>
    request<{ ok: boolean; channel: string; provider?: string; messageId?: string; error?: string }>("/admin/notifications/test", { method: "POST", body: { to } }),

  /* --------------------- consultations & seminars --------------------- */
  consultants: (params: { search?: string; includeInactive?: boolean } = {}) =>
    request<{ items: ApiAdminConsultant[] }>(`/admin/consultants${qs({ search: params.search, includeInactive: params.includeInactive ? "true" : "" })}`),
  createConsultant: (body: Omit<ApiAdminConsultant, "id" | "createdAt" | "openSlots" | "activeBookings">) =>
    request<ApiAdminConsultant>("/admin/consultants", { method: "POST", body }),
  updateConsultant: (id: string, body: Partial<Omit<ApiAdminConsultant, "id" | "createdAt" | "openSlots" | "activeBookings">>) =>
    request<ApiAdminConsultant>(`/admin/consultants/${encodeURIComponent(id)}`, { method: "PATCH", body }),
  deleteConsultant: (id: string) =>
    request<{ ok: true }>(`/admin/consultants/${encodeURIComponent(id)}`, { method: "DELETE" }),

  consultantSlots: (consultantId: string, params: { status?: string; page?: number; limit?: number } = {}) =>
    request<Paged<ApiAdminSlot>>(`/admin/consultants/${encodeURIComponent(consultantId)}/slots${qs(params)}`),
  createConsultantSlots: (consultantId: string, slots: Array<{ startsAt: string; durationMinutes?: number; format?: "ONLINE" | "INPERSON"; capacity?: number; price?: number }>) =>
    request<{ created: number }>(`/admin/consultants/${encodeURIComponent(consultantId)}/slots`, { method: "POST", body: { slots } }),
  updateSlot: (id: string, body: { startsAt?: string; durationMinutes?: number; format?: "ONLINE" | "INPERSON"; capacity?: number; price?: number; status?: "OPEN" | "CLOSED" | "CANCELLED" }) =>
    request<ApiAdminSlot>(`/admin/consultation-slots/${encodeURIComponent(id)}`, { method: "PATCH", body }),
  deleteSlot: (id: string) =>
    request<{ ok: true }>(`/admin/consultation-slots/${encodeURIComponent(id)}`, { method: "DELETE" }),

  consultationBookings: (params: { status?: string; consultantId?: string; userId?: string; page?: number; limit?: number } = {}) =>
    request<Paged<ApiAdminBooking>>(`/admin/consultations/bookings${qs(params)}`),
  setBookingStatus: (id: string, status: string) =>
    request<ApiAdminBooking>(`/admin/consultations/bookings/${encodeURIComponent(id)}`, { method: "PATCH", body: { status } }),

  seminars: (params: { status?: string; search?: string } = {}) =>
    request<{ items: ApiAdminSeminar[] }>(`/admin/seminars${qs(params)}`),
  createSeminar: (body: {
    title: string; slug: string; field: "EXP" | "MATH" | "HUM"; teacherName: string;
    teacherBio?: string; intro?: string; agenda?: Array<{ t: string; d: string }>;
    startsAt: string; durationMinutes?: number; capacity?: number; price?: number;
    coverImageUrl?: string; joinUrl?: string; status?: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  }) => request<ApiAdminSeminar>("/admin/seminars", { method: "POST", body }),
  updateSeminar: (id: string, body: Partial<{
    title: string; slug: string; field: "EXP" | "MATH" | "HUM"; teacherName: string;
    teacherBio: string | null; intro: string | null; agenda: Array<{ t: string; d: string }>;
    startsAt: string; endsAt: string; durationMinutes: number; capacity: number; price: number;
    coverImageUrl: string | null; joinUrl: string | null; status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  }>) => request<ApiAdminSeminar>(`/admin/seminars/${encodeURIComponent(id)}`, { method: "PATCH", body }),
  publishSeminar: (id: string) =>
    request<ApiAdminSeminar>(`/admin/seminars/${encodeURIComponent(id)}/publish`, { method: "POST" }),
  archiveSeminar: (id: string) =>
    request<ApiAdminSeminar>(`/admin/seminars/${encodeURIComponent(id)}/archive`, { method: "POST" }),
  deleteSeminar: (id: string) =>
    request<{ ok: true }>(`/admin/seminars/${encodeURIComponent(id)}`, { method: "DELETE" }),
  seminarRegistrations: (seminarId: string, params: { status?: string; page?: number; limit?: number } = {}) =>
    request<Paged<ApiAdminSeminarRegistration>>(`/admin/seminars/${encodeURIComponent(seminarId)}/registrations${qs(params)}`),
  setRegistrationStatus: (id: string, status: string) =>
    request<ApiAdminSeminarRegistration>(`/admin/seminar-registrations/${encodeURIComponent(id)}`, { method: "PATCH", body: { status } }),

  /* ------------------------------ CMS ------------------------------ */
  cmsPages: (params: { status?: string; page?: number; limit?: number } = {}) =>
    request<Paged<ApiAdminCmsPage>>(`/admin/cms/pages${qs(params)}`),
  createCmsPage: (body: {
    title: string; slug: string; blocks: unknown[];
    seoTitle?: string; seoDescription?: string; status?: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  }) => request<ApiAdminCmsPage>("/admin/cms/pages", { method: "POST", body }),
  updateCmsPage: (id: string, body: Partial<{
    title: string; slug: string; blocks: unknown[];
    seoTitle: string | null; seoDescription: string | null; status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  }>) => request<ApiAdminCmsPage>(`/admin/cms/pages/${encodeURIComponent(id)}`, { method: "PATCH", body }),
  publishCmsPage: (id: string) =>
    request<ApiAdminCmsPage>(`/admin/cms/pages/${encodeURIComponent(id)}/publish`, { method: "POST" }),
  archiveCmsPage: (id: string) =>
    request<ApiAdminCmsPage>(`/admin/cms/pages/${encodeURIComponent(id)}/archive`, { method: "POST" }),
  deleteCmsPage: (id: string) =>
    request<{ ok: true }>(`/admin/cms/pages/${encodeURIComponent(id)}`, { method: "DELETE" }),

  banners: (params: { position?: string; page?: number; limit?: number } = {}) =>
    request<Paged<ApiAdminBanner>>(`/admin/banners${qs(params)}`),
  createBanner: (body: {
    position: "HOME_HERO" | "HOME_STRIP"; title: string; subtitle?: string;
    imageUrl?: string; linkUrl?: string; buttonLabel?: string; order?: number;
    isActive?: boolean; startsAt?: string; endsAt?: string;
  }) => request<ApiAdminBanner>("/admin/banners", { method: "POST", body }),
  updateBanner: (id: string, body: Partial<{
    position: "HOME_HERO" | "HOME_STRIP"; title: string; subtitle: string | null;
    imageUrl: string | null; linkUrl: string | null; buttonLabel: string | null;
    order: number; isActive: boolean; startsAt: string | null; endsAt: string | null;
  }>) => request<ApiAdminBanner>(`/admin/banners/${encodeURIComponent(id)}`, { method: "PATCH", body }),
  deleteBanner: (id: string) =>
    request<{ ok: true }>(`/admin/banners/${encodeURIComponent(id)}`, { method: "DELETE" }),

  discounts: (params: { page?: number; limit?: number } = {}) =>
    request<Paged<ApiAdminDiscount>>(`/admin/discounts${qs(params)}`),
  createDiscount: (body: {
    code: string; type: "PERCENT" | "FIXED"; value: number;
    minAmount?: number; maxUses?: number; expiresAt?: string; isActive?: boolean; note?: string;
  }) => request<ApiAdminDiscount>("/admin/discounts", { method: "POST", body }),
  updateDiscount: (id: string, body: Partial<{
    code: string; type: "PERCENT" | "FIXED"; value: number;
    minAmount: number; maxUses: number; expiresAt: string | null; isActive: boolean; note: string | null;
  }>) => request<ApiAdminDiscount>(`/admin/discounts/${encodeURIComponent(id)}`, { method: "PATCH", body }),
  deleteDiscount: (id: string) =>
    request<{ ok: true }>(`/admin/discounts/${encodeURIComponent(id)}`, { method: "DELETE" }),

  /* ------------------------------ reports ------------------------------ */
  reports: () => request<ApiReports>("/admin/reports"),

  /* ------------------------------ video ------------------------------ */
  spotplayerStatus: () => request<ApiSpotplayerStatus>("/admin/spotplayer/status"),
  licenses: (params: { status?: string; courseId?: string; userId?: string; search?: string; page?: number; limit?: number } = {}) =>
    request<Paged<ApiLicense>>(`/admin/spotplayer/licenses${qs(params)}`),
  revokeLicense: (id: string) => request<ApiLicense>(`/admin/spotplayer/licenses/${encodeURIComponent(id)}/revoke`, { method: "POST" }),
  recheckLicense: (id: string) => request<ApiLicense>(`/admin/spotplayer/licenses/${encodeURIComponent(id)}/recheck`, { method: "POST" }),
};

export interface StaffCredentials {
  email: string;
  password: string;
  totpSecret: string;
  otpauthUri: string;
  recoveryCodes: string[];
}
