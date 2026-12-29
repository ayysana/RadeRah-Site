import { Fragment, useEffect, useState } from "react";
import { useStore } from "../../lib/store";
import { admin, type ApiAdminCategory, type ApiAdminCourseDetail, type ApiAdminCourseRow, type ApiAdminReview, type ApiInstructor, type CourseInput } from "../../lib/admin";
import { IcPlus, IcTrash, Modal } from "../../lib/ui";
import {
  Card, EmptyState, ErrorState, Field, Loading, PageHead, Pagination, Pill, SearchInput, Select, Table, Td, Toggle,
  FIELD_FA, fmtDate, fmtNum, useAdminAction, useAdminQuery,
} from "./shared";

type Sub = "courses" | "categories" | "instructors" | "reviews";
const SUBS: { id: Sub; label: string }[] = [
  { id: "courses", label: "دوره‌ها" },
  { id: "categories", label: "دسته‌ها" },
  { id: "instructors", label: "مدرسان" },
  { id: "reviews", label: "نظرات" },
];

/** ورودی‌های اعداد فارسی/لاتین را به عدد تبدیل می‌کند */
const toInt = (v: string): number => {
  const latin = v.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[^\d-]/g, "");
  const n = parseInt(latin, 10);
  return Number.isFinite(n) ? n : 0;
};

export default function Courses() {
  const [sub, setSub] = useState<Sub>("courses");
  const { user } = useStore();
  const canDelete = user?.apiRole === "ADMIN" || user?.apiRole === "SUPERADMIN";
  return (
    <div>
      <PageHead title="دوره‌ها و دسته‌ها" desc="ساخت، ویرایش، انتشار و بایگانی دوره‌ها؛ مدیریت دسته‌ها، مدرسان و تأیید نظرات" />
      <div className="mb-5 flex flex-wrap gap-1.5 rounded-2xl border border-slate-800 bg-ink2/60 p-1.5">
        {SUBS.map((s) => (
          <button key={s.id} onClick={() => setSub(s.id)} className={`rounded-xl px-4 py-2 text-sm font-bold transition ${sub === s.id ? "bg-turq text-ink" : "text-slate-400 hover:text-slate-100"}`}>{s.label}</button>
        ))}
      </div>
      {sub === "courses" && <CoursesList canDelete={canDelete} />}
      {sub === "categories" && <Categories />}
      {sub === "instructors" && <Instructors />}
      {sub === "reviews" && <Reviews />}
    </div>
  );
}

/* -------------------------------- courses -------------------------------- */

function CoursesList({ canDelete }: { canDelete: boolean }) {
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<ApiAdminCourseDetail | "new" | null>(null);
  const { busy, run } = useAdminAction();
  useEffect(() => { const t = setTimeout(() => { setDebounced(search); setPage(1); }, 350); return () => clearTimeout(t); }, [search]);

  const q = useAdminQuery(() => admin.courses({ search: debounced, status, page, limit: 20 }), [debounced, status, page]);
  const categories = useAdminQuery(() => admin.categories(), []);
  const instructors = useAdminQuery(() => admin.instructors(), []);

  const transition = async (row: ApiAdminCourseRow, action: "publish" | "archive") => {
    const updated = await run(() => (action === "publish" ? admin.publishCourse(row.id) : admin.archiveCourse(row.id)), action === "publish" ? "دوره منتشر شد." : "دوره بایگانی شد.");
    if (updated) q.setData((prev) => prev && { ...prev, items: prev.items.map((i) => (i.id === row.id ? { ...i, status: updated.status } : i)) });
  };
  const remove = async (row: ApiAdminCourseRow) => {
    if (!window.confirm(`دورهٔ «${row.title}» برای همیشه حذف می‌شود. مطمئنی؟`)) return;
    const result = await run(() => admin.deleteCourse(row.id), "دوره حذف شد.");
    if (result) q.reload();
  };

  return (
    <Card
      title="دوره‌ها"
      action={<button onClick={() => setEditing("new")} className="btn-turq !py-2 text-sm"><IcPlus className="h-4 w-4" /> دورهٔ جدید</button>}
    >
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchInput value={search} onChange={setSearch} placeholder="جستجوی عنوان یا نشانی…" />
        <Select label="وضعیت" value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={[{ value: "", label: "همهٔ وضعیت‌ها" }, { value: "DRAFT", label: "پیش‌نویس" }, { value: "PUBLISHED", label: "منتشرشده" }, { value: "ARCHIVED", label: "بایگانی" }]} />
      </div>
      {q.loading ? <Loading /> : q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : q.data && q.data.items.length === 0 ? (
        <EmptyState title="دوره‌ای پیدا نشد" action={<button onClick={() => setEditing("new")} className="btn-turq !py-2 text-sm">اولین دوره را بساز</button>} />
      ) : q.data ? (
        <>
          <Table head={["دوره", "رشته", "قیمت", "وضعیت", "دانشجو", "درس", "به‌روزرسانی", "عملیات"]}>
            {q.data.items.map((row) => (
              <tr key={row.id} className="transition hover:bg-slate-800/30">
                <Td><span className="font-bold text-slate-100">{row.title}</span><span className="block text-[11px] text-slate-500" dir="ltr">{row.slug}</span></Td>
                <Td><span className="rounded-md bg-slate-800 px-2 py-0.5 text-xs text-slate-300">{FIELD_FA[row.field]}</span></Td>
                <Td>{row.price === 0 ? <span className="text-turq">رایگان</span> : `${fmtNum(row.price)} تومان`}</Td>
                <Td><Pill status={row.status} /></Td>
                <Td>{fmtNum(row.studentCount)}</Td>
                <Td>{fmtNum(row.lessonCount)}</Td>
                <Td className="text-xs text-slate-400">{fmtDate(row.updatedAt)}</Td>
                <Td>
                  <div className="flex flex-wrap gap-1.5">
                    <button onClick={() => run(async () => { const d = await admin.course(row.id); if (d) setEditing(d); })} className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs hover:border-turq hover:text-turq">ویرایش</button>
                    {row.status !== "PUBLISHED" && <button disabled={busy} onClick={() => transition(row, "publish")} className="rounded-lg border border-turq/40 px-2.5 py-1 text-xs text-turq hover:bg-turq/10">انتشار</button>}
                    {row.status === "PUBLISHED" && <button disabled={busy} onClick={() => transition(row, "archive")} className="rounded-lg border border-saff/40 px-2.5 py-1 text-xs text-saff hover:bg-saff/10">بایگانی</button>}
                    {canDelete && <button disabled={busy} onClick={() => remove(row)} className="rounded-lg border border-coral/40 px-2.5 py-1 text-xs text-coral hover:bg-coral/10"><IcTrash className="me-1 inline h-3.5 w-3.5" />حذف</button>}
                  </div>
                </Td>
              </tr>
            ))}
          </Table>
          <div className="mt-4"><Pagination page={q.data} onChange={setPage} /></div>
        </>
      ) : null}

      {editing !== null && (
        <CourseEditor
          initial={editing === "new" ? null : editing}
          categories={categories.data?.categories ?? []}
          instructors={instructors.data ?? []}
          busy={busy}
          onClose={() => setEditing(null)}
          onSave={async (input, id) => {
            const result = id
              ? await run(() => admin.updateCourse(id, input), "دوره ذخیره شد.")
              : await run(() => admin.createCourse(input as CourseInput), "دوره ساخته شد.");
            if (result) { setEditing(null); q.reload(); }
            return Boolean(result);
          }}
        />
      )}
    </Card>
  );
}

type SectionDraft = { id?: string; title: string; description: string; lessons: Array<{ id?: string; title: string; description: string; durationMinutes: string; isFreePreview: boolean; spotplayerLessonKey: string }> };

function CourseEditor({ initial, categories, instructors, busy, onClose, onSave }: {
  initial: ApiAdminCourseDetail | null;
  categories: ApiAdminCategory[];
  instructors: ApiInstructor[];
  busy: boolean;
  onClose: () => void;
  onSave: (input: Partial<CourseInput>, id: string | null) => Promise<boolean>;
}) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [slug, setSlug] = useState(initial?.slug ?? "");
  const [subtitle, setSubtitle] = useState(initial?.subtitle ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [field, setField] = useState<"EXP" | "MATH" | "HUM">(initial?.field ?? "EXP");
  const [categoryId, setCategoryId] = useState(initial?.categoryId ?? "");
  const [instructorId, setInstructorId] = useState(initial?.instructorId ?? "");
  const [teacherName, setTeacherName] = useState(initial?.teacherName ?? "");
  const [price, setPrice] = useState(String(initial?.price ?? 0));
  const [compareAtPrice, setCompareAtPrice] = useState(String(initial?.compareAtPrice ?? ""));
  const [durationHours, setDurationHours] = useState(String(initial?.durationHours ?? 0));
  const [featured, setFeatured] = useState(initial?.featured ?? false);
  const [coverImageUrl, setCoverImageUrl] = useState(initial?.coverImageUrl ?? "");
  const [spotplayerCourseId, setSpotplayerCourseId] = useState(initial?.spotplayerCourseId ?? "");
  const [sections, setSections] = useState<SectionDraft[]>(
    initial?.sections.map((s) => ({ id: s.id, title: s.title, description: s.description ?? "", lessons: s.lessons.map((l) => ({ id: l.id, title: l.title, description: l.description ?? "", durationMinutes: String(l.durationMinutes), isFreePreview: l.isFreePreview, spotplayerLessonKey: l.spotplayerLessonKey ?? "" })) })) ?? [{ title: "فصل اول", description: "", lessons: [] }],
  );

  const flatCategories = categories.flatMap((c) => [c, ...(c.children ?? [])]);
  const patchSection = (si: number, patch: Partial<SectionDraft>) => setSections((prev) => prev.map((s, i) => (i === si ? { ...s, ...patch } : s)));
  const patchLesson = (si: number, li: number, patch: Partial<SectionDraft["lessons"][number]>) => setSections((prev) => prev.map((s, i) => (i === si ? { ...s, lessons: s.lessons.map((l, j) => (j === li ? { ...l, ...patch } : l)) } : s)));

  const submit = async () => {
    const ok = await onSave({
      title: title.trim(), slug: slug.trim() || undefined, subtitle, description, field,
      categoryId: categoryId || null, instructorId: instructorId || null, teacherName: teacherName || null,
      price: toInt(price), compareAtPrice: compareAtPrice ? toInt(compareAtPrice) : null, durationHours: toInt(durationHours),
      featured, coverImageUrl: coverImageUrl || null, spotplayerCourseId: spotplayerCourseId || null,
      sections: sections.map((s, i) => ({
        id: s.id, title: s.title.trim(), description: s.description || undefined, order: i,
        lessons: s.lessons.map((l, j) => ({ id: l.id, title: l.title.trim(), description: l.description || undefined, order: j, durationMinutes: toInt(l.durationMinutes), isFreePreview: l.isFreePreview, spotplayerLessonKey: l.spotplayerLessonKey || undefined })),
      })),
    }, initial?.id ?? null);
    if (ok) onClose();
  };

  return (
    <Modal open onClose={onClose} title={initial ? `ویرایش: ${initial.title}` : "دورهٔ جدید"} wide>
      <div className="space-y-4 text-sm">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="عنوان *"><input className="inp" value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
          <Field label="نشانی (slug)" hint="خالی = خودکار از عنوان"><input className="inp" dir="ltr" value={slug} onChange={(e) => setSlug(e.target.value)} /></Field>
          <Field label="زیرعنوان"><input className="inp" value={subtitle} onChange={(e) => setSubtitle(e.target.value)} /></Field>
          <Field label="رشته *">
            <select className="inp" value={field} onChange={(e) => setField(e.target.value as typeof field)}>
              <option value="EXP">تجربی</option><option value="MATH">ریاضی</option><option value="HUM">انسانی</option>
            </select>
          </Field>
        </div>
        <Field label="توضیحات *"><textarea className="inp min-h-[110px]" value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="دسته">
            <select className="inp" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">بدون دسته</option>
              {flatCategories.map((c) => <option key={c.id} value={c.id}>{c.parentId ? "— " : ""}{c.name}</option>)}
            </select>
          </Field>
          <Field label="مدرس">
            <select className="inp" value={instructorId} onChange={(e) => setInstructorId(e.target.value)}>
              <option value="">بدون مدرس</option>
              {instructors.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
            </select>
          </Field>
          <Field label="نام نمایشی مدرس"><input className="inp" value={teacherName} onChange={(e) => setTeacherName(e.target.value)} /></Field>
          <Field label="مدت (ساعت)"><input className="inp" value={durationHours} onChange={(e) => setDurationHours(e.target.value)} /></Field>
          <Field label="قیمت (تومان) — صفر = رایگان"><input className="inp" value={price} onChange={(e) => setPrice(e.target.value)} /></Field>
          <Field label="قیمت قبل از تخفیف (اختیاری)"><input className="inp" value={compareAtPrice} onChange={(e) => setCompareAtPrice(e.target.value)} /></Field>
          <Field label="نشانی تصویر جلد"><input className="inp" dir="ltr" value={coverImageUrl} onChange={(e) => setCoverImageUrl(e.target.value)} /></Field>
          <Field label="شناسهٔ دوره در اسپات‌پلیر" hint="برای پخش ویدیو لازم است؛ از پنل اسپات‌پلیر کپی کن."><input className="inp" dir="ltr" value={spotplayerCourseId} onChange={(e) => setSpotplayerCourseId(e.target.value)} /></Field>
        </div>
        <div className="flex items-center gap-3"><span className="text-xs font-bold text-slate-400">دورهٔ ویژه</span><Toggle checked={featured} onChange={setFeatured} /></div>

        <div className="rounded-xl border border-slate-800 p-3">
          <div className="mb-3 flex items-center justify-between">
            <h4 className="text-xs font-bold text-slate-400">فصل‌ها و درس‌ها</h4>
            <button onClick={() => setSections((p) => [...p, { title: "فصل جدید", description: "", lessons: [] }])} className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs hover:border-turq hover:text-turq"><IcPlus className="me-1 inline h-3.5 w-3.5" />فصل</button>
          </div>
          <div className="space-y-3">
            {sections.map((s, si) => (
              <div key={si} className="rounded-lg bg-slate-800/40 p-3">
                <div className="mb-2 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                  <input className="inp !py-1.5" placeholder="عنوان فصل" value={s.title} onChange={(e) => patchSection(si, { title: e.target.value })} />
                  <input className="inp !py-1.5" placeholder="توضیح فصل" value={s.description} onChange={(e) => patchSection(si, { description: e.target.value })} />
                  <button onClick={() => setSections((p) => p.filter((_, i) => i !== si))} className="rounded-lg border border-coral/40 px-2.5 text-xs text-coral hover:bg-coral/10" aria-label="حذف فصل">حذف فصل</button>
                </div>
                <div className="space-y-1.5">
                  {s.lessons.map((l, li) => (
                    <div key={li} className="grid gap-1.5 sm:grid-cols-[1.6fr_1fr_0.6fr_1fr_auto_auto]">
                      <input className="inp !py-1 text-xs" placeholder="عنوان درس" value={l.title} onChange={(e) => patchLesson(si, li, { title: e.target.value })} />
                      <input className="inp !py-1 text-xs" placeholder="شناسهٔ ویدیو در اسپات‌پلیر" dir="ltr" value={l.spotplayerLessonKey} onChange={(e) => patchLesson(si, li, { spotplayerLessonKey: e.target.value })} />
                      <input className="inp !py-1 text-xs" placeholder="دقیقه" value={l.durationMinutes} onChange={(e) => patchLesson(si, li, { durationMinutes: e.target.value })} />
                      <input className="inp !py-1 text-xs" placeholder="توضیح" value={l.description} onChange={(e) => patchLesson(si, li, { description: e.target.value })} />
                      <label className="flex items-center gap-1 text-[11px] text-slate-400"><input type="checkbox" checked={l.isFreePreview} onChange={(e) => patchLesson(si, li, { isFreePreview: e.target.checked })} /> پیش‌نمایش رایگان</label>
                      <button onClick={() => patchSection(si, { lessons: s.lessons.filter((_, j) => j !== li) })} className="text-coral hover:underline" aria-label="حذف درس"><IcTrash className="h-4 w-4" /></button>
                    </div>
                  ))}
                  <button onClick={() => patchSection(si, { lessons: [...s.lessons, { title: "", description: "", durationMinutes: "0", isFreePreview: false, spotplayerLessonKey: "" }] })} className="text-xs font-bold text-turq hover:underline"><IcPlus className="me-1 inline h-3.5 w-3.5" />درس</button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-800 pt-4">
          <button onClick={onClose} className="btn-ghost !py-2 text-sm">انصراف</button>
          <button disabled={busy || !title.trim() || !description.trim()} onClick={submit} className="btn-turq !py-2 text-sm">{initial ? "ذخیرهٔ تغییرات" : "ساخت دوره"}</button>
        </div>
      </div>
    </Modal>
  );
}

/* ------------------------------- categories ------------------------------- */

function Categories() {
  const q = useAdminQuery(() => admin.categories(), []);
  const { busy, run } = useAdminAction();
  const [form, setForm] = useState<ApiAdminCategory | "new" | null>(null);

  const remove = async (row: ApiAdminCategory) => {
    if (!window.confirm(`دستهٔ «${row.name}» حذف می‌شود. مطمئنی؟`)) return;
    const result = await run(() => admin.deleteCategory(row.id), "دسته حذف شد.");
    if (result) q.reload();
  };
  const rows = q.data?.categories ?? [];
  const parents = rows.filter((r) => !r.parentId);

  return (
    <Card title="دسته‌ها و زیردسته‌ها" action={<button onClick={() => setForm("new")} className="btn-turq !py-2 text-sm"><IcPlus className="h-4 w-4" /> دستهٔ جدید</button>}>
      {q.loading ? <Loading /> : q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : rows.length === 0 ? <EmptyState title="دسته‌ای وجود ندارد" /> : (
        <Table head={["نام", "نشانی", "ترتیب", "فعال", "دوره‌ها", "عملیات"]}>
          {parents.map((p) => (
            <Fragment key={p.id}>
              <CategoryRow row={p} depth={0} courses={p.courseCount ?? 0} onEdit={() => setForm(p)} onDelete={() => remove(p)} />
              {(p.children ?? []).map((c) => <CategoryRow key={c.id} row={c} depth={1} courses={c.courseCount ?? 0} onEdit={() => setForm(c)} onDelete={() => remove(c)} />)}
            </Fragment>
          ))}
        </Table>
      )}

      <Modal open={form !== null} onClose={() => setForm(null)} title={form === "new" ? "دستهٔ جدید" : "ویرایش دسته"}>
        {form && (
          <CategoryForm
            initial={form === "new" ? null : form}
            parents={parents.map((p) => ({ id: p.id, name: p.name }))}
            busy={busy}
            onClose={() => setForm(null)}
            onSave={async (body, id) => {
              const result = id ? await run(() => admin.updateCategory(id, body), "دسته ذخیره شد.") : await run(() => admin.createCategory(body as never), "دسته ساخته شد.");
              if (result) { setForm(null); q.reload(); return true; }
              return false;
            }}
          />
        )}
      </Modal>
    </Card>
  );
}

function CategoryRow({ row, depth, courses, onEdit, onDelete }: { row: ApiAdminCategory; depth: number; courses: number; onEdit: () => void; onDelete: () => void }) {
  return (
    <tr className="transition hover:bg-slate-800/30">
      <Td><span style={{ paddingInlineStart: depth * 20 }} className="font-bold text-slate-100">{depth ? "└ " : ""}{row.name}</span></Td>
      <Td className="text-xs text-slate-500" dir="ltr">{row.slug}</Td>
      <Td>{fmtNum(row.order)}</Td>
      <Td>{row.isActive ? <span className="text-turq">فعال</span> : <span className="text-slate-500">غیرفعال</span>}</Td>
      <Td>{fmtNum(courses)}</Td>
      <Td>
        <div className="flex gap-1.5">
          <button onClick={onEdit} className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs hover:border-turq hover:text-turq">ویرایش</button>
          <button onClick={onDelete} className="rounded-lg border border-coral/40 px-2.5 py-1 text-xs text-coral hover:bg-coral/10">حذف</button>
        </div>
      </Td>
    </tr>
  );
}

function CategoryForm({ initial, parents, busy, onClose, onSave }: { initial: ApiAdminCategory | null; parents: { id: string; name: string }[]; busy: boolean; onClose: () => void; onSave: (body: Record<string, unknown>, id: string | null) => Promise<boolean> }) {
  const [name, setName] = useState(initial?.name ?? "");
  const [slug, setSlug] = useState(initial?.slug ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [parentId, setParentId] = useState(initial?.parentId ?? "");
  const [order, setOrder] = useState(String(initial?.order ?? 0));
  const [isActive, setIsActive] = useState(initial?.isActive ?? true);
  return (
    <div className="space-y-4">
      <Field label="نام *"><input className="inp" value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <Field label="نشانی (slug)" hint="خالی = خودکار"><input className="inp" dir="ltr" value={slug} onChange={(e) => setSlug(e.target.value)} /></Field>
      <Field label="توضیح"><textarea className="inp" value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="دستهٔ والد">
          <select className="inp" value={parentId} onChange={(e) => setParentId(e.target.value)}>
            <option value="">دستهٔ اصلی</option>
            {parents.filter((p) => p.id !== initial?.id).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </Field>
        <Field label="ترتیب نمایش"><input className="inp" value={order} onChange={(e) => setOrder(e.target.value)} /></Field>
      </div>
      <div className="flex items-center gap-3"><span className="text-xs font-bold text-slate-400">فعال</span><Toggle checked={isActive} onChange={setIsActive} /></div>
      <div className="flex justify-end gap-2">
        <button onClick={onClose} className="btn-ghost !py-2 text-sm">انصراف</button>
        <button disabled={busy || !name.trim()} onClick={async () => { if (await onSave({ name: name.trim(), slug: slug || undefined, description: description || undefined, parentId: parentId || null, order: toInt(order), isActive }, initial?.id ?? null)) onClose(); }} className="btn-turq !py-2 text-sm">ذخیره</button>
      </div>
    </div>
  );
}

/* ------------------------------- instructors ------------------------------- */

function Instructors() {
  const q = useAdminQuery(() => admin.instructors(), []);
  const { busy, run } = useAdminAction();
  const [form, setForm] = useState<ApiInstructor | "new" | null>(null);
  const remove = async (row: ApiInstructor) => {
    if (!window.confirm(`مدرس «${row.name}» حذف می‌شود. مطمئنی؟`)) return;
    const result = await run(() => admin.deleteInstructor(row.id), "مدرس حذف شد.");
    if (result) q.reload();
  };
  return (
    <Card title="مدرسان" action={<button onClick={() => setForm("new")} className="btn-turq !py-2 text-sm"><IcPlus className="h-4 w-4" /> مدرس جدید</button>}>
      {q.loading ? <Loading /> : q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : !q.data?.length ? <EmptyState title="مدرسی ثبت نشده است" /> : (
        <Table head={["نام", "بیوگرافی", "دوره‌ها", "عملیات"]}>
          {q.data.map((row) => (
            <tr key={row.id} className="transition hover:bg-slate-800/30">
              <Td className="font-bold text-slate-100">{row.name}</Td>
              <Td className="max-w-md truncate text-xs text-slate-400">{row.bio ?? "—"}</Td>
              <Td>{fmtNum((row as unknown as { _count?: { courses: number } })._count?.courses ?? 0)}</Td>
              <Td>
                <div className="flex gap-1.5">
                  <button onClick={() => setForm(row)} className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs hover:border-turq hover:text-turq">ویرایش</button>
                  <button disabled={busy} onClick={() => remove(row)} className="rounded-lg border border-coral/40 px-2.5 py-1 text-xs text-coral hover:bg-coral/10">حذف</button>
                </div>
              </Td>
            </tr>
          ))}
        </Table>
      )}
      <Modal open={form !== null} onClose={() => setForm(null)} title={form === "new" ? "مدرس جدید" : "ویرایش مدرس"}>
        {form && (
          <InstructorForm
            initial={form === "new" ? null : form}
            busy={busy}
            onClose={() => setForm(null)}
            onSave={async (body, id) => { const r = id ? await run(() => admin.updateInstructor(id, body), "ذخیره شد.") : await run(() => admin.createInstructor(body as never), "مدرس ساخته شد."); if (r) { setForm(null); q.reload(); return true; } return false; }}
          />
        )}
      </Modal>
    </Card>
  );
}

function InstructorForm({ initial, busy, onClose, onSave }: { initial: ApiInstructor | null; busy: boolean; onClose: () => void; onSave: (body: Record<string, unknown>, id: string | null) => Promise<boolean> }) {
  const [name, setName] = useState(initial?.name ?? "");
  const [bio, setBio] = useState(initial?.bio ?? "");
  const [avatarUrl, setAvatarUrl] = useState(initial?.avatarUrl ?? "");
  return (
    <div className="space-y-4">
      <Field label="نام *"><input className="inp" value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <Field label="بیوگرافی"><textarea className="inp" value={bio} onChange={(e) => setBio(e.target.value)} /></Field>
      <Field label="نشانی تصویر"><input className="inp" dir="ltr" value={avatarUrl} onChange={(e) => setAvatarUrl(e.target.value)} /></Field>
      <div className="flex justify-end gap-2">
        <button onClick={onClose} className="btn-ghost !py-2 text-sm">انصراف</button>
        <button disabled={busy || !name.trim()} onClick={async () => { if (await onSave({ name: name.trim(), bio: bio || undefined, avatarUrl: avatarUrl || undefined }, initial?.id ?? null)) onClose(); }} className="btn-turq !py-2 text-sm">ذخیره</button>
      </div>
    </div>
  );
}

/* --------------------------------- reviews --------------------------------- */

function Reviews() {
  const [page, setPage] = useState(1);
  const q = useAdminQuery(() => admin.reviews({ page, limit: 20 }), [page]);
  const { busy, run } = useAdminAction();
  const moderate = async (row: ApiAdminReview, approved: boolean) => {
    const result = await run(() => admin.moderateReview(row.id, approved), approved ? "نظر تأیید شد." : "نظر رد شد.");
    if (result) q.setData((prev) => prev && { ...prev, items: prev.items.map((i) => (i.id === row.id ? { ...i, approved } : i)) });
  };
  return (
    <Card title="نظرات دانشجوها" desc="نظرات پس از تأیید در صفحهٔ دوره نمایش داده می‌شوند.">
      {q.loading ? <Loading /> : q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : q.data && q.data.items.length === 0 ? <EmptyState title="نظری ثبت نشده است" /> : q.data ? (
        <>
          <Table head={["دانشجو", "دوره", "امتیاز", "نظر", "تاریخ", "وضعیت", "عملیات"]}>
            {q.data.items.map((row) => (
              <tr key={row.id} className="transition hover:bg-slate-800/30">
                <Td className="text-slate-200">{row.user ? `${row.user.firstName ?? ""} ${row.user.lastName ?? ""}`.trim() || "دانشجو" : "دانشجو"}</Td>
                <Td className="text-xs text-slate-400">{row.course?.title ?? "—"}</Td>
                <Td>{"★".repeat(row.rating)}{"☆".repeat(5 - row.rating)}</Td>
                <Td className="max-w-sm text-xs leading-6 text-slate-300">{row.comment}</Td>
                <Td className="text-xs text-slate-400">{fmtDate(row.createdAt)}</Td>
                <Td>{row.approved ? <Pill status="ACTIVE" label="تأییدشده" /> : <Pill status="PENDING" label="در انتظار" />}</Td>
                <Td>
                  <div className="flex gap-1.5">
                    {!row.approved && <button disabled={busy} onClick={() => moderate(row, true)} className="rounded-lg border border-turq/40 px-2.5 py-1 text-xs text-turq hover:bg-turq/10">تأیید</button>}
                    {row.approved && <button disabled={busy} onClick={() => moderate(row, false)} className="rounded-lg border border-saff/40 px-2.5 py-1 text-xs text-saff hover:bg-saff/10">رد کردن</button>}
                  </div>
                </Td>
              </tr>
            ))}
          </Table>
          <div className="mt-4"><Pagination page={q.data} onChange={setPage} /></div>
        </>
      ) : null}
    </Card>
  );
}
