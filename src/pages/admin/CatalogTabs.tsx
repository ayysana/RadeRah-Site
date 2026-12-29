import { useState } from "react";
import {
  adminApi, type AdminCategory, type AdminInstructor,
} from "../../lib/admin";
import { fa } from "../../lib/data";
import { useAsync } from "../../lib/hooks";
import { useStore } from "../../lib/store";
import { IcEdit, IcPlus, IcTrash, Modal } from "../../lib/ui";
import {
  AdminCard, EmptyBlock, ErrorBlock, Field, LoadingBlock, Pill, useAction,
} from "./AdminUi";

interface CategoryForm {
  id?: string;
  name: string;
  slug: string;
  description: string;
  parentId: string;
  order: string;
  isActive: boolean;
}

const emptyCategory = (parentId = ""): CategoryForm => ({
  name: "", slug: "", description: "", parentId, order: "0", isActive: true,
});

function flatten(list: AdminCategory[], depth = 0): Array<{ cat: AdminCategory; depth: number }> {
  return list.flatMap((cat) => [{ cat, depth }, ...flatten(cat.children ?? [], depth + 1)]);
}

export function CategoriesTab() {
  const { toast } = useStore();
  const [tick, setTick] = useState(0);
  const [form, setForm] = useState<CategoryForm | null>(null);
  const list = useAsync(() => adminApi.categories(), [tick]);
  const { busy, run } = useAction((m) => toast(m, "err"));

  const rows = list.data ? flatten(list.data.categories) : [];

  const save = () => {
    if (!form) return;
    if (form.name.trim().length < 2) { toast("نام دسته را بنویس.", "err"); return; }
    void run(async () => {
      const body = {
        name: form.name.trim(),
        ...(form.slug.trim() ? { slug: form.slug.trim() } : {}),
        description: form.description.trim() || undefined,
        parentId: form.parentId || null,
        order: Number(form.order) || 0,
        isActive: form.isActive,
      };
      if (form.id) await adminApi.updateCategory(form.id, body);
      else await adminApi.createCategory(body);
      toast(form.id ? "دسته ذخیره شد." : "دستهٔ جدید ساخته شد.");
      setForm(null);
      setTick((t) => t + 1);
    });
  };

  const remove = (cat: AdminCategory) => {
    if (!window.confirm(`دستهٔ «${cat.name}» حذف شود؟`)) return;
    void run(async () => {
      await adminApi.deleteCategory(cat.id);
      toast("دسته حذف شد.", "info");
      setTick((t) => t + 1);
    });
  };

  return (
    <div className="space-y-4">
      <AdminCard
        title={`دسته‌بندی دوره‌ها${list.data ? ` (${fa(rows.length)})` : ""}`}
        action={
          <button onClick={() => setForm(emptyCategory())} className="btn-saff !py-2 text-sm">
            <IcPlus className="h-4 w-4" /> دستهٔ جدید
          </button>
        }
      >
        {list.loading && <LoadingBlock />}
        {list.error && <ErrorBlock message={list.error} onRetry={list.reload} />}
        {list.data && rows.length === 0 && <EmptyBlock message="دسته‌ای ثبت نشده است." />}
        {rows.length > 0 && (
          <div className="space-y-2">
            {rows.map(({ cat, depth }) => (
              <div key={cat.id} className="flex flex-wrap items-center gap-3 rounded-lg bg-ink p-3" style={{ marginRight: depth * 20 }}>
                <div className="min-w-0 flex-1">
                  <p className="font-black text-slate-100">{cat.name}</p>
                  <p className="text-[11px] text-slate-500" dir="ltr">/{cat.slug} · {fa(cat.courseCount)} دوره</p>
                </div>
                <Pill tone={cat.isActive ? "ok" : "muted"}>{cat.isActive ? "فعال" : "غیرفعال"}</Pill>
                <button onClick={() => setForm({ ...emptyCategory(cat.id), name: "", order: "0" })} className="rounded-lg border border-slate-700 p-2 text-slate-400 transition hover:border-turq hover:text-turq" title="زیردسته">
                  <IcPlus className="h-4 w-4" />
                </button>
                <button
                  onClick={() => setForm({
                    id: cat.id, name: cat.name, slug: cat.slug, description: cat.description ?? "",
                    parentId: cat.parentId ?? "", order: String(cat.order), isActive: cat.isActive,
                  })}
                  className="rounded-lg border border-slate-700 p-2 text-slate-400 transition hover:border-turq hover:text-turq"
                  title="ویرایش"
                >
                  <IcEdit className="h-4 w-4" />
                </button>
                <button disabled={busy} onClick={() => remove(cat)} className="rounded-lg border border-slate-700 p-2 text-slate-400 transition hover:border-coral hover:text-coral disabled:opacity-40" title="حذف">
                  <IcTrash className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </AdminCard>

      <Modal open={!!form} onClose={() => setForm(null)} title={form?.id ? "ویرایش دسته" : "دستهٔ جدید"}>
        {form && (
          <div className="space-y-4">
            <Field label="نام دسته">
              <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="inp" />
            </Field>
            <Field label="نامک (slug)">
              <input value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} className="inp" dir="ltr" />
            </Field>
            <Field label="دستهٔ والد">
              <select value={form.parentId} onChange={(e) => setForm({ ...form, parentId: e.target.value })} className="inp cursor-pointer">
                <option value="">بدون والد (سطح اول)</option>
                {rows.filter(({ cat }) => cat.id !== form.id).map(({ cat, depth }) => (
                  <option key={cat.id} value={cat.id}>{"— ".repeat(depth)}{cat.name}</option>
                ))}
              </select>
            </Field>
            <Field label="توضیح">
              <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={2} className="inp resize-none" />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="ترتیب">
                <input value={form.order} onChange={(e) => setForm({ ...form, order: e.target.value })} className="inp" dir="ltr" inputMode="numeric" />
              </Field>
              <label className="flex items-end gap-2 pb-2 text-sm font-bold text-slate-300">
                <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} className="h-4 w-4 accent-amber-400" />
                فعال
              </label>
            </div>
            <button disabled={busy} onClick={save} className="btn-saff w-full justify-center">ذخیره</button>
          </div>
        )}
      </Modal>
    </div>
  );
}

interface InstructorForm {
  id?: string;
  name: string;
  bio: string;
  avatarUrl: string;
}

export function InstructorsTab() {
  const { toast } = useStore();
  const [tick, setTick] = useState(0);
  const [form, setForm] = useState<InstructorForm | null>(null);
  const list = useAsync(() => adminApi.instructors(), [tick]);
  const { busy, run } = useAction((m) => toast(m, "err"));

  const save = () => {
    if (!form) return;
    if (form.name.trim().length < 2) { toast("نام مدرس را بنویس.", "err"); return; }
    void run(async () => {
      const body = {
        name: form.name.trim(),
        bio: form.bio.trim() || undefined,
        avatarUrl: form.avatarUrl.trim() || undefined,
      };
      if (form.id) await adminApi.updateInstructor(form.id, body);
      else await adminApi.createInstructor(body);
      toast(form.id ? "مدرس ذخیره شد." : "مدرس جدید اضافه شد.");
      setForm(null);
      setTick((t) => t + 1);
    });
  };

  const remove = (i: AdminInstructor) => {
    if (!window.confirm(`مدرس «${i.name}» حذف شود؟`)) return;
    void run(async () => {
      await adminApi.deleteInstructor(i.id);
      toast("مدرس حذف شد.", "info");
      setTick((t) => t + 1);
    });
  };

  return (
    <div className="space-y-4">
      <AdminCard
        title={`مدرسان${list.data ? ` (${fa(list.data.length)})` : ""}`}
        action={
          <button onClick={() => setForm({ name: "", bio: "", avatarUrl: "" })} className="btn-saff !py-2 text-sm">
            <IcPlus className="h-4 w-4" /> مدرس جدید
          </button>
        }
      >
        {list.loading && <LoadingBlock />}
        {list.error && <ErrorBlock message={list.error} onRetry={list.reload} />}
        {list.data && list.data.length === 0 && <EmptyBlock message="مدرسی ثبت نشده است." />}
        {list.data && list.data.length > 0 && (
          <div className="space-y-2">
            {list.data.map((i) => (
              <div key={i.id} className="flex flex-wrap items-center gap-3 rounded-lg bg-ink p-3">
                <div className="min-w-0 flex-1">
                  <p className="font-black text-slate-100">{i.name}</p>
                  <p className="truncate text-[11px] text-slate-500">{i.bio ?? "—"}</p>
                </div>
                <Pill tone="muted">{fa(i._count?.courses ?? 0)} دوره</Pill>
                <button onClick={() => setForm({ id: i.id, name: i.name, bio: i.bio ?? "", avatarUrl: i.avatarUrl ?? "" })} className="rounded-lg border border-slate-700 p-2 text-slate-400 transition hover:border-turq hover:text-turq" title="ویرایش">
                  <IcEdit className="h-4 w-4" />
                </button>
                <button disabled={busy} onClick={() => remove(i)} className="rounded-lg border border-slate-700 p-2 text-slate-400 transition hover:border-coral hover:text-coral disabled:opacity-40" title="حذف">
                  <IcTrash className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </AdminCard>

      <Modal open={!!form} onClose={() => setForm(null)} title={form?.id ? "ویرایش مدرس" : "مدرس جدید"}>
        {form && (
          <div className="space-y-4">
            <Field label="نام مدرس">
              <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="inp" />
            </Field>
            <Field label="معرفی">
              <textarea value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} rows={3} className="inp resize-none" />
            </Field>
            <Field label="نشانی تصویر">
              <input value={form.avatarUrl} onChange={(e) => setForm({ ...form, avatarUrl: e.target.value })} className="inp" dir="ltr" />
            </Field>
            <button disabled={busy} onClick={save} className="btn-saff w-full justify-center">ذخیره</button>
          </div>
        )}
      </Modal>
    </div>
  );
}
