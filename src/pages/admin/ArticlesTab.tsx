import { useRef, useState } from "react";
import {
  adminApi, type AdminArticle, type AdminContentCategory,
} from "../../lib/admin";
import { fa } from "../../lib/data";
import { useAsync } from "../../lib/hooks";
import { useStore } from "../../lib/store";
import { IcCheck, IcEdit, IcPlus, IcTrash, IcX, Modal } from "../../lib/ui";
import {
  AdminCard, EmptyBlock, ErrorBlock, Field, LoadingBlock, Pager, Pill, SearchBox,
  fmtDate, useAction,
} from "./AdminUi";

const STATUS_LABELS: Record<string, string> = { DRAFT: "پیش‌نویس", PUBLISHED: "منتشرشده", ARCHIVED: "بایگانی" };
const STATUS_TONE: Record<string, "muted" | "ok" | "warn"> = { DRAFT: "warn", PUBLISHED: "ok", ARCHIVED: "muted" };

interface ArticleForm {
  id?: string;
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  coverImageUrl: string;
  categoryId: string;
  tags: string;
  seoTitle: string;
  seoDescription: string;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
}

const emptyForm = (): ArticleForm => ({
  title: "", slug: "", excerpt: "", content: "", coverImageUrl: "", categoryId: "",
  tags: "", seoTitle: "", seoDescription: "", status: "DRAFT",
});

function fromArticle(a: AdminArticle): ArticleForm {
  return {
    id: a.id,
    title: a.title,
    slug: a.slug,
    excerpt: a.excerpt ?? "",
    content: a.content ?? "",
    coverImageUrl: a.coverImageUrl ?? "",
    categoryId: a.category?.id ?? "",
    tags: a.tags.join("، "),
    seoTitle: a.seoTitle ?? "",
    seoDescription: a.seoDescription ?? "",
    status: a.status,
  };
}

function ArticleEditor({
  articleId, categories, onClose, onSaved,
}: {
  articleId: string | null;
  categories: AdminContentCategory[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { toast } = useStore();
  const loaded = useAsync<AdminArticle | null>(
    () => (articleId ? adminApi.article(articleId) : Promise.resolve(null)),
    [articleId],
  );
  const [form, setForm] = useState<ArticleForm | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const { busy, run } = useAction((m) => toast(m, "err"));

  const current = form ?? (loaded.data ? fromArticle(loaded.data) : articleId ? null : emptyForm());
  const set = (patch: Partial<ArticleForm>) => setForm({ ...(current as ArticleForm), ...patch });

  const uploadImage = async (file: File) => {
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("image", file);
      const res = await adminApi.uploadArticleImage(fd);
      set({ coverImageUrl: res.url });
      toast("تصویر بارگذاری شد.");
    } catch (err) {
      toast(err instanceof Error ? err.message : "بارگذاری تصویر ناموفق بود.", "err");
    } finally {
      setUploading(false);
    }
  };

  const save = () => {
    if (!current) return;
    if (current.title.trim().length < 3) { toast("عنوان مقاله را کامل بنویس.", "err"); return; }
    if (current.content.trim().length < 20) { toast("متن مقاله خیلی کوتاه است.", "err"); return; }
    void run(async () => {
      const body = {
        title: current.title.trim(),
        ...(current.slug.trim() ? { slug: current.slug.trim() } : {}),
        excerpt: current.excerpt.trim() || null,
        content: current.content,
        coverImageUrl: current.coverImageUrl.trim() || null,
        categoryId: current.categoryId || null,
        tags: current.tags.split(/[،,]/).map((t) => t.trim()).filter(Boolean),
        seoTitle: current.seoTitle.trim() || null,
        seoDescription: current.seoDescription.trim() || null,
        status: current.status,
      };
      if (current.id) await adminApi.updateArticle(current.id, body);
      else await adminApi.createArticle(body);
      toast(current.id ? "مقاله ذخیره شد." : "مقالهٔ جدید ساخته شد.");
      onSaved();
      onClose();
    });
  };

  return (
    <Modal open onClose={onClose} title={articleId ? "ویرایش مقاله" : "مقالهٔ جدید"} wide>
      {loaded.loading && <LoadingBlock />}
      {loaded.error && <ErrorBlock message={loaded.error} onRetry={loaded.reload} />}
      {current && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="عنوان مقاله">
              <input value={current.title} onChange={(e) => set({ title: e.target.value })} className="inp" />
            </Field>
            <Field label="نامک (slug)" hint="خالی بگذار تا خودکار ساخته شود.">
              <input value={current.slug} onChange={(e) => set({ slug: e.target.value })} className="inp" dir="ltr" />
            </Field>
          </div>
          <Field label="خلاصه">
            <textarea value={current.excerpt} onChange={(e) => set({ excerpt: e.target.value })} rows={2} className="inp resize-none" />
          </Field>
          <Field label="متن مقاله (HTML)">
            <textarea value={current.content} onChange={(e) => set({ content: e.target.value })} rows={10} className="inp resize-y font-mono text-xs" dir="ltr" />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="دسته‌بندی">
              <select value={current.categoryId} onChange={(e) => set({ categoryId: e.target.value })} className="inp cursor-pointer">
                <option value="">بدون دسته</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>
            <Field label="برچسب‌ها (با ویرگول جدا کن)">
              <input value={current.tags} onChange={(e) => set({ tags: e.target.value })} className="inp" />
            </Field>
          </div>
          <Field label="تصویر کاور">
            <div className="flex flex-wrap items-center gap-2">
              <input value={current.coverImageUrl} onChange={(e) => set({ coverImageUrl: e.target.value })} className="inp flex-1" dir="ltr" placeholder="/api/v1/content/image?key=…" />
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadImage(f); }} />
              <button type="button" disabled={uploading} onClick={() => fileRef.current?.click()} className="btn-ghost !py-2 text-xs disabled:opacity-40">
                {uploading ? "در حال بارگذاری…" : "بارگذاری تصویر"}
              </button>
            </div>
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="عنوان سئو">
              <input value={current.seoTitle} onChange={(e) => set({ seoTitle: e.target.value })} className="inp" />
            </Field>
            <Field label="توضیح سئو">
              <input value={current.seoDescription} onChange={(e) => set({ seoDescription: e.target.value })} className="inp" />
            </Field>
          </div>
          <Field label="وضعیت">
            <select value={current.status} onChange={(e) => set({ status: e.target.value as ArticleForm["status"] })} className="inp cursor-pointer">
              <option value="DRAFT">پیش‌نویس</option>
              <option value="PUBLISHED">منتشرشده</option>
              <option value="ARCHIVED">بایگانی</option>
            </select>
          </Field>
          <div className="flex gap-2 border-t border-slate-800 pt-4">
            <button disabled={busy} onClick={save} className="btn-saff flex-1 justify-center disabled:opacity-40">
              <IcCheck className="h-4 w-4" /> ذخیرهٔ مقاله
            </button>
            <button onClick={onClose} className="btn-ghost">انصراف</button>
          </div>
        </div>
      )}
    </Modal>
  );
}

export default function ArticlesTab() {
  const { toast } = useStore();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [tick, setTick] = useState(0);
  const [editorId, setEditorId] = useState<string | null | undefined>(undefined);
  const { busy, run } = useAction((m) => toast(m, "err"));

  const list = useAsync(
    () => adminApi.articles({ page, limit: 12, search: search || undefined, status: status || undefined }),
    [page, search, status, tick],
  );
  const categories = useAsync(() => adminApi.contentCategories(), [tick]);
  const articleCategories = (categories.data?.groups.find((g) => g.kind === "ARTICLE")?.categories ?? []);

  const setStatusAction = (a: AdminArticle, next: "publish" | "archive") => {
    void run(async () => {
      if (next === "publish") await adminApi.publishArticle(a.id);
      else await adminApi.archiveArticle(a.id);
      toast(next === "publish" ? "مقاله منتشر شد." : "مقاله بایگانی شد.", "info");
      setTick((t) => t + 1);
    });
  };

  const remove = (a: AdminArticle) => {
    if (!window.confirm(`مقالهٔ «${a.title}» حذف شود؟`)) return;
    void run(async () => {
      await adminApi.deleteArticle(a.id);
      toast("مقاله حذف شد.", "info");
      setTick((t) => t + 1);
    });
  };

  return (
    <div className="space-y-4">
      <AdminCard
        title={`مقالات${list.data ? ` (${fa(list.data.total)})` : ""}`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <SearchBox value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="عنوان یا خلاصه…" />
            <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="inp !w-auto !py-2 text-sm">
              <option value="">همهٔ وضعیت‌ها</option>
              <option value="DRAFT">پیش‌نویس</option>
              <option value="PUBLISHED">منتشرشده</option>
              <option value="ARCHIVED">بایگانی</option>
            </select>
            <button onClick={() => setEditorId(null)} className="btn-saff !py-2 text-sm">
              <IcPlus className="h-4 w-4" /> مقالهٔ جدید
            </button>
          </div>
        }
      >
        {list.loading && <LoadingBlock />}
        {list.error && <ErrorBlock message={list.error} onRetry={list.reload} />}
        {list.data && list.data.items.length === 0 && <EmptyBlock message="مقاله‌ای پیدا نشد." />}
        {list.data && list.data.items.length > 0 && (
          <>
            <div className="space-y-2.5">
              {list.data.items.map((a) => (
                <div key={a.id} className="flex flex-wrap items-center gap-3 rounded-lg bg-ink p-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-black text-slate-100">{a.title}</p>
                      <Pill tone={STATUS_TONE[a.status] ?? "muted"}>{STATUS_LABELS[a.status]}</Pill>
                      {a.category && <Pill tone="muted">{a.category.name}</Pill>}
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500">
                      {fa(a.viewCount)} بازدید · {fmtDate(a.updatedAt)} · /{a.slug}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {a.status !== "PUBLISHED" && (
                      <button disabled={busy} onClick={() => setStatusAction(a, "publish")} className="rounded-lg border border-turq/50 p-2 text-turq transition hover:bg-turq/10 disabled:opacity-40" title="انتشار">
                        <IcCheck className="h-4 w-4" />
                      </button>
                    )}
                    {a.status !== "ARCHIVED" && (
                      <button disabled={busy} onClick={() => setStatusAction(a, "archive")} className="rounded-lg border border-slate-700 p-2 text-slate-400 transition hover:border-saff hover:text-saff disabled:opacity-40" title="بایگانی">
                        <IcX className="h-4 w-4" />
                      </button>
                    )}
                    <button onClick={() => setEditorId(a.id)} className="rounded-lg border border-slate-700 p-2 text-slate-400 transition hover:border-turq hover:text-turq" title="ویرایش">
                      <IcEdit className="h-4 w-4" />
                    </button>
                    <button disabled={busy} onClick={() => remove(a)} className="rounded-lg border border-slate-700 p-2 text-slate-400 transition hover:border-coral hover:text-coral disabled:opacity-40" title="حذف">
                      <IcTrash className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <Pager page={list.data.page} totalPages={list.data.totalPages} total={list.data.total} onChange={setPage} />
          </>
        )}
      </AdminCard>

      {editorId !== undefined && (
        <ArticleEditor
          articleId={editorId}
          categories={articleCategories}
          onClose={() => setEditorId(undefined)}
          onSaved={() => setTick((t) => t + 1)}
        />
      )}
    </div>
  );
}
