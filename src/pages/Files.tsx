import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { contentApi, type ApiContentCategory, type ApiEducationalFile } from "../lib/content";
import { fa, jDate } from "../lib/data";
import { useMeta } from "../lib/seo";
import { useAsync } from "../lib/hooks";
import { useStore } from "../lib/store";
import {
  IcBook, IcChev, IcClock, IcLock, IcSearch, IcX,
} from "../lib/ui";

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${fa(bytes)} بایت`;
  if (bytes < 1024 * 1024) return `${fa(Math.round(bytes / 1024))} کیلوبایت`;
  return `${fa((bytes / (1024 * 1024)).toFixed(1))} مگابایت`;
}

function triggerDownload(url: string, fileName: string): void {
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.rel = "noopener";
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

export default function Files() {
  useMeta({
    title: "جزوه‌ها و فایل‌های آموزشی | رَدِ راه",
    description: "جزوه‌ها، خلاصه‌ها و فایل‌های آموزشی رایگان کنکور؛ مرتب‌شده بر اساس درس، رشته و دوره.",
    path: "/files",
  });
  const { toast } = useStore();
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [category, setCategory] = useState("");
  const [page, setPage] = useState(1);
  const [downloading, setDownloading] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebounced(search.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [search]);

  const categoriesState = useAsync<ApiContentCategory[]>(async () => {
    const res = await contentApi.categories("FILE");
    return res.groups.find((group) => group.kind === "FILE")?.categories ?? [];
  }, []);

  const filesState = useAsync(
    () =>
      contentApi.files({
        category: category || undefined,
        search: debounced || undefined,
        page,
        limit: 12,
      }),
    [category, debounced, page],
  );

  const categories = categoriesState.data ?? [];
  const items = filesState.data?.items ?? [];
  const totalPages = filesState.data?.totalPages ?? 1;

  const activeFilters = useMemo(
    () => Boolean(debounced || category),
    [debounced, category],
  );

  const download = async (file: ApiEducationalFile) => {
    if (!file.canDownload) {
      toast("برای دانلود این فایل باید در دورهٔ مرتبط ثبت‌نام کنی.", "err");
      return;
    }
    setDownloading(file.id);
    try {
      const link = await contentApi.fileDownloadLink(file.id);
      triggerDownload(link.url, link.fileName);
      toast("دانلود فایل آغاز شد.");
    } catch (err) {
      toast(err instanceof Error ? err.message : "دانلود فایل انجام نشد.", "err");
    } finally {
      setDownloading(null);
    }
  };

  return (
    <section className="mx-auto max-w-7xl px-4 pb-24 pt-28 sm:px-6">
      <div className="flex flex-col gap-3">
        <span className="inline-flex w-fit items-center gap-2 rounded-full border border-turq/30 bg-turq/10 px-3 py-1 text-xs font-black text-turq">
          <IcBook className="h-4 w-4" /> کتابخانهٔ رَدِ راه
        </span>
        <h1 className="font-display text-3xl text-slate-50 sm:text-4xl">فایل‌های آموزشی</h1>
        <p className="max-w-2xl text-sm leading-8 text-slate-400">
          جزوه‌ها، خلاصه‌ها و منابع مطالعهٔ کنکور؛ دسته‌بندی‌شده بر اساس درس، موضوع و دوره.
        </p>
      </div>

      <div className="mt-8 flex flex-col gap-3 rounded-2xl border border-slate-800 bg-ink2/60 p-4 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <IcSearch className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="جست‌وجو در عنوان و توضیح فایل‌ها…"
            className="inp pr-10"
            aria-label="جست‌وجوی فایل"
          />
          {search && (
            <button
              onClick={() => setSearch("")}
              className="absolute left-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-500 hover:text-slate-200"
              aria-label="پاک‌کردن جست‌وجو"
            >
              <IcX className="h-4 w-4" />
            </button>
          )}
        </div>
        <select
          value={category}
          onChange={(event) => {
            setCategory(event.target.value);
            setPage(1);
          }}
          className="inp sm:w-56"
          aria-label="دسته‌بندی فایل"
        >
          <option value="">همهٔ دسته‌بندی‌ها</option>
          {categories.map((item) => (
            <option key={item.id} value={item.slug}>
              {item.name}
            </option>
          ))}
        </select>
      </div>

      {filesState.loading ? (
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <div key={index} className="h-52 animate-pulse rounded-2xl bg-ink2/70" />
          ))}
        </div>
      ) : filesState.error ? (
        <div className="mt-8 flex flex-col items-center gap-3 rounded-2xl border border-coral/40 bg-coral/5 p-10 text-center">
          <p className="font-display text-2xl text-slate-100">بارگذاری فایل‌ها ناموفق بود</p>
          <p className="text-sm text-slate-400">{filesState.error}</p>
          <button onClick={filesState.reload} className="btn-turq !py-2 text-sm">
            تلاش دوباره
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="mt-8 flex flex-col items-center gap-3 rounded-2xl border border-slate-800 bg-ink2/50 p-12 text-center">
          <IcBook className="h-10 w-10 text-slate-600" />
          <p className="font-display text-2xl text-slate-200">فایلی یافت نشد</p>
          <p className="max-w-md text-sm leading-7 text-slate-400">
            {activeFilters
              ? "با این فیلترها فایلی پیدا نشد؛ جست‌وجو یا دسته‌بندی را تغییر بده."
              : "هنوز فایل آموزشی منتشر نشده است؛ به‌زودی جزوه‌های جدید اضافه می‌شوند."}
          </p>
          {activeFilters && (
            <button
              onClick={() => {
                setSearch("");
                setCategory("");
              }}
              className="btn-ghost !py-2 text-sm"
            >
              پاک‌کردن فیلترها
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((file) => (
              <article
                key={file.id}
                className="card-hover flex flex-col rounded-2xl border border-slate-800 bg-ink2/70 p-5"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-turq/10 text-turq">
                    <IcBook className="h-5 w-5" />
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-1 text-[10px] font-black ${
                      file.access === "PUBLIC"
                        ? "bg-turq/12 text-turq"
                        : "bg-saff/15 text-saff"
                    }`}
                  >
                    {file.access === "PUBLIC" ? "عمومی" : "ویژهٔ دوره"}
                  </span>
                </div>
                <h2 className="mt-3 font-display text-xl leading-8 text-slate-100">{file.title}</h2>
                {file.description && (
                  <p className="mt-2 line-clamp-2 text-sm leading-7 text-slate-400">{file.description}</p>
                )}
                <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                  {file.category && (
                    <span className="rounded-md bg-ink px-2 py-0.5 font-bold text-slate-300">
                      {file.category.name}
                    </span>
                  )}
                  {file.subject && (
                    <span className="rounded-md bg-ink px-2 py-0.5 font-bold text-slate-300">
                      {file.subject}
                    </span>
                  )}
                  <span className="flex items-center gap-1">
                    <IcClock className="h-3.5 w-3.5" /> {formatSize(file.sizeBytes)}
                  </span>
                </div>
                {file.course && (
                  <Link
                    to={`/courses/${file.course.slug}`}
                    className="mt-3 text-xs font-bold text-turq hover:underline"
                  >
                    دورهٔ مرتبط: {file.course.title}
                  </Link>
                )}
                <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-800 pt-4">
                  <span className="text-[11px] text-slate-500">
                    {file.publishedAt ? jDate(new Date(file.publishedAt).getTime()) : ""}
                  </span>
                  {file.canDownload ? (
                    <button
                      onClick={() => download(file)}
                      disabled={downloading === file.id}
                      className="btn-saff !px-4 !py-2 text-xs disabled:opacity-60"
                    >
                      {downloading === file.id ? "در حال آماده‌سازی…" : "دانلود فایل"}
                    </button>
                  ) : (
                    <span className="flex items-center gap-1.5 rounded-lg bg-ink px-3 py-2 text-[11px] font-bold text-slate-400">
                      <IcLock className="h-3.5 w-3.5 text-saff" /> نیازمند ثبت‌نام
                    </span>
                  )}
                </div>
              </article>
            ))}
          </div>

          {totalPages > 1 && (
            <div className="mt-8 flex items-center justify-center gap-3">
              <button
                onClick={() => setPage((value) => Math.max(1, value - 1))}
                disabled={page <= 1}
                className="btn-ghost !py-2 text-sm disabled:opacity-40"
              >
                <IcChev className="h-4 w-4 rotate-90" /> قبلی
              </button>
              <span className="text-sm font-bold text-slate-400">
                صفحهٔ {fa(page)} از {fa(totalPages)}
              </span>
              <button
                onClick={() => setPage((value) => Math.min(totalPages, value + 1))}
                disabled={page >= totalPages}
                className="btn-ghost !py-2 text-sm disabled:opacity-40"
              >
                بعدی <IcChev className="h-4 w-4 -rotate-90" />
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
