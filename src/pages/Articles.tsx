import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { contentApi, type ApiContentCategory } from "../lib/content";
import { fa, jDate } from "../lib/data";
import { useMeta } from "../lib/seo";
import { useAsync } from "../lib/hooks";
import { IcArrow, IcBook, IcChev, IcEye, IcSearch, IcX } from "../lib/ui";

export default function Articles() {
  useMeta({
    title: "مقالات آموزشی کنکور | رَدِ راه",
    description: "مقالات راهنمای داوطلبان کنکور: برنامه‌ریزی، انتخاب رشته و تکنیک‌های تست‌زنی برای ریاضی، تجربی و انسانی.",
    path: "/articles",
  });
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [category, setCategory] = useState("");
  const [page, setPage] = useState(1);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebounced(search.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [search]);

  const categoriesState = useAsync<ApiContentCategory[]>(async () => {
    const res = await contentApi.categories("ARTICLE");
    return res.groups.find((group) => group.kind === "ARTICLE")?.categories ?? [];
  }, []);

  const articlesState = useAsync(
    () =>
      contentApi.articles({
        category: category || undefined,
        search: debounced || undefined,
        page,
        limit: 9,
      }),
    [category, debounced, page],
  );

  const categories = categoriesState.data ?? [];
  const items = articlesState.data?.items ?? [];
  const totalPages = articlesState.data?.totalPages ?? 1;

  return (
    <section className="mx-auto max-w-7xl px-4 pb-24 pt-28 sm:px-6">
      <div className="flex flex-col gap-3">
        <span className="inline-flex w-fit items-center gap-2 rounded-full border border-saff/30 bg-saff/10 px-3 py-1 text-xs font-black text-saff">
          <IcBook className="h-4 w-4" /> مجلهٔ رَدِ راه
        </span>
        <h1 className="font-display text-3xl text-slate-50 sm:text-4xl">مقالات و محتوای آموزشی</h1>
        <p className="max-w-2xl text-sm leading-8 text-slate-400">
          تجربه‌ها، راهنماها و نکته‌های مطالعه برای کنکور و انتخاب رشته؛ از تیم آموزشی رَدِ راه.
        </p>
      </div>

      <div className="mt-8 flex flex-col gap-3 rounded-2xl border border-slate-800 bg-ink2/60 p-4 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <IcSearch className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="جست‌وجو در مقالات…"
            className="inp pr-10"
            aria-label="جست‌وجوی مقاله"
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
          aria-label="دسته‌بندی مقاله"
        >
          <option value="">همهٔ دسته‌بندی‌ها</option>
          {categories.map((item) => (
            <option key={item.id} value={item.slug}>
              {item.name}
            </option>
          ))}
        </select>
      </div>

      {articlesState.loading ? (
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <div key={index} className="h-72 animate-pulse rounded-2xl bg-ink2/70" />
          ))}
        </div>
      ) : articlesState.error ? (
        <div className="mt-8 flex flex-col items-center gap-3 rounded-2xl border border-coral/40 bg-coral/5 p-10 text-center">
          <p className="font-display text-2xl text-slate-100">بارگذاری مقالات ناموفق بود</p>
          <p className="text-sm text-slate-400">{articlesState.error}</p>
          <button onClick={articlesState.reload} className="btn-turq !py-2 text-sm">
            تلاش دوباره
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="mt-8 flex flex-col items-center gap-3 rounded-2xl border border-slate-800 bg-ink2/50 p-12 text-center">
          <IcBook className="h-10 w-10 text-slate-600" />
          <p className="font-display text-2xl text-slate-200">مقاله‌ای یافت نشد</p>
          <p className="max-w-md text-sm leading-7 text-slate-400">
            {category || debounced
              ? "با این فیلترها مقاله‌ای پیدا نشد؛ جست‌وجو یا دسته‌بندی را تغییر بده."
              : "هنوز مقاله‌ای منتشر نشده است؛ به‌زودی مطالب تازه اضافه می‌شوند."}
          </p>
        </div>
      ) : (
        <>
          <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((article) => (
              <Link
                key={article.id}
                to={`/articles/${article.slug}`}
                className="card-hover group flex flex-col overflow-hidden rounded-2xl border border-slate-800 bg-ink2/70"
              >
                <div className="relative aspect-[16/9] w-full overflow-hidden bg-pine/40">
                  {article.coverImageUrl ? (
                    <img
                      src={article.coverImageUrl}
                      alt={article.title}
                      loading="lazy"
                      className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-pine/60 via-ink2 to-ink">
                      <IcBook className="h-10 w-10 text-turq/60" />
                    </div>
                  )}
                  {article.category && (
                    <span className="absolute right-3 top-3 rounded-full bg-ink/85 px-2.5 py-1 text-[10px] font-black text-turq backdrop-blur">
                      {article.category.name}
                    </span>
                  )}
                </div>
                <div className="flex flex-1 flex-col p-5">
                  <h2 className="font-display text-xl leading-8 text-slate-100 transition group-hover:text-turq">
                    {article.title}
                  </h2>
                  {article.excerpt && (
                    <p className="mt-2 line-clamp-3 flex-1 text-sm leading-7 text-slate-400">
                      {article.excerpt}
                    </p>
                  )}
                  <div className="mt-4 flex items-center justify-between border-t border-slate-800 pt-3 text-[11px] text-slate-500">
                    <span className="flex items-center gap-1.5">
                      <IcEye className="h-3.5 w-3.5" /> {fa(article.viewCount)} بازدید
                    </span>
                    <span>
                      {article.publishedAt ? jDate(new Date(article.publishedAt).getTime()) : ""}
                    </span>
                  </div>
                  <span className="mt-3 inline-flex items-center gap-1.5 text-xs font-black text-saff">
                    خواندن مقاله <IcArrow className="h-4 w-4" />
                  </span>
                </div>
              </Link>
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
