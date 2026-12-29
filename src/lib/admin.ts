import { request } from "./api";
import type { Paginated, ApiCategory, ApiCourseSummary } from "./platform";
import type {
  ApiOrder, ApiOrderStatus, ApiPayment, ApiPaymentStatusValue,
} from "./payments";
import type {
  ApiArticleSummary, ApiContentCategory, ApiEducationalFile,
} from "./content";

/* ============================== shared ============================== */

export type AdminRole = "STUDENT" | "EDITOR" | "ADMIN" | "SUPERADMIN";
export type AdminUserStatus = "ACTIVE" | "DISABLED";
export type AdminCourseStatus = "DRAFT" | "PUBLISHED" | "ARCHIVED";
export type AdminEnrollmentStatus = "ACTIVE" | "EXPIRED" | "REVOKED";
export type AdminContentStatus = "DRAFT" | "PUBLISHED" | "ARCHIVED";
export type AdminLicenseStatus = "ACTIVE" | "EXPIRED" | "REVOKED" | "FAILED";
export type AdminField = "EXP" | "MATH" | "HUM";

const ROLE_RANK: Record<AdminRole, number> = {
  STUDENT: 0,
  EDITOR: 1,
  ADMIN: 2,
  SUPERADMIN: 3,
};

/** True when the actor's role satisfies the minimum role (server enforces too). */
export function roleAtLeast(role: AdminRole | null | undefined, minimum: AdminRole): boolean {
  if (!role) return false;
  return ROLE_RANK[role] >= ROLE_RANK[minimum];
}

export const ROLE_LABELS: Record<AdminRole, string> = {
  STUDENT: "دانش‌آموز",
  EDITOR: "ویراستار",
  ADMIN: "مدیر",
  SUPERADMIN: "مدیر ارشد",
};

function qs(params: Record<string, string | number | boolean | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") {
      search.set(key, String(value));
    }
  }
  const query = search.toString();
  return query ? `?${query}` : "";
}

/* ============================== overview ============================== */

export interface AdminStats {
  users: {
    total: number;
    disabled: number;
    byRole: Record<AdminRole, number>;
  };
  courses: { total: number; published: number; draft: number; archived: number };
  enrollments: { total: number; active: number };
  orders: { paidCount: number; revenue: number; pending: number };
  articles: { total: number; published: number };
  files: { total: number; published: number };
  licenses: { total: number; active: number };
  recent: {
    orders: Array<{
      id: string;
      orderNumber: string;
      status: ApiOrderStatus;
      total: number;
      createdAt: string;
      user: { id: string; firstName: string | null; lastName: string | null; phone: string | null; email: string | null } | null;
      items: string[];
    }>;
    users: Array<{
      id: string;
      name: string | null;
      firstName: string | null;
      lastName: string | null;
      phone: string | null;
      email: string | null;
      role: AdminRole;
      status: AdminUserStatus;
      createdAt: string;
    }>;
    audit: AdminAuditLog[];
  };
}

/* ============================== users & staff ============================== */

export interface AdminUserSummary {
  id: string;
  name: string | null;
  firstName: string | null;
  lastName: string | null;
  phone: string | null;
  email: string | null;
  role: AdminRole;
  status: AdminUserStatus;
  totpEnabled: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  counts?: { enrollments: number; orders: number };
}

export interface AdminUserDetail extends AdminUserSummary {
  enrollments: Array<{
    id: string;
    courseId: string;
    status: AdminEnrollmentStatus;
    source: string;
    expiresAt: string | null;
    createdAt: string;
    course: { id: string; title: string; slug: string; price: number };
  }>;
  orders: Array<{
    id: string;
    orderNumber: string;
    status: ApiOrderStatus;
    total: number;
    createdAt: string;
    items: Array<{ title: string; unitPrice: number }>;
  }>;
}

export interface UpdateUserBody {
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
  role?: AdminRole;
  status?: AdminUserStatus;
}

export interface AdminStaffCredentials {
  email: string;
  password: string;
  totpSecret: string;
  otpUri: string;
  recoveryCodes: string[];
}

export interface AdminStaffCreated {
  user: AdminUserSummary;
  credentials: AdminStaffCredentials;
}

export interface CreateStaffBody {
  email: string;
  firstName?: string;
  lastName?: string;
  role: AdminRole;
}

export interface UpdateStaffBody {
  role?: AdminRole;
  status?: AdminUserStatus;
  firstName?: string;
  lastName?: string;
}

/* ============================== audit & settings ============================== */

export interface AdminAuditLog {
  id: string;
  action: string;
  entityType: string | null;
  entityId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  metadata: unknown;
  createdAt: string;
  user: {
    id: string;
    name: string | null;
    phone: string | null;
    email: string | null;
    role?: AdminRole;
  } | null;
}

export interface AdminSetting {
  key: string;
  value: unknown;
  description: string | null;
  isDefault: boolean;
  updatedAt: string | null;
  updatedBy: { id: string; name: string | null } | null;
}

/* ============================== catalog ============================== */

export interface AdminCategory extends ApiCategory {
  children: AdminCategory[];
}

export interface AdminInstructor {
  id: string;
  name: string;
  bio: string | null;
  avatarUrl: string | null;
  userId: string | null;
  _count?: { courses: number };
}

export interface AdminCourseListItem extends ApiCourseSummary {
  createdAt: string;
  updatedAt: string;
}

export interface AdminLesson {
  id: string;
  title: string;
  description: string | null;
  order: number;
  durationMinutes: number;
  isFreePreview: boolean;
  spotplayerLessonKey: string | null;
}

export interface AdminSection {
  id: string;
  title: string;
  description: string | null;
  order: number;
  lessons: AdminLesson[];
}

export interface AdminCourseDetail {
  id: string;
  slug: string;
  title: string;
  subtitle: string | null;
  description: string;
  field: AdminField;
  categoryId: string | null;
  instructorId: string | null;
  teacherName: string | null;
  price: number;
  compareAtPrice: number | null;
  durationHours: number;
  status: AdminCourseStatus;
  featured: boolean;
  coverImageUrl: string | null;
  spotplayerCourseId: string | null;
  publishedAt: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  category: { id: string; slug: string; name: string } | null;
  instructor: { id: string; name: string; bio: string | null; avatarUrl: string | null } | null;
  sections: AdminSection[];
  reviews: AdminReview[];
  _count: { enrollments: number; lessons: number; sections: number };
}

export interface CourseSectionInput {
  id?: string;
  title: string;
  description?: string;
  order?: number;
  lessons?: Array<{
    id?: string;
    title: string;
    description?: string;
    order?: number;
    durationMinutes?: number;
    isFreePreview?: boolean;
    spotplayerLessonKey?: string;
  }>;
}

export interface CourseBody {
  title?: string;
  slug?: string;
  subtitle?: string;
  description?: string;
  field?: AdminField;
  categoryId?: string | null;
  instructorId?: string | null;
  teacherName?: string | null;
  price?: number;
  compareAtPrice?: number | null;
  durationHours?: number;
  status?: AdminCourseStatus;
  featured?: boolean;
  coverImageUrl?: string | null;
  spotplayerCourseId?: string | null;
  sections?: CourseSectionInput[];
}

export interface AdminReview {
  id: string;
  rating: number;
  comment: string;
  approved: boolean;
  createdAt: string;
  course: { id: string; title: string };
  user: { id: string; firstName: string | null; lastName: string | null; phone: string | null };
}

/* ============================== enrollments ============================== */

export interface AdminEnrollment {
  id: string;
  userId: string;
  courseId: string;
  status: AdminEnrollmentStatus;
  source: string;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
  user: { id: string; firstName: string | null; lastName: string | null; phone: string | null; email: string | null };
  course: { id: string; title: string; slug: string; price: number };
}

/* ============================== content ============================== */

export interface AdminFile extends ApiEducationalFile {
  storageKey?: string;
}

export interface AdminArticle extends ApiArticleSummary {
  content?: string;
}

export interface AdminContentCategory extends ApiContentCategory {
  kind: "ARTICLE" | "FILE";
}

export interface ArticleBody {
  title?: string;
  slug?: string;
  excerpt?: string | null;
  content?: string;
  coverImageUrl?: string | null;
  categoryId?: string | null;
  tags?: string[];
  seoTitle?: string | null;
  seoDescription?: string | null;
  status?: AdminContentStatus;
}

export interface FileBody {
  title?: string;
  description?: string | null;
  categoryId?: string | null;
  courseId?: string | null;
  subject?: string | null;
  access?: "PUBLIC" | "ENROLLED";
  status?: AdminContentStatus;
}

/* ============================== payments ============================== */

export interface AdminOrder extends ApiOrder {
  user: { id: string; firstName: string | null; lastName: string | null; phone: string | null; email: string | null } | null;
}

export interface AdminPayment extends ApiPayment {
  order: {
    id: string;
    orderNumber: string;
    status: ApiOrderStatus;
    total: number;
    user: { id: string; firstName: string | null; lastName: string | null; phone: string | null; email: string | null } | null;
  };
  refunds: Array<{
    id: string;
    amount: number;
    reason: string | null;
    status: "PENDING" | "COMPLETED" | "FAILED";
    requestedById: string | null;
    createdAt: string;
  }>;
}

export interface PaymentReports {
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

/* ============================== spotplayer ============================== */

export interface SpotplayerStatus {
  enabled: boolean;
  configured: boolean;
  webScriptUrl: string;
  cookieUrl: string;
  deviceLimit: number;
  webDeviceLimit: number;
  licenseDays: number;
}

export interface AdminLicense {
  id: string;
  userId: string;
  courseId: string;
  spotplayerCourseId: string;
  spotplayerLicenseId: string | null;
  status: AdminLicenseStatus;
  deviceLimit: number;
  expiresAt: string | null;
  lastCheckedAt: string | null;
  revokedAt: string | null;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
  user?: { id: string; firstName: string | null; lastName: string | null; phone: string | null; email: string | null };
  course?: { id: string; title: string; slug: string };
}

/* ============================== API ============================== */

export const adminApi = {
  /* overview */
  stats: () => request<AdminStats>("/admin/stats"),

  /* users */
  users: (params: { role?: string; status?: string; search?: string; page?: number; limit?: number } = {}) =>
    request<Paginated<AdminUserSummary>>(`/admin/users${qs(params)}`),
  user: (id: string) => request<AdminUserDetail>(`/admin/users/${encodeURIComponent(id)}`),
  updateUser: (id: string, body: UpdateUserBody) =>
    request<AdminUserSummary>(`/admin/users/${encodeURIComponent(id)}`, { method: "PATCH", body }),
  revokeSessions: (id: string) =>
    request<{ ok: true }>(`/admin/users/${encodeURIComponent(id)}/revoke-sessions`, { method: "POST" }),

  /* staff */
  staff: (params: { role?: string; status?: string; search?: string; page?: number; limit?: number } = {}) =>
    request<Paginated<AdminUserSummary>>(`/admin/staff${qs(params)}`),
  createStaff: (body: CreateStaffBody) =>
    request<AdminStaffCreated>("/admin/staff", { method: "POST", body }),
  updateStaff: (id: string, body: UpdateStaffBody) =>
    request<AdminUserSummary>(`/admin/staff/${encodeURIComponent(id)}`, { method: "PATCH", body }),
  deleteStaff: (id: string) =>
    request<{ ok: true }>(`/admin/staff/${encodeURIComponent(id)}`, { method: "DELETE" }),

  /* audit & settings */
  auditLogs: (params: { action?: string; userId?: string; from?: string; to?: string; page?: number; limit?: number } = {}) =>
    request<Paginated<AdminAuditLog>>(`/admin/audit-logs${qs(params)}`),
  settings: () => request<AdminSetting[]>("/admin/settings"),
  upsertSetting: (key: string, body: { value: unknown; description?: string }) =>
    request<AdminSetting>(`/admin/settings/${encodeURIComponent(key)}`, { method: "PUT", body }),
  deleteSetting: (key: string) =>
    request<{ ok: true }>(`/admin/settings/${encodeURIComponent(key)}`, { method: "DELETE" }),

  /* catalog: categories */
  categories: () => request<{ categories: AdminCategory[] }>("/admin/categories"),
  createCategory: (body: { name: string; slug?: string; description?: string; parentId?: string | null; order?: number; isActive?: boolean }) =>
    request<AdminCategory>("/admin/categories", { method: "POST", body }),
  updateCategory: (id: string, body: Record<string, unknown>) =>
    request<AdminCategory>(`/admin/categories/${encodeURIComponent(id)}`, { method: "PATCH", body }),
  deleteCategory: (id: string) =>
    request<{ ok: true }>(`/admin/categories/${encodeURIComponent(id)}`, { method: "DELETE" }),

  /* catalog: instructors */
  instructors: () => request<AdminInstructor[]>("/admin/instructors"),
  createInstructor: (body: { name: string; bio?: string; avatarUrl?: string; userId?: string }) =>
    request<AdminInstructor>("/admin/instructors", { method: "POST", body }),
  updateInstructor: (id: string, body: Record<string, unknown>) =>
    request<AdminInstructor>(`/admin/instructors/${encodeURIComponent(id)}`, { method: "PATCH", body }),
  deleteInstructor: (id: string) =>
    request<{ ok: true }>(`/admin/instructors/${encodeURIComponent(id)}`, { method: "DELETE" }),

  /* catalog: courses */
  courses: (params: { search?: string; status?: string; field?: string; page?: number; limit?: number } = {}) =>
    request<Paginated<AdminCourseListItem>>(`/admin/courses${qs(params)}`),
  course: (id: string) => request<AdminCourseDetail>(`/admin/courses/${encodeURIComponent(id)}`),
  createCourse: (body: CourseBody) =>
    request<AdminCourseDetail>("/admin/courses", { method: "POST", body }),
  updateCourse: (id: string, body: CourseBody) =>
    request<AdminCourseDetail>(`/admin/courses/${encodeURIComponent(id)}`, { method: "PATCH", body }),
  publishCourse: (id: string) =>
    request<unknown>(`/admin/courses/${encodeURIComponent(id)}/publish`, { method: "POST" }),
  archiveCourse: (id: string) =>
    request<unknown>(`/admin/courses/${encodeURIComponent(id)}/archive`, { method: "POST" }),
  deleteCourse: (id: string) =>
    request<{ ok: true }>(`/admin/courses/${encodeURIComponent(id)}`, { method: "DELETE" }),

  /* catalog: reviews */
  reviews: (params: { page?: number; limit?: number } = {}) =>
    request<Paginated<AdminReview>>(`/admin/reviews${qs(params)}`),
  moderateReview: (id: string, approved: boolean) =>
    request<AdminReview>(`/admin/reviews/${encodeURIComponent(id)}`, { method: "PATCH", body: { approved } }),

  /* enrollments */
  enrollments: (params: { status?: string; courseId?: string; userId?: string; page?: number; limit?: number } = {}) =>
    request<Paginated<AdminEnrollment>>(`/admin/enrollments${qs(params)}`),
  createEnrollment: (body: { userId: string; courseId: string; status?: AdminEnrollmentStatus; expiresAt?: string; source?: string }) =>
    request<AdminEnrollment>("/admin/enrollments", { method: "POST", body }),
  updateEnrollment: (id: string, body: { status?: AdminEnrollmentStatus; expiresAt?: string | null }) =>
    request<AdminEnrollment>(`/admin/enrollments/${encodeURIComponent(id)}`, { method: "PATCH", body }),
  deleteEnrollment: (id: string) =>
    request<{ ok: true }>(`/admin/enrollments/${encodeURIComponent(id)}`, { method: "DELETE" }),

  /* content: files */
  files: (params: { status?: string; category?: string; search?: string; page?: number; limit?: number } = {}) =>
    request<Paginated<AdminFile>>(`/admin/files${qs(params)}`),
  file: (id: string) => request<AdminFile>(`/admin/files/${encodeURIComponent(id)}`),
  uploadFile: (form: FormData) =>
    request<AdminFile>("/admin/files", { method: "POST", body: form }),
  updateFile: (id: string, body: FileBody) =>
    request<AdminFile>(`/admin/files/${encodeURIComponent(id)}`, { method: "PATCH", body }),
  publishFile: (id: string) =>
    request<unknown>(`/admin/files/${encodeURIComponent(id)}/publish`, { method: "POST" }),
  archiveFile: (id: string) =>
    request<unknown>(`/admin/files/${encodeURIComponent(id)}/archive`, { method: "POST" }),
  deleteFile: (id: string) =>
    request<{ ok: true }>(`/admin/files/${encodeURIComponent(id)}`, { method: "DELETE" }),

  /* content: articles */
  articles: (params: { status?: string; category?: string; search?: string; page?: number; limit?: number } = {}) =>
    request<Paginated<AdminArticle>>(`/admin/articles${qs(params)}`),
  article: (id: string) => request<AdminArticle>(`/admin/articles/${encodeURIComponent(id)}`),
  createArticle: (body: ArticleBody) =>
    request<AdminArticle>("/admin/articles", { method: "POST", body }),
  updateArticle: (id: string, body: ArticleBody) =>
    request<AdminArticle>(`/admin/articles/${encodeURIComponent(id)}`, { method: "PATCH", body }),
  publishArticle: (id: string) =>
    request<unknown>(`/admin/articles/${encodeURIComponent(id)}/publish`, { method: "POST" }),
  archiveArticle: (id: string) =>
    request<unknown>(`/admin/articles/${encodeURIComponent(id)}/archive`, { method: "POST" }),
  deleteArticle: (id: string) =>
    request<{ ok: true }>(`/admin/articles/${encodeURIComponent(id)}`, { method: "DELETE" }),
  uploadArticleImage: (form: FormData) =>
    request<{ url: string }>("/admin/articles/images", { method: "POST", body: form }),

  /* content: categories */
  contentCategories: () =>
    request<{ groups: Array<{ kind: "ARTICLE" | "FILE"; categories: AdminContentCategory[] }> }>("/admin/content/categories"),
  createContentCategory: (body: { kind: "ARTICLE" | "FILE"; name: string; slug?: string; description?: string; order?: number; isActive?: boolean }) =>
    request<AdminContentCategory>("/admin/content/categories", { method: "POST", body }),
  updateContentCategory: (id: string, body: Record<string, unknown>) =>
    request<AdminContentCategory>(`/admin/content/categories/${encodeURIComponent(id)}`, { method: "PATCH", body }),
  deleteContentCategory: (id: string) =>
    request<{ ok: true }>(`/admin/content/categories/${encodeURIComponent(id)}`, { method: "DELETE" }),

  /* payments */
  orders: (params: { status?: string; search?: string; page?: number; limit?: number } = {}) =>
    request<Paginated<AdminOrder>>(`/admin/orders${qs(params)}`),
  order: (id: string) => request<AdminOrder>(`/admin/orders/${encodeURIComponent(id)}`),
  payments: (params: { status?: string; gateway?: string; search?: string; page?: number; limit?: number } = {}) =>
    request<Paginated<AdminPayment>>(`/admin/payments${qs(params)}`),
  paymentReports: () => request<PaymentReports>("/admin/payments/reports"),
  refundPayment: (id: string, body: { amount?: number; reason?: string; revokeAccess?: boolean }) =>
    request<unknown>(`/admin/payments/${encodeURIComponent(id)}/refund`, { method: "POST", body }),

  /* spotplayer */
  spotplayerStatus: () => request<SpotplayerStatus>("/admin/spotplayer/status"),
  licenses: (params: { status?: string; search?: string; page?: number; limit?: number } = {}) =>
    request<Paginated<AdminLicense>>(`/admin/spotplayer/licenses${qs(params)}`),
  revokeLicense: (id: string) =>
    request<AdminLicense>(`/admin/spotplayer/licenses/${encodeURIComponent(id)}/revoke`, { method: "POST" }),
  recheckLicense: (id: string) =>
    request<AdminLicense>(`/admin/spotplayer/licenses/${encodeURIComponent(id)}/recheck`, { method: "POST" }),
  verifyCourse: (courseId: string) =>
    request<{ ok: boolean; spotplayerCourseId: string; name: string | null }>(
      `/admin/spotplayer/courses/${encodeURIComponent(courseId)}/verify`,
      { method: "POST" },
    ),
};

export type { ApiPaymentStatusValue };
