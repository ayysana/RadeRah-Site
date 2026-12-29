import { request } from "./api";
import type { Paginated } from "./platform";

export type ContentCategoryKind = "ARTICLE" | "FILE";

export interface ApiContentCategory {
  id: string;
  kind: ContentCategoryKind;
  slug: string;
  name: string;
  description: string | null;
  order: number;
  isActive: boolean;
  _count?: { articles: number; files: number };
}

export interface ApiEducationalFile {
  id: string;
  title: string;
  description: string | null;
  subject: string | null;
  category: { id: string; slug: string; name: string } | null;
  course: { id: string; title: string; slug: string } | null;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  access: "PUBLIC" | "ENROLLED";
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  downloadCount: number;
  canDownload: boolean;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ApiDownloadLink {
  url: string;
  expiresAt: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}

export interface ApiArticleSummary {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  coverImageUrl: string | null;
  category: { id: string; slug: string; name: string } | null;
  tags: string[];
  seoTitle: string | null;
  seoDescription: string | null;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  viewCount: number;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  author: { id: string; name: string | null } | null;
}

export interface ApiArticleDetail extends ApiArticleSummary {
  content: string;
  related: ApiArticleSummary[];
}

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

export const contentApi = {
  categories: (kind?: ContentCategoryKind) =>
    request<{
      groups: Array<{ kind: ContentCategoryKind; categories: ApiContentCategory[] }>;
    }>(`/content/categories${qs({ kind })}`),

  files: (params: {
    category?: string;
    subject?: string;
    courseId?: string;
    search?: string;
    page?: number;
    limit?: number;
  } = {}) => request<Paginated<ApiEducationalFile>>(`/files${qs(params)}`),

  file: (id: string) =>
    request<ApiEducationalFile>(`/files/${encodeURIComponent(id)}`),

  fileDownloadLink: (id: string) =>
    request<ApiDownloadLink>(`/files/${encodeURIComponent(id)}/download-link`, {
      method: "POST",
    }),

  articles: (params: {
    category?: string;
    tag?: string;
    search?: string;
    page?: number;
    limit?: number;
  } = {}) => request<Paginated<ApiArticleSummary>>(`/articles${qs(params)}`),

  article: (slug: string) =>
    request<ApiArticleDetail>(`/articles/${encodeURIComponent(slug)}`),
};
