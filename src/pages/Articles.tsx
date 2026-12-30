import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { contentApi, type ApiArticleSummary, type ApiContentCategory } from "../lib/content";
import { fa, jDate } from "../lib/data";
import { useMeta } from "../lib/seo";
import { useAsync } from "../lib/hooks";
import { IcBook, IcChev, IcEye, IcSearch, IcX } from "../lib/ui";

function ArticleCard({ article, featured = false }: { article: ApiArticleSummary; featured?: boolean }) {
  return (
    <Link to={`/articles/${article.slug}`} className={`card-hover group flex h-full flex-col overflow-hidden rounded-2xl border border-slate-800 bg-ink2/70 transition hover:border-turq/40 ${featured ? "lg:min-h-72 lg:flex-row" : ""}`}>
      <div className={`relative overflow-hidden bg-pine/40 ${featured ? "h-56 lg:h-auto lg:w-2/5" : "h-48"}`}>
        {article.coverImageUrl ? (
          <img src={article.coverImageUrl} alt={article.title} loading={featured ? "eager" : "lazy"} className="h-full w-full object-cover transition duration-700 group-hover:scale-105" />
        ) : (
          <div className="dotgrid flex h-full items-center justify-center bg-ink"><IcBook className="h-12 w-12 text-turq/40" /></div>
        )}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-ink2/70 to-transparent" />
        {article.category && <span className="absolute right-3 top-3 rounded-full bg-ink/90 px-3 py-1 text-[10px] font-black text-turq">{article.category.name}</span>}
      </div>
      <div className={`flex flex-1 flex-col p-5 ${featured ? "sm:p-8" : ""}`}>
        <h2 className={`font-display leading-snug text-slate-50 transition group-hover:text-turq ${featured ? "text-2xl sm:text-3xl" : "text-xl"}`}>{article.title}</h2>
        {article.excerpt && <p className="mt-3 line-clamp-3 text-sm leading-7 text-slate-400">{article.excerpt}</p>}
        <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-slate-800 pt-4 text-[11px] text-slate-500">
          <span className="font-bold text-slate-300">{article.author?.name || "تحریریهٔ رَدِ راه"}</span>
          <span className="flex items-center gap-1"><IcEye className="h-3.5 w-3.5 text-turq" /> {fa(article.viewCount)} بازدید</span>
          {article.publishedAt && <span className="mr-auto">{jDate(new Date(article.publishedAt).getTime())}</span>}
        </div>
      </div>
    </Link>
  );
}

export default function Articles() {
  useMeta({ title: "مجلهٔ آموزشی | رَدِ راه", description: "مقالات و راهنماهای آموزشی دربارهٔ مهندسی، صنعت و فناوری.", path: "/articles" });
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [category, setCategory] = useState("");
  const [page, setPage] = useState(1);

  useEffect(() => {
    const timer = setTimeout(() => { setDebounced(search.trim()); setPage(1); }, 350);
    return () => clearTimeout(timer);
  }, [search]);

  const categoriesState = useAsync<ApiContentCategory[]>(async () => {
    const result = await contentApi.categories("ARTICLE");
    return result.groups.find((group) => group.kind === "ARTICLE")?.categories ?? [];
  }, []);
  const articlesState = useAsync(() => contentApi.articles({ category: category || undefined, search: debounced || undefined, page, limit: 10 }), [category, debounced, page]);
  const categories = categoriesState.data ?? [];
  const items = articlesState.data?.items ?? [];
  const totalPages = articlesState.data?.totalPages ?? 1;
  const [featured, ...remaining] = items;

  return (
    <div className="pb-24">
      <section className="dotgrid relative overflow-hidden pb-10 pt-28">
        <div className="pointer-events-none absolute -right-24 top-0 h-80 w-80 rounded-full bg-saff/8 blur-3xl" />
        <div className="relative mx-auto max-w-7xl px-4 sm:px-6">
          <nav aria-label="مسیر صفحه" className="flex items-center gap-2 text-xs text-slate-500"><Link to="/" className="hover:text-turq">خانه</Link><span>/</span><span className="text-slate-300">مقالات آموزشی</span></nav>
          <h1 className="mt-5 max-w-2xl font-display text-4xl leading-tight text-slate-50 sm:text-5xl">مقالات و <span className="text-saff">محتوای آموزشی</span></h1>
          <p className="mt-4 max-w-2xl leading-8 text-slate-400">محتوای کاربردی و علمی برای دانش‌آموزان و دانشجویان مهندسی؛ از مفاهیم پایه و آموزش نرم‌افزارهای تخصصی تا فناوری خودرو و فناوری‌های نو.</p>
          <div className="mt-8 flex flex-wrap gap-2" aria-label="موضوع مقاله">
            {[{ slug: "", name: "همهٔ موضوع‌ها" }, ...categories].map((item) => (
              <button key={item.slug} type="button" aria-pressed={category === item.slug} onClick={() => { setCategory(item.slug); setPage(1); }} className={`cursor-pointer rounded-full border px-4 py-1.5 text-xs font-black transition ${category === item.slug ? "border-saff bg-saff/12 text-saff" : "border-slate-700 text-slate-400 hover:border-slate-500"}`}>{item.name}</button>
            ))}
          </div>
          <div className="relative mt-5 max-w-sm">
            <IcSearch className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="جست‌وجو در مقالات…" className="inp pr-10" aria-label="جست‌وجوی مقاله" />
            {search && <button onClick={() => setSearch("")} className="absolute left-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-500 hover:text-slate-200" aria-label="پاک‌کردن جست‌وجو"><IcX className="h-4 w-4" /></button>}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 sm:px-6" aria-label="فهرست مقالات">
        {articlesState.loading ? (
          <div className="space-y-6"><div className="h-72 animate-pulse rounded-2xl bg-ink2/70" /><div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 3 }, (_, index) => <div key={index} className="h-72 animate-pulse rounded-2xl bg-ink2/70" />)}</div></div>
        ) : articlesState.error ? (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-coral/40 bg-coral/5 p-10 text-center"><p className="font-display text-2xl text-slate-100">بارگذاری مقالات ناموفق بود</p><p className="text-sm text-slate-400">{articlesState.error}</p><button onClick={articlesState.reload} className="btn-turq !py-2 text-sm">تلاش دوباره</button></div>
        ) : !featured ? (
          <div className="rounded-2xl border border-dashed border-slate-700 bg-ink2/50 p-10 text-center sm:p-14"><span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-slate-800 text-slate-400"><IcBook className="h-8 w-8" /></span><h2 className="mt-4 font-display text-2xl text-slate-100">{category || debounced ? "مقاله‌ای یافت نشد" : "اولین مقالات به‌زودی منتشر می‌شود"}</h2><p className="mx-auto mt-2 max-w-md text-sm leading-7 text-slate-400">{category || debounced ? "با این فیلترها مقاله‌ای پیدا نشد؛ جست‌وجو یا دسته‌بندی را تغییر بده." : "مقالات آموزشی و مطالب تازه به‌زودی در این بخش منتشر می‌شوند."}</p></div>
        ) : (
          <div className="space-y-6"><ArticleCard article={featured} featured />{remaining.length > 0 && <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">{remaining.map((article) => <ArticleCard key={article.id} article={article} />)}</div>}</div>
        )}
        {!articlesState.loading && !articlesState.error && totalPages > 1 && <div className="mt-8 flex items-center justify-center gap-3"><button onClick={() => setPage((value) => Math.max(1, value - 1))} disabled={page <= 1} className="btn-ghost !py-2 text-sm disabled:opacity-40"><IcChev className="h-4 w-4 rotate-90" /> قبلی</button><span className="text-sm font-bold text-slate-400">صفحهٔ {fa(page)} از {fa(totalPages)}</span><button onClick={() => setPage((value) => Math.min(totalPages, value + 1))} disabled={page >= totalPages} className="btn-ghost !py-2 text-sm disabled:opacity-40">بعدی <IcChev className="h-4 w-4 -rotate-90" /></button></div>}
      </section>
    </div>
  );
}
