import { Link, useParams } from "react-router-dom";
import { useMemo } from "react";
import { contentApi, type ApiArticleDetail } from "../lib/content";
import { fa, jDate } from "../lib/data";
import { useMeta } from "../lib/seo";
import { useAsync } from "../lib/hooks";
import { IcArrow, IcBook, IcEye, IcClock } from "../lib/ui";

export default function ArticleDetail() {
  const { slug } = useParams();
  const articleState = useAsync<ApiArticleDetail | null>(
    async () => {
      if (!slug) return null;
      return contentApi.article(slug);
    },
    [slug],
  );

  const loadedArticle = articleState.data;
  const bodyHtml = useMemo(() => {
    if (!loadedArticle) return "";
    const document = new DOMParser().parseFromString(loadedArticle.content, "text/html");
    document.body.querySelectorAll('img:not([src]), img[src=""]').forEach((image) => image.remove());
    const firstImage = document.body.querySelector("figure:first-child img");
    if (firstImage && loadedArticle.coverImageUrl && firstImage.getAttribute("src") === loadedArticle.coverImageUrl) {
      firstImage.remove();
    }
    return document.body.innerHTML;
  }, [loadedArticle]);
  useMeta({
    title: loadedArticle ? `${loadedArticle.title} | مجلهٔ رَدِ راه` : "مقاله | رَدِ راه",
    description: loadedArticle?.seoDescription ?? loadedArticle?.excerpt ?? "مقالات راهنمای داوطلبان کنکور در رَدِ راه.",
    path: `/articles/${slug}`,
    type: "article",
  });

  if (articleState.loading) {
    return (
      <section className="mx-auto max-w-3xl px-4 pb-24 pt-28 sm:px-6">
        <div className="h-6 w-32 animate-pulse rounded bg-ink2" />
        <div className="mt-5 h-12 w-3/4 animate-pulse rounded-lg bg-ink2" />
        <div className="mt-4 h-5 w-1/2 animate-pulse rounded bg-ink2" />
        <div className="mt-8 aspect-[16/9] animate-pulse rounded-2xl bg-ink2/70" />
        <div className="mt-8 space-y-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <div key={index} className="h-5 animate-pulse rounded bg-ink2/70" />
          ))}
        </div>
      </section>
    );
  }

  if (articleState.error || !articleState.data) {
    return (
      <section className="mx-auto flex min-h-[60vh] max-w-2xl flex-col items-center justify-center gap-4 px-4 pt-16 text-center">
        <IcBook className="h-12 w-12 text-slate-600" />
        <p className="font-display text-3xl text-slate-100">مقاله پیدا نشد</p>
        <p className="max-w-md text-sm leading-7 text-slate-400">
          {articleState.error || "این مقاله حذف شده یا هنوز منتشر نشده است."}
        </p>
        <Link to="/articles" className="btn-turq">
          بازگشت به مقالات
        </Link>
      </section>
    );
  }

  const article = articleState.data;


  return (
    <article className="article-page mx-auto max-w-5xl px-4 pb-24 pt-28 sm:px-8">
      <Link
        to="/articles"
        className="inline-flex items-center gap-2 text-xs font-bold text-turq transition hover:text-teal-200"
      >
        <IcArrow className="h-4 w-4 rotate-180" /> همهٔ مقالات
      </Link>

      <header className="article-header mt-8 max-w-4xl">
        <p className="mb-5 text-xs font-black tracking-wide text-saff">مجلهٔ رَدِ راه <span className="px-2 text-slate-600">/</span> {article.category?.name ?? "مقالات"}</p>
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-black">
          {article.category && (
            <Link
              to="/articles"
              className="rounded-full bg-turq/12 px-3 py-1 text-turq"
            >
              {article.category.name}
            </Link>
          )}
          {article.publishedAt && (
            <span className="flex items-center gap-1.5 text-slate-500">
              <IcClock className="h-3.5 w-3.5" />
              {jDate(new Date(article.publishedAt).getTime())}
            </span>
          )}
          <span className="flex items-center gap-1.5 text-slate-500">
            <IcEye className="h-3.5 w-3.5" /> {fa(article.viewCount)} بازدید
          </span>
        </div>

        <h1 className="mt-5 font-display text-3xl leading-[1.6] text-slate-50 sm:text-5xl sm:leading-[1.55]">
          {article.title}
        </h1>
        {article.excerpt && (
          <p className="mt-5 max-w-3xl text-base leading-9 text-slate-300 sm:text-lg sm:leading-10">{article.excerpt}</p>
        )}
        {article.author?.name && (
          <p className="mt-4 text-xs font-bold text-slate-500">
            نویسنده: <span className="text-slate-300">{article.author.name}</span>
          </p>
        )}
      </header>

      {article.coverImageUrl && (
        <div className="mt-9 overflow-hidden rounded-2xl border border-slate-700/70 bg-ink2 sm:mt-12">
          <img
            src={article.coverImageUrl}
            alt={article.title}
            className="aspect-[16/9] w-full object-cover"
          />
        </div>
      )}

      <div className="article-content mx-auto max-w-3xl">
        <div className="article-body mt-10 sm:mt-14" dangerouslySetInnerHTML={{ __html: bodyHtml }} />

      {article.tags.length > 0 && (
        <div className="mt-10 flex flex-wrap items-center gap-2 border-t border-slate-800 pt-6">
          <span className="text-xs font-black text-slate-500">برچسب‌ها:</span>
          {article.tags.map((tag) => (
            <span
              key={tag}
              className="rounded-lg border border-slate-700 bg-ink2 px-3 py-1 text-xs font-bold text-slate-300"
            >
              #{tag}
            </span>
          ))}
        </div>
      )}

      {article.related.length > 0 && (
        <section className="mt-12">
          <h2 className="font-display text-2xl text-slate-100">مقالات مرتبط</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            {article.related.map((item) => (
              <Link
                key={item.id}
                to={`/articles/${item.slug}`}
                className="card-hover rounded-2xl border border-slate-800 bg-ink2/70 p-4"
              >
                <h3 className="font-display text-lg leading-7 text-slate-100 transition hover:text-turq">
                  {item.title}
                </h3>
                {item.excerpt && (
                  <p className="mt-2 line-clamp-2 text-xs leading-6 text-slate-400">{item.excerpt}</p>
                )}
              </Link>
            ))}
          </div>
        </section>
      )}
      </div>
    </article>
  );
}
