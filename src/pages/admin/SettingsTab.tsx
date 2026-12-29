import { useState } from "react";
import { adminApi, type AdminSetting } from "../../lib/admin";
import { fa } from "../../lib/data";
import { useAsync } from "../../lib/hooks";
import { useStore } from "../../lib/store";
import { IcCheck, IcPlus, IcTrash, Modal } from "../../lib/ui";
import {
  AdminCard, EmptyBlock, ErrorBlock, Field, LoadingBlock, Pill, fmtDate, useAction,
} from "./AdminUi";

function parseValue(raw: string): unknown {
  const trimmed = raw.trim();
  if (trimmed === "") return "";
  try {
    return JSON.parse(trimmed);
  } catch {
    return raw;
  }
}

function stringifyValue(value: unknown): string {
  if (typeof value === "string") return value;
  return JSON.stringify(value, null, 2);
}

export default function SettingsTab() {
  const { toast } = useStore();
  const [tick, setTick] = useState(0);
  const [edit, setEdit] = useState<{ key: string; value: string; description: string; isNew: boolean } | null>(null);
  const list = useAsync(() => adminApi.settings(), [tick]);
  const { busy, run } = useAction((m) => toast(m, "err"));

  const save = () => {
    if (!edit) return;
    if (!edit.key.trim()) { toast("کلید تنظیمات را وارد کن.", "err"); return; }
    void run(async () => {
      await adminApi.upsertSetting(edit.key.trim(), {
        value: parseValue(edit.value),
        ...(edit.description.trim() ? { description: edit.description.trim() } : {}),
      });
      toast("تنظیمات ذخیره شد.");
      setEdit(null);
      setTick((t) => t + 1);
    });
  };

  const remove = (s: AdminSetting) => {
    if (!window.confirm(`تنظیم «${s.key}» به مقدار پیش‌فرض بازگردد؟`)) return;
    void run(async () => {
      await adminApi.deleteSetting(s.key);
      toast("تنظیم به پیش‌فرض بازگشت.", "info");
      setTick((t) => t + 1);
    });
  };

  return (
    <div className="space-y-4">
      <AdminCard
        title={`تنظیمات سیستم${list.data ? ` (${fa(list.data.length)})` : ""}`}
        action={
          <button onClick={() => setEdit({ key: "", value: "", description: "", isNew: true })} className="btn-saff !py-2 text-sm">
            <IcPlus className="h-4 w-4" /> تنظیم جدید
          </button>
        }
      >
        {list.loading && <LoadingBlock />}
        {list.error && <ErrorBlock message={list.error} onRetry={list.reload} />}
        {list.data && list.data.length === 0 && <EmptyBlock message="تنظیماتی ثبت نشده است." />}
        {list.data && list.data.length > 0 && (
          <div className="space-y-2">
            {list.data.map((s) => (
              <div key={s.key} className="flex flex-wrap items-center gap-3 rounded-lg bg-ink p-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-black text-slate-100" dir="ltr">{s.key}</span>
                    {s.isDefault && <Pill tone="muted">پیش‌فرض</Pill>}
                  </div>
                  <p className="mt-1 truncate text-xs text-slate-400" dir="ltr">{stringifyValue(s.value)}</p>
                  {s.description && <p className="mt-0.5 text-[11px] text-slate-500">{s.description}</p>}
                  {s.updatedAt && (
                    <p className="mt-0.5 text-[10px] text-slate-600">
                      آخرین تغییر: {fmtDate(s.updatedAt)}{s.updatedBy?.name ? ` توسط ${s.updatedBy.name}` : ""}
                    </p>
                  )}
                </div>
                <button
                  onClick={() => setEdit({ key: s.key, value: stringifyValue(s.value), description: s.description ?? "", isNew: false })}
                  className="rounded-lg border border-slate-700 p-2 text-slate-400 transition hover:border-turq hover:text-turq"
                  title="ویرایش"
                >
                  <IcCheck className="h-4 w-4" />
                </button>
                {!s.isDefault && (
                  <button disabled={busy} onClick={() => remove(s)} className="rounded-lg border border-slate-700 p-2 text-slate-400 transition hover:border-coral hover:text-coral disabled:opacity-40" title="بازگردانی">
                    <IcTrash className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </AdminCard>

      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.isNew ? "تنظیم جدید" : "ویرایش تنظیم"}>
        {edit && (
          <div className="space-y-4">
            <Field label="کلید" hint="فقط حروف انگلیسی، عدد، نقطه، خط تیره و زیرخط.">
              <input value={edit.key} disabled={!edit.isNew} onChange={(e) => setEdit({ ...edit, key: e.target.value })} className="inp disabled:opacity-60" dir="ltr" placeholder="site.announcement" />
            </Field>
            <Field label="مقدار" hint="متن ساده یا JSON معتبر (مثلاً true یا 42).">
              <textarea value={edit.value} onChange={(e) => setEdit({ ...edit, value: e.target.value })} rows={4} className="inp resize-y font-mono text-xs" dir="ltr" />
            </Field>
            <Field label="توضیح">
              <input value={edit.description} onChange={(e) => setEdit({ ...edit, description: e.target.value })} className="inp" />
            </Field>
            <button disabled={busy} onClick={save} className="btn-saff w-full justify-center disabled:opacity-40">ذخیره</button>
          </div>
        )}
      </Modal>
    </div>
  );
}
