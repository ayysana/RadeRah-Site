import { request } from "./api";

export type PlatformField = "exp" | "math" | "hum";

export interface Paginated<T> {
  items: T[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ApiCategory {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  parentId: string | null;
  order: number;
  isActive: boolean;
  courseCount: number;
  children: ApiCategory[];
}

export interface ApiRating {
  avg: number;
  count: number;
}

export interface ApiCourseSummary {
  id: string;
  slug: string;
  title: string;
  subtitle: string | null;
  field: PlatformField;
  category: { id: string; slug: string; name: string } | null;
  instructor: { id: string; name: string; bio: string | null; avatarUrl: string | null } | null;
  teacherName: string;
  price: number;
  compareAtPrice: number | null;
  durationHours: number;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  featured: boolean;
  coverImageUrl: string | null;
  lessonCount: number;
  sectionCount: number;
  studentCount: number;
  rating: ApiRating;
  createdAt: string;
  publishedAt: string | null;
}

export interface ApiLesson {
  id: string;
  title: string;
  description: string | null;
  order: number;
  durationMinutes: number;
  isFreePreview: boolean;
  locked: boolean;
  completed: boolean;
}

export interface ApiSection {
  id: string;
  title: string;
  description: string | null;
  order: number;
  lessons: ApiLesson[];
}

export interface ApiReview {
  id: string;
  rating: number;
  comment: string;
  createdAt: string;
  userName: string;
}

export interface ApiEnrollmentSummary {
  id: string;
  userId: string;
  courseId: string;
  status: "ACTIVE" | "EXPIRED" | "REVOKED";
  source: string;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ApiCourseDetail extends ApiCourseSummary {
  description: string;
  sections: ApiSection[];
  reviews: ApiReview[];
  enrolled: boolean;
  enrollment: ApiEnrollmentSummary | null;
  progress: { completed: number; total: number; percent: number };
}

export interface ApiMyEnrollment extends ApiEnrollmentSummary {
  course: {
    id: string;
    slug: string;
    title: string;
    field: PlatformField;
    teacherName: string;
    coverImageUrl: string | null;
    durationHours: number;
    lessonCount: number;
  };
  progress: { completed: number; total: number; percent: number };
}

export interface ApiEnrollmentDetail {
  course: {
    id: string;
    slug: string;
    title: string;
    field: PlatformField;
    teacherName: string;
    coverImageUrl: string | null;
    durationHours: number;
  };
  enrollment: ApiEnrollmentSummary;
  progress: { completed: number; total: number; percent: number };
  sections: Array<{
    id: string;
    title: string;
    description: string | null;
    order: number;
    lessons: Array<{
      id: string;
      title: string;
      description: string | null;
      order: number;
      durationMinutes: number;
      isFreePreview: boolean;
      completed: boolean;
      watchedSeconds: number;
    }>;
  }>;
}

export interface ApiLessonAccess {
  id: string;
  courseId: string;
  courseTitle: string;
  title: string;
  description: string | null;
  durationMinutes: number;
  isFreePreview: boolean;
  spotplayerLessonKey: string | null;
  canTrackProgress: boolean;
}

/** Authorized SpotPlayer web-player session for a single lesson. */
export interface ApiPlayerAccess {
  lessonId: string;
  courseId: string;
  courseSlug: string;
  title: string;
  spotplayerCourseId: string;
  spotplayerItemId: string;
  licenseKey: string;
  expiresAt: string | null;
  status: "ACTIVE" | "EXPIRED" | "REVOKED" | "FAILED";
  player: {
    scriptUrl: string;
    cookieUrl: string;
    sidePanel: boolean;
  };
}

function queryString(params: Record<string, string | number | boolean | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") search.set(key, String(value));
  }
  const qs = search.toString();
  return qs ? `?${qs}` : "";
}

export const platform = {
  categories: () => request<{ categories: ApiCategory[] }>("/categories"),

  courses: (params: {
    field?: PlatformField | "all";
    category?: string;
    search?: string;
    featured?: boolean;
    page?: number;
    limit?: number;
  } = {}) =>
    request<Paginated<ApiCourseSummary>>(
      `/courses${queryString({
        field: params.field && params.field !== "all" ? params.field : undefined,
        category: params.category,
        search: params.search,
        featured: params.featured ? "true" : undefined,
        page: params.page,
        limit: params.limit,
      })}`,
    ),

  course: (slug: string) =>
    request<ApiCourseDetail>(`/courses/${encodeURIComponent(slug)}`),

  lesson: (slug: string, lessonId: string) =>
    request<ApiLessonAccess>(
      `/courses/${encodeURIComponent(slug)}/lessons/${encodeURIComponent(lessonId)}`,
    ),

  player: (slug: string, lessonId: string) =>
    request<ApiPlayerAccess>(
      `/courses/${encodeURIComponent(slug)}/lessons/${encodeURIComponent(lessonId)}/player`,
    ),

  review: (slug: string, body: { rating: number; comment: string }) =>
    request<ApiReview>(`/courses/${encodeURIComponent(slug)}/reviews`, {
      method: "POST",
      body,
    }),

  enroll: (courseId: string) =>
    request<ApiEnrollmentSummary>("/enrollments", {
      method: "POST",
      body: { courseId },
    }),

  myEnrollments: () => request<ApiMyEnrollment[]>("/enrollments/me"),

  myEnrollment: (courseId: string) =>
    request<ApiEnrollmentDetail>(`/enrollments/me/${encodeURIComponent(courseId)}`),

  updateProgress: (
    courseId: string,
    body: { lessonId: string; completed?: boolean; watchedSeconds?: number },
  ) =>
    request<{
      id: string;
      lessonId: string;
      completed: boolean;
      watchedSeconds: number;
      completedAt: string | null;
    }>(`/enrollments/${encodeURIComponent(courseId)}/progress`, {
      method: "POST",
      body,
    }),
};
