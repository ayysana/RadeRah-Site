import { useEffect, useRef, useState } from "react";
import { useStore } from "../../lib/store";
import { admin, type ApiAdminArticle, type ApiAdminCourseRow, type ApiAdminFile, type ApiContentCategory, type ArticleInput } from "../../lib/admin";
import { IcPlus, IcTrash, Modal } from "../../lib/ui";
import {
  Card, EmptyState, ErrorState, Field, Loading, PageHead, Pagination, Pill, SearchInput, Select, Table, Td, Toggle,
  fmtBytes, fmtDate, fmtNum, useAdminAction, useAdminQuery,
} from "./shared";

type Sub = "articles" | "files" | "categories";
const SUBS: { id: Sub; label: string }[] = [
  { id: "articles", label: "مقالات" },
  { id: "files", label: "فایل‌های آموزشی" },
  { id: "categories", label: "دسته‌های محتوا" },
];

const toInt = (v: string): number => {
  const latin = v.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[^\d-]/g, "");
  const n = parseInt(latin, 10);
  return Number.isFinite(n) ? n : 0;
};

export default function Content() {
  const [sub, setSub] = useState<Sub>("articles");
  return (
    <div>
      <PageHead title="مقالات و فایل‌های آموزشی" desc="محتوای بخش‌های «مقالات و محتوای آموزشی» و «فایل‌های آموزشی» سایت از همین‌جا مدیریت می‌شود" />
      <div className="mb-5 flex flex-wrap gap-1.5 rounded-2xl border border-slate-800 bg-ink2/60 p-1.5">
        {SUBS.map((s) => (
          <button key={s.id} onClick={() => setSub(s.id)} className={`rounded-xl px-4 py-2 text-sm font-bold transition ${sub === s.id ? "bg-turq text-ink" : "text-slate-400 hover:text-slate-100"}`}>{s.label}</button>
        ))}
      </div>
      {sub === "articles" && <Articles />}
      {sub === "files" && <Files />}
      {sub === "categories" && <ContentCategories />}
    </div>
  );
}

/* -------------------------------- articles -------------------------------- */

function Articles() {
  const { user } = useStore();
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<ApiAdminArticle | "new" | null>(null);
  const [importWarnings, setImportWarnings] = useState<string[]>([]);
  const zipRef = useRef<HTMLInputElement>(null);
  const replaceZipRef = useRef<HTMLInputElement>(null);
  const [replaceId, setReplaceId] = useState<string | null>(null);
  const { busy, run } = useAdminAction();
  useEffect(() => { const t = setTimeout(() => { setDebounced(search); setPage(1); }, 350); return () => clearTimeout(t); }, [search]);
  const q = useAdminQuery(() => admin.articles({ search: debounced, status, page, limit: 20 }), [debounced, status, page]);

  const act = async (row: ApiAdminArticle, action: "publish" | "archive") => {
    const updated = await run(() => (action === "publish" ? admin.publishArticle(row.id) : admin.archiveArticle(row.id)), action === "publish" ? "مقاله منتشر شد." : "مقاله بایگانی شد.");
    if (updated) q.setData((prev) => prev && { ...prev, items: prev.items.map((i) => (i.id === row.id ? { ...i, status: updated.status } : i)) });
  };
  const remove = async (row: ApiAdminArticle) => {
    if (!window.confirm(`مقالهٔ «${row.title}» برای همیشه حذف می‌شود. مطمئنی؟`)) return;
    const result = await run(() => admin.deleteArticle(row.id), "مقاله حذف شد.");
    if (result) q.reload();
  };

  return (
    <Card title="مقالات" action={<div className="flex gap-2">{(user?.apiRole === "ADMIN" || user?.apiRole === "SUPERADMIN") && <><input ref={zipRef} type="file" accept=".zip,application/zip" className="hidden" onChange={async (event) => { const file = event.target.files?.[0]; event.target.value = ""; if (!file) return; setImportWarnings([]); const result = await run(() => admin.importArticleZip(file), "مقاله به صورت پیش‌نویس ساخته شد."); if (result) { setImportWarnings(result.warnings); setStatus(""); setSearch(""); setDebounced(""); setPage(1); q.reload(); } }} /><button disabled={busy} onClick={() => zipRef.current?.click()} className="btn-ghost !py-2 text-sm">بارگذاری ZIP</button></>}<button onClick={() => setEditing("new")} className="btn-turq !py-2 text-sm"><IcPlus className="h-4 w-4" /> مقالهٔ جدید</button></div>}>
      {importWarnings.length > 0 && <p role="status" className="mb-4 text-sm text-saff">{importWarnings.join(' ')}</p>}
      <input ref={replaceZipRef} type="file" accept=".zip,application/zip" className="hidden" onChange={async (event) => { const file = event.target.files?.[0]; event.target.value = ""; if (!file || !replaceId) return; setImportWarnings([]); const result = await run(() => admin.replaceArticleZip(replaceId, file), "محتوای مقاله جایگزین شد."); if (result) { setImportWarnings(result.warnings); q.reload(); } setReplaceId(null); }} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchInput value={search} onChange={setSearch} placeholder="جستجوی عنوان…" />
        <Select label="وضعیت" value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={[{ value: "", label: "همهٔ وضعیت‌ها" }, { value: "DRAFT", label: "پیش‌نویس" }, { value: "PUBLISHED", label: "منتشرشده" }, { value: "ARCHIVED", label: "بایگانی" }]} />
      </div>
      {q.loading ? <Loading /> : q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : q.data && q.data.items.length === 0 ? (
        <EmptyState title="مقاله‌ای وجود ندارد" hint="مقالهٔ اول را بنویس یا با ابزار وارد کردن مقالات، محتوای موجود را بارگذاری کن." action={<button onClick={() => setEditing("new")} className="btn-turq !py-2 text-sm">نوشتن مقاله</button>} />
      ) : q.data ? (
        <>
          <Table head={["عنوان", "دسته", "برچسب‌ها", "بازدید", "وضعیت", "انتشار", "عملیات"]}>
            {q.data.items.map((row) => (
              <tr key={row.id} className="transition hover:bg-slate-800/30">
                <Td>
                  <span className="font-bold text-slate-100">{row.title}</span>
                  <span className="block text-[11px] text-slate-500" dir="ltr">{row.slug}</span>
                </Td>
                <Td className="text-xs text-slate-400">{row.categoryId ? "دسته‌بندی‌شده" : "—"}</Td>
                <Td className="text-xs text-slate-400">{row.tags.join("، ") || "—"}</Td>
                <Td>{fmtNum(row.viewCount)}</Td>
                <Td><Pill status={row.status} /></Td>
                <Td className="text-xs text-slate-400">{fmtDate(row.publishedAt)}</Td>
                <Td>
                  <div className="flex flex-wrap gap-1.5">
                    <button onClick={() => run(async () => { const d = await admin.article(row.id); if (d) setEditing(d); })} className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs hover:border-turq hover:text-turq">ویرایش</button>
                    {(user?.apiRole === "ADMIN" || user?.apiRole === "SUPERADMIN") && <button disabled={busy} onClick={() => { if (!window.confirm("عنوان، متن، خلاصه و تصویر این مقاله با محتوای ZIP جایگزین می‌شود. ادامه می‌دهی؟")) return; setReplaceId(row.id); replaceZipRef.current?.click(); }} className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs hover:border-turq hover:text-turq">جایگزینی با ZIP</button>}
                    {row.status !== "PUBLISHED" && <button disabled={busy} onClick={() => act(row, "publish")} className="rounded-lg border border-turq/40 px-2.5 py-1 text-xs text-turq hover:bg-turq/10">انتشار</button>}
                    {row.status === "PUBLISHED" && <button disabled={busy} onClick={() => act(row, "archive")} className="rounded-lg border border-saff/40 px-2.5 py-1 text-xs text-saff hover:bg-saff/10">بایگانی</button>}
                    <a href={`#/articles/${row.slug}`} target="_blank" rel="noreferrer" className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs hover:border-turq hover:text-turq">مشاهده</a>
                    <button disabled={busy} onClick={() => remove(row)} className="rounded-lg border border-coral/40 px-2.5 py-1 text-xs text-coral hover:bg-coral/10"><IcTrash className="me-1 inline h-3.5 w-3.5" />حذف</button>
                  </div>
                </Td>
              </tr>
            ))}
          </Table>
          <div className="mt-4"><Pagination page={q.data} onChange={setPage} /></div>
        </>
      ) : null}
      {editing && (
        <ArticleEditor
          initial={editing === "new" ? null : editing}
          busy={busy}
          onClose={() => setEditing(null)}
          onSave={async (input, id) => {
            const result = id ? await run(() => admin.updateArticle(id, input), "مقاله ذخیره شد.") : await run(() => admin.createArticle(input as ArticleInput), "مقاله ساخته شد.");
            if (result) { setEditing(null); q.reload(); return true; }
            return false;
          }}
        />
      )}
    </Card>
  );
}

function ArticleEditor({ initial, busy, onClose, onSave }: { initial: ApiAdminArticle | null; busy: boolean; onClose: () => void; onSave: (input: Partial<ArticleInput>, id: string | null) => Promise<boolean> }) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [slug, setSlug] = useState(initial?.slug ?? "");
  const [excerpt, setExcerpt] = useState(initial?.excerpt ?? "");
  const [content, setContent] = useState(initial?.content ?? "");
  const [coverImageUrl, setCoverImageUrl] = useState(initial?.coverImageUrl ?? "");
  const [categoryId, setCategoryId] = useState(initial?.categoryId ?? "");
  const [tags, setTags] = useState((initial?.tags ?? []).join("، "));
  const [seoTitle, setSeoTitle] = useState(initial?.seoTitle ?? "");
  const [seoDescription, setSeoDescription] = useState(initial?.seoDescription ?? "");
  const [preview, setPreview] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const cats = useAdminQuery(() => admin.contentCategories("ARTICLE"), []);

  const { toast } = useStore();
  const upload = async (file: File) => {
    setUploading(true);
    try {
      const result = await admin.uploadArticleImage(file);
      setCoverImageUrl(result.url);
      toast("تصویر بارگذاری شد.", "ok");
    } catch (err) {
      toast(err instanceof Error ? err.message : "بارگذاری تصویر ناموفق بود.", "err");
    } finally {
      setUploading(false);
    }
  };

  const submit = async () => {
    const ok = await onSave({
      title: title.trim(), slug: slug.trim() || undefined, excerpt: excerpt || undefined, content,
      coverImageUrl: coverImageUrl || undefined, categoryId: categoryId || undefined,
      tags: tags.split(/[،,]/).map((t) => t.trim()).filter(Boolean),
      seoTitle: seoTitle || undefined, seoDescription: seoDescription || undefined,
    }, initial?.id ?? null);
    if (ok) onClose();
  };

  return (
    <Modal open onClose={onClose} title={initial ? `ویرایش: ${initial.title}` : "مقالهٔ جدید"} wide>
      <div className="space-y-4 text-sm">
        <Field label="عنوان *"><input className="inp" value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="نشانی (slug)" hint="خالی = خودکار از عنوان"><input className="inp" dir="ltr" value={slug} onChange={(e) => setSlug(e.target.value)} /></Field>
          <Field label="دسته">
            <select className="inp" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">بدون دسته</option>
              {(cats.data?.categories ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="برچسب‌ها" hint="با ویرگول جدا کن"><input className="inp" value={tags} onChange={(e) => setTags(e.target.value)} /></Field>
          <Field label="تصویر کاور">
            <div className="flex items-center gap-2">
              <input className="inp" dir="ltr" value={coverImageUrl} onChange={(e) => setCoverImageUrl(e.target.value)} placeholder="https://…" />
              <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} />
              <button disabled={uploading} onClick={() => fileRef.current?.click()} className="btn-ghost shrink-0 !py-2 text-xs">{uploading ? "…" : "بارگذاری"}</button>
            </div>
          </Field>
        </div>
        <Field label="خلاصه (برای فهرست مقالات)"><textarea className="inp" value={excerpt} onChange={(e) => setExcerpt(e.target.value)} /></Field>
        <Field label="متن مقاله (HTML)" hint="محتوا پیش از ذخیره در سمت سرور پاک‌سازی می‌شود؛ تگ‌های اسکریپت حذف می‌شوند.">
          <textarea className="inp min-h-[260px] font-mono text-xs leading-6" dir="ltr" value={content} onChange={(e) => setContent(e.target.value)} />
        </Field>
        <div className="mb-2 flex items-center gap-2">
          <button onClick={() => setPreview((p) => !p)} className="btn-ghost !py-1.5 text-xs">{preview ? "ویرایش" : "پیش‌نمایش"}</button>
          <span className="text-[11px] text-slate-500">{fmtNum(content.length)} نویسه</span>
        </div>
        {preview && (
          <div className="prose prose-invert max-w-none rounded-xl border border-slate-800 bg-ink p-4 leading-8 text-slate-200 [&_h1]:font-display [&_h2]:font-display [&_h3]:font-display [&_a]:text-turq [&_img]:rounded-xl" dangerouslySetInnerHTML={{ __html: content }} />
        )}
        <details className="rounded-xl border border-slate-800 p-3">
          <summary className="cursor-pointer text-xs font-bold text-slate-400">تنظیمات سئو</summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Field label="عنوان سئو"><input className="inp" value={seoTitle} onChange={(e) => setSeoTitle(e.target.value)} /></Field>
            <Field label="توضیح متا (تا ۱۶۰ نویسه)"><input className="inp" maxLength={160} value={seoDescription} onChange={(e) => setSeoDescription(e.target.value)} /></Field>
          </div>
        </details>
        <div className="flex justify-end gap-2 border-t border-slate-800 pt-4">
          <button onClick={onClose} className="btn-ghost !py-2 text-sm">انصراف</button>
          <button disabled={busy || !title.trim() || !content.trim()} onClick={submit} className="btn-turq !py-2 text-sm">{initial ? "ذخیرهٔ تغییرات" : "ساخت مقاله"}</button>
        </div>
      </div>
    </Modal>
  );
}

/* ---------------------------------- files ---------------------------------- */

function Files() {
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [uploading, setUploading] = useState(false);
  const [uploadForm, setUploadForm] = useState(false);
  const { busy, run } = useAdminAction();
  const { toast } = useStore();
  useEffect(() => { const t = setTimeout(() => { setDebounced(search); setPage(1); }, 350); return () => clearTimeout(t); }, [search]);
  const q = useAdminQuery(() => admin.files({ search: debounced, status, page, limit: 20 }), [debounced, status, page]);
  const cats = useAdminQuery(() => admin.contentCategories("FILE"), []);
  const courses = useAdminQuery(() => admin.courses({ limit: 100 }), []);

  const act = async (row: ApiAdminFile, action: "publish" | "archive") => {
    const updated = await run(() => (action === "publish" ? admin.publishFile(row.id) : admin.archiveFile(row.id)), action === "publish" ? "فایل منتشر شد." : "فایل بایگانی شد.");
    if (updated) q.setData((prev) => prev && { ...prev, items: prev.items.map((i) => (i.id === row.id ? { ...i, status: updated.status } : i)) });
  };
  const remove = async (row: ApiAdminFile) => {
    if (!window.confirm(`فایل «${row.title}» حذف می‌شود. مطمئنی؟`)) return;
    const result = await run(() => admin.deleteFile(row.id), "فایل حذف شد.");
    if (result) q.reload();
  };

  return (
    <Card title="فایل‌های آموزشی" desc="pdf، docx، xlsx، pptx، zip، تصاویر و ویدیو — نوع فایل از روی بایت‌های واقعی بررسی می‌شود." action={<button onClick={() => setUploadForm(true)} className="btn-turq !py-2 text-sm"><IcPlus className="h-4 w-4" /> بارگذاری فایل</button>}>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchInput value={search} onChange={setSearch} placeholder="جستجوی عنوان…" />
        <Select label="وضعیت" value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={[{ value: "", label: "همهٔ وضعیت‌ها" }, { value: "DRAFT", label: "پیش‌نویس" }, { value: "PUBLISHED", label: "منتشرشده" }, { value: "ARCHIVED", label: "بایگانی" }]} />
      </div>
      {q.loading ? <Loading /> : q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : q.data && q.data.items.length === 0 ? <EmptyState title="فایلی بارگذاری نشده است" /> : q.data ? (
        <>
          <Table head={["عنوان", "نوع", "حجم", "دسترسی", "دانلود", "وضعیت", "عملیات"]}>
            {q.data.items.map((row) => (
              <tr key={row.id} className="transition hover:bg-slate-800/30">
                <Td><span className="font-bold text-slate-100">{row.title}</span><span className="block text-[11px] text-slate-500" dir="ltr">{row.originalName}</span></Td>
                <Td className="text-xs text-slate-400" dir="ltr">{row.mimeType}</Td>
                <Td className="text-xs text-slate-400">{fmtBytes(row.sizeBytes)}</Td>
                <Td><Pill status={row.access === "PUBLIC" ? "PUBLISHED" : "PENDING"} label={row.access === "PUBLIC" ? "عمومی" : "فقط ثبت‌نام‌شدگان"} /></Td>
                <Td>{fmtNum(row.downloadCount)}</Td>
                <Td><Pill status={row.status} /></Td>
                <Td>
                  <div className="flex flex-wrap gap-1.5">
                    {row.status !== "PUBLISHED" && <button disabled={busy} onClick={() => act(row, "publish")} className="rounded-lg border border-turq/40 px-2.5 py-1 text-xs text-turq hover:bg-turq/10">انتشار</button>}
                    {row.status === "PUBLISHED" && <button disabled={busy} onClick={() => act(row, "archive")} className="rounded-lg border border-saff/40 px-2.5 py-1 text-xs text-saff hover:bg-saff/10">بایگانی</button>}
                    <button disabled={busy} onClick={() => remove(row)} className="rounded-lg border border-coral/40 px-2.5 py-1 text-xs text-coral hover:bg-coral/10"><IcTrash className="me-1 inline h-3.5 w-3.5" />حذف</button>
                  </div>
                </Td>
              </tr>
            ))}
          </Table>
          <div className="mt-4"><Pagination page={q.data} onChange={setPage} /></div>
        </>
      ) : null}

      <Modal open={uploadForm} onClose={() => setUploadForm(false)} title="بارگذاری فایل آموزشی" wide>
        <FileUploadForm
          categories={cats.data?.categories ?? []}
          courses={courses.data?.items ?? []}
          uploading={uploading}
          onCancel={() => setUploadForm(false)}
          onSubmit={async (file, meta) => {
            setUploading(true);
            try {
              await admin.uploadFile(file, meta);
              toast("فایل بارگذاری شد.", "ok");
              setUploadForm(false);
              q.reload();
            } catch (err) {
              toast(err instanceof Error ? err.message : "بارگذاری ناموفق بود.", "err");
            } finally {
              setUploading(false);
            }
          }}
        />
      </Modal>
    </Card>
  );
}

function FileUploadForm({ categories, courses, uploading, onSubmit, onCancel }: { categories: ApiContentCategory[]; courses: ApiAdminCourseRow[]; uploading: boolean; onCancel: () => void; onSubmit: (file: File, meta: { title: string; description?: string; categoryId?: string; courseId?: string; subject?: string; access: "PUBLIC" | "ENROLLED" }) => Promise<void> }) {
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [courseId, setCourseId] = useState("");
  const [subject, setSubject] = useState("");
  const [access, setAccess] = useState<"PUBLIC" | "ENROLLED">("PUBLIC");
  const submit = async () => {
    if (!file) return;
    await onSubmit(file, { title: title.trim() || file.name, description: description || undefined, categoryId: categoryId || undefined, courseId: courseId || undefined, subject: subject || undefined, access });
  };
  return (
    <div className="space-y-4 text-sm">
      <Field label="فایل *">
        <input type="file" className="inp !py-2 file:me-3 file:rounded-lg file:border-0 file:bg-turq file:px-3 file:py-1 file:text-xs file:font-bold file:text-ink" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      </Field>
      <Field label="عنوان" hint="خالی = نام فایل"><input className="inp" value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
      <Field label="توضیح"><textarea className="inp" value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="دستهٔ فایل">
          <select className="inp" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">بدون دسته</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <Field label="درس / موضوع"><input className="inp" value={subject} onChange={(e) => setSubject(e.target.value)} /></Field>
        <Field label="دورهٔ مرتبط" hint="برای فایل «فقط ثبت‌نام‌شدگان» لازم است">
          <select className="inp" value={courseId} onChange={(e) => setCourseId(e.target.value)}>
            <option value="">بدون دوره</option>
            {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
          </select>
        </Field>
        <Field label="سطح دسترسی">
          <select className="inp" value={access} onChange={(e) => setAccess(e.target.value as typeof access)}>
            <option value="PUBLIC">عمومی — همه</option>
            <option value="ENROLLED">فقط ثبت‌نام‌شدگان دوره</option>
          </select>
        </Field>
      </div>
      <div className="flex justify-end gap-2">
        <button onClick={onCancel} className="btn-ghost !py-2 text-sm">انصراف</button>
        <button disabled={uploading || !file || (access === "ENROLLED" && !courseId)} onClick={submit} className="btn-turq !py-2 text-sm">{uploading ? "در حال بارگذاری…" : "بارگذاری"}</button>
      </div>
    </div>
  );
}

/* ----------------------------- content categories ----------------------------- */

function ContentCategories() {
  const [kind, setKind] = useState<"ARTICLE" | "FILE">("ARTICLE");
  const q = useAdminQuery(() => admin.contentCategories(kind), [kind]);
  const { busy, run } = useAdminAction();
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [description, setDescription] = useState("");
  const create = async () => {
    const result = await run(() => admin.createContentCategory({ kind, name: name.trim(), slug: slug || undefined, description: description || undefined, order: 0, isActive: true }), "دسته ساخته شد.");
    if (result) { setName(""); setSlug(""); setDescription(""); q.reload(); }
  };
  const toggle = async (row: ApiContentCategory) => {
    const result = await run(() => admin.updateContentCategory(row.id, { isActive: !row.isActive }), row.isActive ? "دسته غیرفعال شد." : "دسته فعال شد.");
    if (result) q.setData((prev) => prev && { ...prev, categories: prev.categories.map((c) => (c.id === row.id ? { ...c, isActive: !row.isActive } : c)) });
  };
  const remove = async (row: ApiContentCategory) => {
    if (!window.confirm(`دستهٔ «${row.name}» حذف می‌شود. مطمئنی؟`)) return;
    const result = await run(() => admin.deleteContentCategory(row.id), "دسته حذف شد.");
    if (result) q.reload();
  };
  return (
    <Card title="دسته‌های محتوا" desc="دسته‌های مقاله و فایل جدا از هم و جدا از دسته‌های دوره‌اند.">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Select label="نوع" value={kind} onChange={(v) => setKind(v as "ARTICLE" | "FILE")} options={[{ value: "ARTICLE", label: "مقالات" }, { value: "FILE", label: "فایل‌ها" }]} />
      </div>
      <div className="mb-4 grid gap-2 rounded-xl border border-slate-800 p-3 sm:grid-cols-[1fr_1fr_1fr_auto]">
        <input className="inp !py-2" placeholder="نام دسته" value={name} onChange={(e) => setName(e.target.value)} />
        <input className="inp !py-2" placeholder="نشانی (اختیاری)" dir="ltr" value={slug} onChange={(e) => setSlug(e.target.value)} />
        <input className="inp !py-2" placeholder="توضیح" value={description} onChange={(e) => setDescription(e.target.value)} />
        <button disabled={busy || !name.trim()} onClick={create} className="btn-turq !py-2 text-sm"><IcPlus className="h-4 w-4" /> افزودن</button>
      </div>
      {q.loading ? <Loading /> : q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : q.data && q.data.categories.length === 0 ? <EmptyState title="دسته‌ای وجود ندارد" /> : q.data ? (
        <Table head={["نام", "نشانی", "ترتیب", "فعال", "عملیات"]}>
          {q.data.categories.map((row) => (
            <tr key={row.id} className="transition hover:bg-slate-800/30">
              <Td className="font-bold text-slate-100">{row.name}{row.description && <span className="block text-[11px] font-normal text-slate-500">{row.description}</span>}</Td>
              <Td className="text-xs text-slate-500" dir="ltr">{row.slug}</Td>
              <Td>{fmtNum(row.order)}</Td>
              <Td><Toggle checked={row.isActive} onChange={() => toggle(row)} /></Td>
              <Td><button disabled={busy} onClick={() => remove(row)} className="rounded-lg border border-coral/40 px-2.5 py-1 text-xs text-coral hover:bg-coral/10">حذف</button></Td>
            </tr>
          ))}
        </Table>
      ) : null}
    </Card>
  );
}
