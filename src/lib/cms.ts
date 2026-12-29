import { request } from "./api";

/* ================= کلاینت محتوای عمومی (CMS) ================= */

export type CmsBlock =
  | { type: "heading"; text: string }
  | { type: "paragraph"; text: string }
  | { type: "list"; text?: string; items: string[] }
  | { type: "faq"; faq: Array<{ q: string; a: string }> }
  | { type: "cta"; text?: string; linkUrl: string; linkLabel?: string };

export interface ApiCmsPage {
  id: string;
  slug: string;
  title: string;
  blocks: CmsBlock[];
  seoTitle: string | null;
  seoDescription: string | null;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ApiBanner {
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

export const cmsApi = {
  /** صفحهٔ منتشرشدهٔ عمومی (۴۰۴ برای پیش‌نویس‌ها). */
  page: (slug: string) => request<ApiCmsPage>(`/cms/pages/${encodeURIComponent(slug)}`),

  /** بنرهای فعال یک جایگاه، مرتب بر اساس order. */
  banners: (position: "HOME_HERO" | "HOME_STRIP") =>
    request<{ items: ApiBanner[] }>(`/cms/banners?position=${position}`),
};
