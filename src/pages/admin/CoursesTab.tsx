import { useState } from "react";
import {
  adminApi,
  type AdminCategory, type AdminCourseDetail, type AdminCourseListItem, type AdminCourseStatus,
  type AdminField, type AdminInstructor, type CourseBody, type CourseSectionInput,
} from "../../lib/admin";
import { fa, money } from "../../lib/data";
import { useAsync } from "../../lib/hooks";
import { useStore } from "../../lib/store";
import { IcCheck, IcEdit, IcFilm, IcPlus, IcTrash, IcX, Modal } from "../../lib/ui";
import {
  AdminCard, EmptyBlock, ErrorBlock, Field, LoadingBlock, Pager, Pill, SearchBox,
  fmtDate, useAction,
} from "./AdminUi";

const FIELD_LABELS: Record<AdminField, string> = { EXP: "تجربی", MATH: "ریاضی", HUM: "انسانی" };
const PUBLIC_FIELD_LABELS: Record<string, string> = { exp: "تجربی", math: "ریاضی", hum: "انسانی" };
const STATUS_LABELS: Record<AdminCourseStatus, string> = { DRAFT: "پیش‌نویس", PUBLISHED: "منتشرشده", ARCHIVED: "بایگانی" };
const STATUS_TONE: Record<AdminCourseStatus, "muted" | "ok" | "warn"> = { DRAFT: "warn", PUBLISHED: "ok", ARCHIVED: "muted" };

interface FormState {
  id?: string;
  title: string;
  slug: string;
  subtitle: string;
  description: string;
  field: AdminField;
  categoryId: string;
  instructorId: string;
  teacherName: string;
  price: string;
  compareAtPrice: string;
  durationHours: string;
  featured: boolean;
  coverImageUrl: string;
  spotplayerCourseId: string;
  sections: CourseSectionInput[];
}

const emptyForm = (): FormState => ({
  title: "", slug: "", subtitle: "", description: "", field: "EXP",
  categoryId: "", instructorId: "", teacherName: "", price: "0", compareAtPrice: "",
  durationHours: "0", featured: false, coverImageUrl: "", spotplayerCourseId: "", sections: [],
});

function fromDetail(d: AdminCourseDetail): FormState {
  return {
    id: d.id,
    title: d.title,
    slug: d.slug,
    subtitle: d.subtitle ?? "",
    description: d.description,
    field: d.field,
    categoryId: d.categoryId ?? "",
    instructorId: d.instructorId ?? "",
    teacherName: d.teacherName ?? "",
    price: String(d.price),
    compareAtPrice: d.compareAtPrice != null ? String(d.compareAtPrice) : "",
    durationHours: String(d.durationHours),
    featured: d.featured,
    coverImageUrl: d.coverImageUrl ?? "",
    spotplayerCourseId: d.spotplayerCourseId ?? "",
    sections: d.sections.map((s) => ({
      id: s.id,
      title: s.title,
      description: s.description ?? undefined,
      order: s.order,
      lessons: s.lessons.map((l) => ({
        id: l.id,
        title: l.title,
        description: l.description ?? undefined,
        order: l.order,
        durationMinutes: l.durationMinutes,
        isFreePreview: l.isFreePreview,
        spotplayerLessonKey: l.spotplayerLessonKey ?? undefined,
      })),
    })),
  };
}

function toBody(f: FormState): CourseBody {
  return {
    title: f.title.trim(),
    ...(f.slug.trim() ? { slug: f.slug.trim() } : {}),
    subtitle: f.subtitle.trim(),
    description: f.description.trim(),
    field: f.field,
    categoryId: f.categoryId || null,
    instructorId: f.instructorId || null,
    teacherName: f.teacherName.trim() || null,
    price: Number(f.price) || 0,
    compareAtPrice: f.compareAtPrice.trim() ? Number(f.compareAtPrice) || 0 : null,
    durationHours: Number(f.durationHours) || 0,
    featured: f.featured,
    coverImageUrl: f.coverImageUrl.trim() || null,
    spotplayerCourseId: f.spotplayerCourseId.trim() || null,
    sections: f.sections.map((s, si) => ({
      ...(s.id ? { id: s.id } : {}),
      title: s.title.trim(),
      description: s.description?.trim() || undefined,
      order: si,
      lessons: (s.lessons ?? []).map((l, li) => ({
        ...(l.id ? { id: l.id } : {}),
        title: l.title.trim(),
        description: l.description?.trim() || undefined,
        order: li,
        durationMinutes: l.durationMinutes ?? 0,
        isFreePreview: l.isFreePreview ?? false,
        spotplayerLessonKey: l.spotplayerLessonKey?.trim() || undefined,
      })),
    })),
  };
}

function CourseEditor({
  courseId, categories, instructors, onClose, onSaved,
}: {
  courseId: string | null;
  categories: AdminCategory[];
  instructors: AdminInstructor[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const { toast } = useStore();
  const existing = useAsync<AdminCourseDetail | null>(
    () => (courseId ? adminApi.course(courseId) : Promise.resolve(null)),
    [courseId],
  );
  const [form, setForm] = useState<FormState | null>(null);
  const { busy, run } = useAction((m) => toast(m, "err"));

  const current = form ?? (existing.data ? fromDetail(existing.data) : courseId ? null : emptyForm());
  const set = (patch: Partial<FormState>) => setForm({ ...(current as FormState), ...patch });

  const flatCategories = (list: AdminCategory[], depth = 0): Array<{ id: string; name: string; depth: number }> =>
    list.flatMap((c) => [{ id: c.id, name: c.name, depth }, ...flatCategories(c.children ?? [], depth + 1)]);

  const save = () => {
    if (!current) return;
    if (current.title.trim().length < 3) { toast("عنوان دوره را کامل بنویس.", "err"); return; }
    if (current.description.trim().length < 10) { toast("توضیح دوره را کامل بنویس.", "err"); return; }
    void run(async () => {
      const body = toBody(current);
      if (current.id) await adminApi.updateCourse(current.id, body);
      else await adminApi.createCourse(body);
      toast(current.id ? "دوره ذخیره شد." : "دورهٔ جدید ساخته شد.");
      onSaved();
      onClose();
    });
  };

  return (
    <Modal open onClose={onClose} title={courseId ? "ویرایش دوره" : "دورهٔ جدید"} wide>
      {existing.loading && <LoadingBlock />}
      {existing.error && <ErrorBlock message={existing.error} onRetry={existing.reload} />}
      {current && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="عنوان دوره">
              <input value={current.title} onChange={(e) => set({ title: e.target.value })} className="inp" />
            </Field>
            <Field label="نامک (slug)" hint="خالی بگذار تا خودکار ساخته شود.">
              <input value={current.slug} onChange={(e) => set({ slug: e.target.value })} className="inp" dir="ltr" />
            </Field>
          </div>
          <Field label="زیرعنوان">
            <input value={current.subtitle} onChange={(e) => set({ subtitle: e.target.value })} className="inp" />
          </Field>
          <Field label="توضیحات">
            <textarea value={current.description} onChange={(e) => set({ description: e.target.value })} rows={4} className="inp resize-none" />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="رشته">
              <select value={current.field} onChange={(e) => set({ field: e.target.value as AdminField })} className="inp cursor-pointer">
                {Object.entries(FIELD_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </Field>
            <Field label="دسته‌بندی">
              <select value={current.categoryId} onChange={(e) => set({ categoryId: e.target.value })} className="inp cursor-pointer">
                <option value="">بدون دسته</option>
                {flatCategories(categories).map((c) => (
                  <option key={c.id} value={c.id}>{"— ".repeat(c.depth)}{c.name}</option>
                ))}
              </select>
            </Field>
            <Field label="مدرس">
              <select value={current.instructorId} onChange={(e) => set({ instructorId: e.target.value })} className="inp cursor-pointer">
                <option value="">بدون مدرس</option>
                {instructors.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
              </select>
            </Field>
            <Field label="نام نمایشی مدرس">
              <input value={current.teacherName} onChange={(e) => set({ teacherName: e.target.value })} className="inp" />
            </Field>
            <Field label="قیمت (تومان)">
              <input value={current.price} onChange={(e) => set({ price: e.target.value })} className="inp" dir="ltr" inputMode="numeric" />
            </Field>
            <Field label="قیمت قبل از تخفیف">
              <input value={current.compareAtPrice} onChange={(e) => set({ compareAtPrice: e.target.value })} className="inp" dir="ltr" inputMode="numeric" />
            </Field>
            <Field label="مدت (ساعت)">
              <input value={current.durationHours} onChange={(e) => set({ durationHours: e.target.value })} className="inp" dir="ltr" inputMode="numeric" />
            </Field>
            <Field label="نشانی تصویر کاور">
              <input value={current.coverImageUrl} onChange={(e) => set({ coverImageUrl: e.target.value })} className="inp" dir="ltr" />
            </Field>
            <Field label="شناسهٔ دوره در اسپات‌پلیر" hint="برای صدور لایسنس ویدیو.">
              <input value={current.spotplayerCourseId} onChange={(e) => set({ spotplayerCourseId: e.target.value })} className="inp" dir="ltr" />
            </Field>
          </div>
          <label className="flex items-center gap-2 text-sm font-bold text-slate-300">
            <input type="checkbox" checked={current.featured} onChange={(e) => set({ featured: e.target.checked })} className="h-4 w-4 accent-amber-400" />
            نمایش به‌عنوان «پیشنهاد ویژه»
          </label>

          <div className="border-t border-slate-800 pt-4">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-sm font-black text-slate-200">سرفصل‌ها و درس‌ها</p>
              <button
                onClick={() => set({ sections: [...current.sections, { title: "", lessons: [] }] })}
                className="btn-ghost !py-1.5 text-xs"
              >
                <IcPlus className="h-3.5 w-3.5" /> سرفصل
              </button>
            </div>
            <div className="space-y-3">
              {current.sections.map((section, si) => (
                <div key={section.id ?? `new-${si}`} className="rounded-lg border border-slate-800 bg-ink p-3">
                  <div className="flex items-center gap-2">
                    <input
                      value={section.title}
                      onChange={(e) => {
                        const sections = [...current.sections];
                        sections[si] = { ...section, title: e.target.value };
                        set({ sections });
                      }}
                      placeholder="عنوان سرفصل"
                      className="inp !py-2 text-sm"
                    />
                    <button
                      onClick={() => set({ sections: current.sections.filter((_, i) => i !== si) })}
                      className="shrink-0 rounded-lg border border-slate-700 p-2 text-slate-400 transition hover:border-coral hover:text-coral"
                      title="حذف سرفصل"
                    >
                      <IcTrash className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="mt-2 space-y-2 pr-3">
                    {(section.lessons ?? []).map((lesson, li) => (
                      <div key={lesson.id ?? `nl-${li}`} className="grid gap-2 rounded-lg bg-ink2/60 p-2 sm:grid-cols-[1fr_90px_auto_auto_auto]">
                        <input
                          value={lesson.title}
                          onChange={(e) => {
                            const sections = [...current.sections];
                            const lessons = [...(section.lessons ?? [])];
                            lessons[li] = { ...lesson, title: e.target.value };
                            sections[si] = { ...section, lessons };
                            set({ sections });
                          }}
                          placeholder="عنوان درس"
                          className="inp !py-1.5 text-xs"
                        />
                        <input
                          value={lesson.spotplayerLessonKey ?? ""}
                          onChange={(e) => {
                            const sections = [...current.sections];
                            const lessons = [...(section.lessons ?? [])];
                            lessons[li] = { ...lesson, spotplayerLessonKey: e.target.value };
                            sections[si] = { ...section, lessons };
                            set({ sections });
                          }}
                          placeholder="کلید ویدیو"
                          className="inp !py-1.5 text-xs"
                          dir="ltr"
                        />
                        <input
                          value={lesson.durationMinutes ?? 0}
                          onChange={(e) => {
                            const sections = [...current.sections];
                            const lessons = [...(section.lessons ?? [])];
                            lessons[li] = { ...lesson, durationMinutes: Number(e.target.value) || 0 };
                            sections[si] = { ...section, lessons };
                            set({ sections });
                          }}
                          className="inp !w-16 !py-1.5 text-xs"
                          dir="ltr"
                          title="مدت (دقیقه)"
                        />
                        <label className="flex items-center gap-1 text-[10px] font-bold text-slate-400">
                          <input
                            type="checkbox"
                            checked={lesson.isFreePreview ?? false}
                            onChange={(e) => {
                              const sections = [...current.sections];
                              const lessons = [...(section.lessons ?? [])];
                              lessons[li] = { ...lesson, isFreePreview: e.target.checked };
                              sections[si] = { ...section, lessons };
                              set({ sections });
                            }}
                            className="h-3.5 w-3.5 accent-amber-400"
                          />
                          پیش‌نمایش
                        </label>
                        <button
                          onClick={() => {
                            const sections = [...current.sections];
                            sections[si] = { ...section, lessons: (section.lessons ?? []).filter((_, i) => i !== li) };
                            set({ sections });
                          }}
                          className="rounded-lg border border-slate-700 p-1.5 text-slate-400 transition hover:border-coral hover:text-coral"
                          title="حذف درس"
                        >
                          <IcX className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                    <button
                      onClick={() => {
                        const sections = [...current.sections];
                        sections[si] = { ...section, lessons: [...(section.lessons ?? []), { title: "", durationMinutes: 0, isFreePreview: false }] };
                        set({ sections });
                      }}
                      className="text-[11px] font-bold text-turq transition hover:text-teal-300"
                    >
                      + افزودن درس
                    </button>
                  </div>
                </div>
              ))}
              {current.sections.length === 0 && (
                <p className="rounded-lg border border-dashed border-slate-700 p-4 text-center text-xs text-slate-500">
                  هنوز سرفصلی اضافه نشده است.
                </p>
              )}
            </div>
          </div>

          <div className="flex gap-2 border-t border-slate-800 pt-4">
            <button disabled={busy} onClick={save} className="btn-saff flex-1 justify-center disabled:opacity-40">
              <IcCheck className="h-4 w-4" /> ذخیرهٔ دوره
            </button>
            <button onClick={onClose} className="btn-ghost">انصراف</button>
          </div>
        </div>
      )}
    </Modal>
  );
}

export default function CoursesTab({ actorRole }: { actorRole: string }) {
  const { toast } = useStore();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [tick, setTick] = useState(0);
  const [editorId, setEditorId] = useState<string | null | undefined>(undefined);
  const { busy, run } = useAction((m) => toast(m, "err"));

  const list = useAsync(
    () => adminApi.courses({ page, limit: 12, search: search || undefined, status: status || undefined }),
    [page, search, status, tick],
  );
  const categories = useAsync(() => adminApi.categories(), [tick]);
  const instructors = useAsync(() => adminApi.instructors(), [tick]);

  const setCourseStatus = (c: AdminCourseListItem, next: "publish" | "archive") => {
    void run(async () => {
      if (next === "publish") await adminApi.publishCourse(c.id);
      else await adminApi.archiveCourse(c.id);
      toast(next === "publish" ? "دوره منتشر شد." : "دوره بایگانی شد.", "info");
      setTick((t) => t + 1);
    });
  };

  const remove = (c: AdminCourseListItem) => {
    if (!window.confirm(`دورهٔ «${c.title}» حذف شود؟`)) return;
    void run(async () => {
      await adminApi.deleteCourse(c.id);
      toast("دوره حذف شد.", "info");
      setTick((t) => t + 1);
    });
  };

  return (
    <div className="space-y-4">
      <AdminCard
        title={`مدیریت دوره‌ها${list.data ? ` (${fa(list.data.total)})` : ""}`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <SearchBox value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="عنوان یا نامک…" />
            <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="inp !w-auto !py-2 text-sm">
              <option value="">همهٔ وضعیت‌ها</option>
              <option value="DRAFT">پیش‌نویس</option>
              <option value="PUBLISHED">منتشرشده</option>
              <option value="ARCHIVED">بایگانی</option>
            </select>
            <button onClick={() => setEditorId(null)} className="btn-saff !py-2 text-sm">
              <IcPlus className="h-4 w-4" /> دورهٔ جدید
            </button>
          </div>
        }
      >
        {list.loading && <LoadingBlock />}
        {list.error && <ErrorBlock message={list.error} onRetry={list.reload} />}
        {list.data && list.data.items.length === 0 && <EmptyBlock message="دوره‌ای پیدا نشد." />}
        {list.data && list.data.items.length > 0 && (
          <>
            <div className="space-y-3">
              {list.data.items.map((c) => (
                <div key={c.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-800 bg-ink p-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-black text-slate-100">{c.title}</p>
                      <Pill tone={STATUS_TONE[c.status]}>{STATUS_LABELS[c.status]}</Pill>
                      <Pill tone="muted">{PUBLIC_FIELD_LABELS[c.field] ?? c.field}</Pill>
                      {c.featured && <Pill tone="warn">ویژه</Pill>}
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500">
                      {c.teacherName} · {money(c.price)} · {fa(c.lessonCount)} درس · {fa(c.studentCount)} دانش‌آموز · {fmtDate(c.updatedAt)}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {c.status !== "PUBLISHED" && (
                      <button disabled={busy} onClick={() => setCourseStatus(c, "publish")} className="rounded-lg border border-turq/50 p-2 text-turq transition hover:bg-turq/10 disabled:opacity-40" title="انتشار">
                        <IcCheck className="h-4 w-4" />
                      </button>
                    )}
                    {c.status !== "ARCHIVED" && (
                      <button disabled={busy} onClick={() => setCourseStatus(c, "archive")} className="rounded-lg border border-slate-700 p-2 text-slate-400 transition hover:border-saff hover:text-saff disabled:opacity-40" title="بایگانی">
                        <IcFilm className="h-4 w-4" />
                      </button>
                    )}
                    <button onClick={() => setEditorId(c.id)} className="rounded-lg border border-slate-700 p-2 text-slate-400 transition hover:border-turq hover:text-turq" title="ویرایش">
                      <IcEdit className="h-4 w-4" />
                    </button>
                    <button disabled={busy} onClick={() => remove(c)} className="rounded-lg border border-slate-700 p-2 text-slate-400 transition hover:border-coral hover:text-coral disabled:opacity-40" title="حذف">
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
        <CourseEditor
          courseId={editorId}
          categories={categories.data?.categories ?? []}
          instructors={instructors.data ?? []}
          onClose={() => setEditorId(undefined)}
          onSaved={() => setTick((t) => t + 1)}
        />
      )}
    </div>
  );
}
