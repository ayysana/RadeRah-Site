import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { jDate } from "../lib/data";
import { useAsync } from "../lib/hooks";
import { cmsApi, type CmsBlock } from "../lib/cms";
import { useMeta } from "../lib/seo";
import { IcArrow, IcCheck, IcChev, Reveal } from "../lib/ui";

/* ---------- رندر بلوک‌های محتوای CMS ---------- */

function Block({ block }: { block: CmsBlock }) {
  switch (block.type) {
    case "heading":
      return <h2 className="font-display text-3xl leading-snug text-slate-50">{block.text}</h2>;
    case "paragraph":
      return <p className="leading-9 text-slate-300">{block.text}</p>;
    case "list":
      return (
        <div>
          {block.text && <p className="mb-3 font-black text-slate-200">{block.text}</p>}
          <ul className="space-y-2.5">
            {block.items.map((item) => (
              <li key={item} className="flex items-start gap-2.5 text-slate-300">
                <IcCheck className="mt-1.5 h-4 w-4 shrink-0 text-turq" /> {item}
              </li>
            ))}
          </ul>
        </div>
      );
    case "faq":
      return (
        <div className="space-y-3">
          {block.faq.map((item) => (
            <FaqItem key={item.q} q={item.q} a={item.a} />
          ))}
        </div>
      );
    case "cta":
      return (
        <div className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-turq/30 bg-pine/40 p-6 sm:flex-row sm:items-center">
          <p className="text-sm leading-7 text-slate-300">{block.text}</p>
          <Link to={block.linkUrl} className="btn-turq shrink-0 justify-center">
            {block.linkLabel ?? "شروع کن"} <IcArrow className="h-5 w-5" />
          </Link>
        </div>
      );
    default:
      return null;
  }
}

function FaqItem({ q, a }: { q: string; a: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="overflow-hidden rounded-xl border border-slate-800 bg-ink2/70">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex w-full cursor-pointer items-center justify-between gap-3 p-4 text-right"
        aria-expanded={open}
      >
        <span className="text-sm font-black text-slate-100">{q}</span>
        <IcChev className={`h-4 w-4 shrink-0 text-turq transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open && <p className="border-t border-slate-800 p-4 text-sm leading-8 text-slate-400">{a}</p>}
    </div>
  );
}

/* ---------- صفحهٔ عمومی /p/:slug ---------- */
export default function CmsPageView() {
  const { slug = "" } = useParams();
  const state = useAsync(() => cmsApi.page(slug), [slug]);

  // متا باید قبل از هر بازگشت زودهنگام صدا زده شود (Rules of Hooks).
  const page = state.data;
  useMeta({
    title: page ? `${page.seoTitle ?? page.title} | رَدِ راه` : "صفحه پیدا نشد | رَدِ راه",
    description: page?.seoDescription ?? "صفحهٔ رسمی رَدِ راه.",
    path: `/p/${page?.slug ?? ""}`,
    noIndex: !page,
  });

  if (state.loading) {
    return (
      <div className="mx-auto max-w-3xl px-4 pb-24 pt-32 sm:px-6">
        <div className="h-10 w-1/2 animate-pulse rounded-lg bg-ink2" />
        <div className="mt-6 h-64 animate-pulse rounded-2xl bg-ink2/70" />
      </div>
    );
  }

  if (state.error || !state.data) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 pt-16 text-center">
        <p className="font-display text-3xl text-slate-200">صفحه‌ای که دنبالش بودی پیدا نشد!</p>
        <p className="max-w-md text-sm leading-7 text-slate-500">
          ممکن است نشانی اشتباه باشد یا صفحه حذف شده باشد.
        </p>
        <Link to="/" className="btn-turq">بازگشت به خانه</Link>
      </div>
    );
  }

  const content = state.data;
  return (
    <section className="dotgrid min-h-screen pb-24 pt-28">
      <div className="mx-auto max-w-3xl px-4 sm:px-6">
        <Reveal>
          <p className="mb-2 flex items-center gap-2 text-sm font-bold text-turq">
            <span className="inline-block h-px w-8 bg-turq" /> رَدِ راه
          </p>
          <h1 className="font-display text-4xl leading-tight text-slate-50 sm:text-5xl">{content.title}</h1>
        </Reveal>
        <div className="mt-10 space-y-8">
          {content.blocks.map((block, index) => (
            <Reveal key={index} delay={Math.min(index * 70, 350)}>
              <Block block={block} />
            </Reveal>
          ))}
        </div>
        <p className="mt-14 border-t border-slate-800 pt-6 text-xs text-slate-600">
          آخرین به‌روزرسانی: {jDate(Date.parse(content.updatedAt))} — محتوای این صفحه توسط تیم رَدِ راه نگه داشته می‌شود.
        </p>
      </div>
    </section>
  );
}
