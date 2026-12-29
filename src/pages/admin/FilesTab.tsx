import { useRef, useState } from "react";
import {
  adminApi, type AdminContentCategory, type AdminFile,
} from "../../lib/admin";
import { fa } from "../../lib/data";
import { useAsync } from "../../lib/hooks";
import { useStore } from "../../lib/store";
import { IcCheck, IcEdit, IcPlus, IcTrash, IcX, Modal } from "../../lib/ui";
import {
  AdminCard, EmptyBlock, ErrorBlock, Field, LoadingBlock, Pager, Pill, SearchBox,
  bytes, fmtDate, useAction,
} from "./AdminUi";

const STATUS_LABELS: Record<string, string> = { DRAFT: "پیش‌نویس", PUBLISHED: "منتشرشده", ARCHIVED: "بایگانی" };
const STATUS_TONE: Record<string, "muted" | "ok" | "warn"> = { DRAFT: "warn", PUBLISHED: "ok", ARCHIVED: "muted" };

interface UploadForm {
  title: string;
  description: string;
  categoryId: string;
  courseId: string;
  subject: string;
  access: "PUBLIC" | "ENROLLED";
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
}

const emptyUpload = (): UploadForm => ({
  title: "", description: "", categoryId: "", courseId: "", subject: "", access: "PUBLIC", status: "DRAFT",
});

export default function FilesTab() {
  const { toast } = useStore();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [tick, setTick] = useState(0);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [form, setForm] = useState<UploadForm>(emptyUpload());
  const [file, setFile] = useState<File | null>(null);
  const [editTarget, setEditTarget] = useState<AdminFile | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const { busy, run } = useAction((m) => toast(m, "err"));

  const list = useAsync(
    () => adminApi.files({ page, limit: 12, search: search || undefined, status: status || undefined }),
    [page, search, status, tick],
  );
  const categories = useAsync(() => adminApi.contentCategories(), [tick]);
  const courses = useAsync(() => adminApi.courses({ limit: 100 }), [tick]);
  const fileCategories = (categories.data?.groups.find((g) => g.kind === "FILE")?.categories ?? []);

  const upload = () => {
    if (!file) { toast("یک فایل انتخاب کن.", "err"); return; }
    if (form.title.trim().length < 2) { toast("عنوان فایل را بنویس.", "err"); return; }
    void run(async () => {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("title", form.title.trim());
      if (form.description.trim()) fd.append("description", form.description.trim());
      if (form.categoryId) fd.append("categoryId", form.categoryId);
      if (form.courseId) fd.append("courseId", form.courseId);
      if (form.subject.trim()) fd.append("subject", form.subject.trim());
      fd.append("access", form.access);
      fd.append("status", form.status);
      await adminApi.uploadFile(fd);
      toast("فایل بارگذاری شد.");
      setUploadOpen(false);
      setForm(emptyUpload());
      setFile(null);
      setTick((t) => t + 1);
    });
  };

  const saveEdit = () => {
    if (!editTarget) return;
    void run(async () => {
      await adminApi.updateFile(editTarget.id, {
        title: editTarget.title,
        description: editTarget.description,
        categoryId: editTarget.category?.id ?? null,
        courseId: editTarget.course?.id ?? null,
        subject: editTarget.subject,
        access: editTarget.access,
        status: editTarget.status,
      });
      toast("فایل به‌روزرسانی شد.");
      setEditTarget(null);
      setTick((t) => t + 1);
    });
  };

  const setStatusAction = (f: AdminFile, next: "publish" | "archive") => {
    void run(async () => {
      if (next === "publish") await adminApi.publishFile(f.id);
      else await adminApi.archiveFile(f.id);
      toast(next === "publish" ? "فایل منتشر شد." : "فایل بایگانی شد.", "info");
      setTick((t) => t + 1);
    });
  };

  const remove = (f: AdminFile) => {
    if (!window.confirm(`فایل «${f.title}» حذف شود؟`)) return;
    void run(async () => {
      await adminApi.deleteFile(f.id);
      toast("فایل حذف شد.", "info");
      setTick((t) => t + 1);
    });
  };

  return (
    <div className="space-y-4">
      <AdminCard
        title={`فایل‌های آموزشی${list.data ? ` (${fa(list.data.total)})` : ""}`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <SearchBox value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="عنوان یا نام فایل…" />
            <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="inp !w-auto !py-2 text-sm">
              <option value="">همهٔ وضعیت‌ها</option>
              <option value="DRAFT">پیش‌نویس</option>
              <option value="PUBLISHED">منتشرشده</option>
              <option value="ARCHIVED">بایگانی</option>
            </select>
            <button onClick={() => setUploadOpen(true)} className="btn-saff !py-2 text-sm">
              <IcPlus className="h-4 w-4" /> بارگذاری فایل
            </button>
          </div>
        }
      >
        {list.loading && <LoadingBlock />}
        {list.error && <ErrorBlock message={list.error} onRetry={list.reload} />}
        {list.data && list.data.items.length === 0 && <EmptyBlock message="فایلی پیدا نشد." />}
        {list.data && list.data.items.length > 0 && (
          <>
            <div className="space-y-2.5">
              {list.data.items.map((f) => (
                <div key={f.id} className="flex flex-wrap items-center gap-3 rounded-lg bg-ink p-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-black text-slate-100">{f.title}</p>
                      <Pill tone={STATUS_TONE[f.status] ?? "muted"}>{STATUS_LABELS[f.status]}</Pill>
                      <Pill tone={f.access === "PUBLIC" ? "ok" : "info"}>{f.access === "PUBLIC" ? "عمومی" : "ثبت‌نام‌شدگان"}</Pill>
                      {f.category && <Pill tone="muted">{f.category.name}</Pill>}
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500">
                      {f.originalName} · {bytes(f.sizeBytes)} · {fa(f.downloadCount)} دانلود · {fmtDate(f.createdAt)}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {f.status !== "PUBLISHED" && (
                      <button disabled={busy} onClick={() => setStatusAction(f, "publish")} className="rounded-lg border border-turq/50 p-2 text-turq transition hover:bg-turq/10 disabled:opacity-40" title="انتشار">
                        <IcCheck className="h-4 w-4" />
                      </button>
                    )}
                    {f.status !== "ARCHIVED" && (
                      <button disabled={busy} onClick={() => setStatusAction(f, "archive")} className="rounded-lg border border-slate-700 p-2 text-slate-400 transition hover:border-saff hover:text-saff disabled:opacity-40" title="بایگانی">
                        <IcX className="h-4 w-4" />
                      </button>
                    )}
                    <button onClick={() => setEditTarget({ ...f })} className="rounded-lg border border-slate-700 p-2 text-slate-400 transition hover:border-turq hover:text-turq" title="ویرایش">
                      <IcEdit className="h-4 w-4" />
                    </button>
                    <button disabled={busy} onClick={() => remove(f)} className="rounded-lg border border-slate-700 p-2 text-slate-400 transition hover:border-coral hover:text-coral disabled:opacity-40" title="حذف">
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

      <Modal open={uploadOpen} onClose={() => setUploadOpen(false)} title="بارگذاری فایل آموزشی" wide>
        <div className="space-y-4">
          <Field label="فایل" hint="فرمت‌های مجاز: PDF، Word، PowerPoint، Excel، ZIP، تصویر و…">
            <div className="flex items-center gap-2">
              <input ref={fileRef} type="file" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
              <button type="button" onClick={() => fileRef.current?.click()} className="btn-ghost !py-2 text-xs">انتخاب فایل</button>
              <span className="truncate text-xs text-slate-400">{file ? `${file.name} (${bytes(file.size)})` : "فایلی انتخاب نشده"}</span>
            </div>
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="عنوان">
              <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="inp" />
            </Field>
            <Field label="موضوع">
              <input value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} className="inp" />
            </Field>
            <Field label="دسته‌بندی">
              <select value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })} className="inp cursor-pointer">
                <option value="">بدون دسته</option>
                {fileCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>
            <Field label="دورهٔ مرتبط">
              <select value={form.courseId} onChange={(e) => setForm({ ...form, courseId: e.target.value })} className="inp cursor-pointer">
                <option value="">بدون دوره</option>
                {(courses.data?.items ?? []).map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
              </select>
            </Field>
            <Field label="دسترسی">
              <select value={form.access} onChange={(e) => setForm({ ...form, access: e.target.value as UploadForm["access"] })} className="inp cursor-pointer">
                <option value="PUBLIC">عمومی</option>
                <option value="ENROLLED">فقط ثبت‌نام‌شدگان</option>
              </select>
            </Field>
            <Field label="وضعیت">
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as UploadForm["status"] })} className="inp cursor-pointer">
                <option value="DRAFT">پیش‌نویس</option>
                <option value="PUBLISHED">منتشرشده</option>
                <option value="ARCHIVED">بایگانی</option>
              </select>
            </Field>
          </div>
          <Field label="توضیح">
            <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={2} className="inp resize-none" />
          </Field>
          <button disabled={busy} onClick={upload} className="btn-saff w-full justify-center disabled:opacity-40">
            {busy ? "در حال بارگذاری…" : "بارگذاری"}
          </button>
        </div>
      </Modal>

      <Modal open={!!editTarget} onClose={() => setEditTarget(null)} title="ویرایش فایل" wide>
        {editTarget && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="عنوان">
                <input value={editTarget.title} onChange={(e) => setEditTarget({ ...editTarget, title: e.target.value })} className="inp" />
              </Field>
              <Field label="موضوع">
                <input value={editTarget.subject ?? ""} onChange={(e) => setEditTarget({ ...editTarget, subject: e.target.value })} className="inp" />
              </Field>
              <Field label="دسته‌بندی">
                <select
                  value={editTarget.category?.id ?? ""}
                  onChange={(e) => {
                    const cat = fileCategories.find((c) => c.id === e.target.value);
                    setEditTarget({ ...editTarget, category: cat ? { id: cat.id, slug: cat.slug, name: cat.name } : null });
                  }}
                  className="inp cursor-pointer"
                >
                  <option value="">بدون دسته</option>
                  {fileCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </Field>
              <Field label="دورهٔ مرتبط">
                <select
                  value={editTarget.course?.id ?? ""}
                  onChange={(e) => {
                    const c = (courses.data?.items ?? []).find((x) => x.id === e.target.value);
                    setEditTarget({ ...editTarget, course: c ? { id: c.id, slug: c.slug, title: c.title } : null });
                  }}
                  className="inp cursor-pointer"
                >
                  <option value="">بدون دوره</option>
                  {(courses.data?.items ?? []).map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
                </select>
              </Field>
              <Field label="دسترسی">
                <select value={editTarget.access} onChange={(e) => setEditTarget({ ...editTarget, access: e.target.value as AdminFile["access"] })} className="inp cursor-pointer">
                  <option value="PUBLIC">عمومی</option>
                  <option value="ENROLLED">فقط ثبت‌نام‌شدگان</option>
                </select>
              </Field>
              <Field label="وضعیت">
                <select value={editTarget.status} onChange={(e) => setEditTarget({ ...editTarget, status: e.target.value as AdminFile["status"] })} className="inp cursor-pointer">
                  <option value="DRAFT">پیش‌نویس</option>
                  <option value="PUBLISHED">منتشرشده</option>
                  <option value="ARCHIVED">بایگانی</option>
                </select>
              </Field>
            </div>
            <Field label="توضیح">
              <textarea value={editTarget.description ?? ""} onChange={(e) => setEditTarget({ ...editTarget, description: e.target.value })} rows={2} className="inp resize-none" />
            </Field>
            <button disabled={busy} onClick={saveEdit} className="btn-saff w-full justify-center">ذخیره</button>
          </div>
        )}
      </Modal>
    </div>
  );
}
