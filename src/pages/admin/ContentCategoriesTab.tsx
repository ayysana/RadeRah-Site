import { useState } from "react";
import { adminApi, type AdminContentCategory } from "../../lib/admin";
import { fa } from "../../lib/data";
import { useAsync } from "../../lib/hooks";
import { useStore } from "../../lib/store";
import { IcEdit, IcPlus, IcTrash, Modal } from "../../lib/ui";
import {
  AdminCard, EmptyBlock, ErrorBlock, Field, LoadingBlock, Pill, useAction,
} from "./AdminUi";

interface CatForm {
  id?: string;
  kind: "ARTICLE" | "FILE";
  name: string;
  slug: string;
  description: string;
  order: string;
  isActive: boolean;
}

const KIND_LABELS: Record<"ARTICLE" | "FILE", string> = { ARTICLE: "مقالات", FILE: "فایل‌های آموزشی" };

export default function ContentCategoriesTab() {
  const { toast } = useStore();
  const [tick, setTick] = useState(0);
  const [form, setForm] = useState<CatForm | null>(null);
  const list = useAsync(() => adminApi.contentCategories(), [tick]);
  const { busy, run } = useAction((m) => toast(m, "err"));

  const save = () => {
    if (!form) return;
    if (form.name.trim().length < 2) { toast("نام دسته را بنویس.", "err"); return; }
    void run(async () => {
      const body = {
        name: form.name.trim(),
        ...(form.slug.trim() ? { slug: form.slug.trim() } : {}),
        description: form.description.trim() || undefined,
        order: Number(form.order) || 0,
        isActive: form.isActive,
      };
      if (form.id) await adminApi.updateContentCategory(form.id, body);
      else await adminApi.createContentCategory({ kind: form.kind, ...body });
      toast(form.id ? "دسته ذخیره شد." : "دستهٔ جدید ساخته شد.");
      setForm(null);
      setTick((t) => t + 1);
    });
  };

  const remove = (cat: AdminContentCategory) => {
    if (!window.confirm(`دستهٔ «${cat.name}» حذف شود؟`)) return;
    void run(async () => {
      await adminApi.deleteContentCategory(cat.id);
      toast("دسته حذف شد.", "info");
      setTick((t) => t + 1);
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <button onClick={() => setForm({ kind: "ARTICLE", name: "", slug: "", description: "", order: "0", isActive: true })} className="btn-saff !py-2 text-sm">
          <IcPlus className="h-4 w-4" /> دستهٔ مقاله
        </button>
        <button onClick={() => setForm({ kind: "FILE", name: "", slug: "", description: "", order: "0", isActive: true })} className="btn-turq !py-2 text-sm">
          <IcPlus className="h-4 w-4" /> دستهٔ فایل
        </button>
      </div>

      {list.loading && <LoadingBlock />}
      {list.error && <ErrorBlock message={list.error} onRetry={list.reload} />}
      {list.data && list.data.groups.map((group) => (
        <AdminCard key={group.kind} title={`${KIND_LABELS[group.kind]} (${fa(group.categories.length)})`}>
          {group.categories.length === 0 ? (
            <EmptyBlock message="دسته‌ای ثبت نشده است." />
          ) : (
            <div className="space-y-2">
              {group.categories.map((cat) => (
                <div key={cat.id} className="flex flex-wrap items-center gap-3 rounded-lg bg-ink p-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-black text-slate-100">{cat.name}</p>
                    <p className="text-[11px] text-slate-500" dir="ltr">/{cat.slug}</p>
                  </div>
                  <Pill tone={cat.isActive ? "ok" : "muted"}>{cat.isActive ? "فعال" : "غیرفعال"}</Pill>
                  <button
                    onClick={() => setForm({
                      id: cat.id, kind: group.kind, name: cat.name, slug: cat.slug,
                      description: cat.description ?? "", order: String(cat.order), isActive: cat.isActive,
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
      ))}

      <Modal open={!!form} onClose={() => setForm(null)} title={form?.id ? "ویرایش دسته" : `دستهٔ جدید (${form ? KIND_LABELS[form.kind] : ""})`}>
        {form && (
          <div className="space-y-4">
            <Field label="نام دسته">
              <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="inp" />
            </Field>
            <Field label="نامک (slug)">
              <input value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} className="inp" dir="ltr" />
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
