import { useEffect } from "react";

/* ================= سئوی سمت کلاینت ================= */

export interface MetaOptions {
  /** عنوان کامل صفحه (جایگزین document.title می‌شود). */
  title: string;
  /** توضیح متا (۱۵۰ تا ۳۰۰ نویسه). */
  description: string;
  /** مسیر کامل نسبی برای canonical، مثل /courses/med. */
  path?: string;
  /** نوع محتوا برای شبکه‌های اجتماعی. */
  type?: "website" | "article";
  /** نشانی تصویر برای og:image (اختیاری). */
  image?: string;
  /** جلوگیری از ایندکس (مثلاً داشبورد و پرداخت). */
  noIndex?: boolean;
}

function upsertMeta(attr: "name" | "property", key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

function upsertLink(rel: string, href: string) {
  let el = document.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
  if (!el) {
    el = document.createElement("link");
    el.setAttribute("rel", rel);
    document.head.appendChild(el);
  }
  el.setAttribute("href", href);
}

const SITE_NAME = "رَدِ راه";

/**
 * عنوان، توضیح، canonical و تگ‌های Open Graph هر صفحه را به‌روزرسانی می‌کند.
 * HashRouter استفاده می‌شود، پس canonical با هش ساخته می‌شود و دقت خطا
 * ایندکس‌شدن صفحه‌های خصوصی را با noIndex می‌بندیم.
 */
export function useMeta(options: MetaOptions): void {
  const { title, description, path, type = "website", image, noIndex } = options;

  useEffect(() => {
    document.title = title;
    upsertMeta("name", "description", description);
    upsertMeta("property", "og:title", title);
    upsertMeta("property", "og:description", description);
    upsertMeta("property", "og:site_name", SITE_NAME);
    upsertMeta("property", "og:type", type);
    upsertMeta("name", "twitter:card", "summary_large_image");
    upsertMeta("name", "twitter:title", title);
    upsertMeta("name", "twitter:description", description);
    if (image) {
      upsertMeta("property", "og:image", image);
      upsertMeta("name", "twitter:image", image);
    }
    upsertMeta("name", "robots", noIndex ? "noindex, nofollow" : "index, follow");
    if (path) {
      const base = window.location.origin;
      upsertLink("canonical", `${base}/#${path}`);
      upsertMeta("property", "og:url", `${base}/#${path}`);
    }
    return () => {
      /* صفحه‌های SPA عنوان/متا را در useEffect بعدی بازنویسی می‌کنند؛
         نیازی به پاک‌سازی جداگانه نیست. */
    };
  }, [title, description, path, type, image, noIndex]);
}

/* ---------- پیش‌فرض‌های مشترک صفحات ---------- */

export const HOME_META: MetaOptions = {
  title: "رَدِ راه | مشاورهٔ کنکور، سمینار معرفی رشته و دوره‌های تخصصی",
  description:
    "رَدِ راه پلتفرم داوطلبان کنکور است: مشاورهٔ آنلاین با رتبه‌برترها، سمینارهای زندهٔ معرفی رشته و دوره‌های تخصصی ریاضی، تجربی و انسانی با پخش محافظت‌شده.",
  path: "/",
};

export function pageMeta(overrides: Partial<MetaOptions> & { title: string; description: string }): MetaOptions {
  return { type: "website", ...overrides };
}
