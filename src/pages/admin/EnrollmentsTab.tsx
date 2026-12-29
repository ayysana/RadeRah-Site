import { useState } from "react";
import {
  adminApi, type AdminEnrollment, type AdminEnrollmentStatus,
} from "../../lib/admin";
import { fa } from "../../lib/data";
import { useAsync } from "../../lib/hooks";
import { useStore } from "../../lib/store";
import { IcCheck, IcPlus, IcTrash, Modal } from "../../lib/ui";
import {
  AdminCard, EmptyBlock, ErrorBlock, Field, LoadingBlock, Pager, Pill, useAction, fmtDate, fullName,
} from "./AdminUi";

const STATUS_LABELS: Record<AdminEnrollmentStatus, string> = { ACTIVE: "فعال", EXPIRED: "منقضی", REVOKED: "باطل" };
const STATUS_TONE: Record<AdminEnrollmentStatus, "ok" | "warn" | "danger"> = { ACTIVE: "ok", EXPIRED: "warn", REVOKED: "danger" };

export default function EnrollmentsTab() {
  const { toast } = useStore();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const [tick, setTick] = useState(0);
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState<{ userId: string; courseId: string; status: AdminEnrollmentStatus; expiresAt: string }>({
    userId: "", courseId: "", status: "ACTIVE", expiresAt: "",
  });
  const [editTarget, setEditTarget] = useState<AdminEnrollment | null>(null);

  const list = useAsync(
    () => adminApi.enrollments({ page, limit: 15, status: status || undefined }),
    [page, status, tick],
  );
  const users = useAsync(() => adminApi.users({ limit: 100 }), [tick]);
  const courses = useAsync(() => adminApi.courses({ limit: 100 }), [tick]);
  const { busy, run } = useAction((m) => toast(m, "err"));

  const create = () => {
    if (!form.userId || !form.courseId) { toast("دانش‌آموز و دوره را انتخاب کن.", "err"); return; }
    void run(async () => {
      await adminApi.createEnrollment({
        userId: form.userId,
        courseId: form.courseId,
        status: form.status,
        ...(form.expiresAt ? { expiresAt: new Date(form.expiresAt).toISOString() } : {}),
        source: "ADMIN",
      });
      toast("ثبت‌نام ایجاد شد.");
      setCreateOpen(false);
      setForm({ userId: "", courseId: "", status: "ACTIVE", expiresAt: "" });
      setTick((t) => t + 1);
    });
  };

  const saveEdit = () => {
    if (!editTarget) return;
    void run(async () => {
      await adminApi.updateEnrollment(editTarget.id, {
        status: editTarget.status,
        expiresAt: editTarget.expiresAt ? new Date(editTarget.expiresAt).toISOString() : null,
      });
      toast("ثبت‌نام به‌روزرسانی شد.");
      setEditTarget(null);
      setTick((t) => t + 1);
    });
  };

  const remove = (en: AdminEnrollment) => {
    if (!window.confirm("این ثبت‌نام حذف شود؟")) return;
    void run(async () => {
      await adminApi.deleteEnrollment(en.id);
      toast("ثبت‌نام حذف شد.", "info");
      setTick((t) => t + 1);
    });
  };

  return (
    <div className="space-y-4">
      <AdminCard
        title={`مدیریت ثبت‌نام‌ها${list.data ? ` (${fa(list.data.total)})` : ""}`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="inp !w-auto !py-2 text-sm">
              <option value="">همهٔ وضعیت‌ها</option>
              <option value="ACTIVE">فعال</option>
              <option value="EXPIRED">منقضی</option>
              <option value="REVOKED">باطل</option>
            </select>
            <button onClick={() => setCreateOpen(true)} className="btn-saff !py-2 text-sm">
              <IcPlus className="h-4 w-4" /> ثبت‌نام دستی
            </button>
          </div>
        }
      >
        {list.loading && <LoadingBlock />}
        {list.error && <ErrorBlock message={list.error} onRetry={list.reload} />}
        {list.data && list.data.items.length === 0 && <EmptyBlock message="ثبت‌نامی پیدا نشد." />}
        {list.data && list.data.items.length > 0 && (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead>
                  <tr className="border-b border-slate-800 text-right text-xs text-slate-500">
                    <th className="p-3 font-bold">دانش‌آموز</th>
                    <th className="p-3 font-bold">دوره</th>
                    <th className="p-3 font-bold">منبع</th>
                    <th className="p-3 font-bold">تاریخ</th>
                    <th className="p-3 font-bold">وضعیت</th>
                    <th className="p-3 font-bold">عملیات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {list.data.items.map((en) => (
                    <tr key={en.id} className="transition hover:bg-ink">
                      <td className="p-3">
                        <p className="font-black text-slate-100">{fullName(en.user)}</p>
                        <p className="text-[11px] text-slate-500" dir="ltr">{en.user.phone ?? en.user.email ?? "—"}</p>
                      </td>
                      <td className="p-3 text-slate-300">{en.course.title}</td>
                      <td className="p-3"><Pill tone="muted">{en.source}</Pill></td>
                      <td className="p-3 text-xs text-slate-500">{fmtDate(en.createdAt)}</td>
                      <td className="p-3"><Pill tone={STATUS_TONE[en.status]}>{STATUS_LABELS[en.status]}</Pill></td>
                      <td className="p-3">
                        <div className="flex gap-1.5">
                          <button onClick={() => setEditTarget({ ...en })} className="rounded-lg border border-slate-700 p-2 text-slate-400 transition hover:border-turq hover:text-turq" title="ویرایش">
                            <IcCheck className="h-4 w-4" />
                          </button>
                          <button disabled={busy} onClick={() => remove(en)} className="rounded-lg border border-slate-700 p-2 text-slate-400 transition hover:border-coral hover:text-coral disabled:opacity-40" title="حذف">
                            <IcTrash className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager page={list.data.page} totalPages={list.data.totalPages} total={list.data.total} onChange={setPage} />
          </>
        )}
      </AdminCard>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="ثبت‌نام دستی">
        <div className="space-y-4">
          <Field label="دانش‌آموز">
            <select value={form.userId} onChange={(e) => setForm({ ...form, userId: e.target.value })} className="inp cursor-pointer">
              <option value="">انتخاب کن…</option>
              {(users.data?.items ?? []).map((u) => (
                <option key={u.id} value={u.id}>{u.name ?? "بدون نام"} — {u.phone ?? u.email ?? ""}</option>
              ))}
            </select>
          </Field>
          <Field label="دوره">
            <select value={form.courseId} onChange={(e) => setForm({ ...form, courseId: e.target.value })} className="inp cursor-pointer">
              <option value="">انتخاب کن…</option>
              {(courses.data?.items ?? []).map((c) => (
                <option key={c.id} value={c.id}>{c.title}</option>
              ))}
            </select>
          </Field>
          <Field label="وضعیت">
            <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as AdminEnrollmentStatus })} className="inp cursor-pointer">
              <option value="ACTIVE">فعال</option>
              <option value="EXPIRED">منقضی</option>
              <option value="REVOKED">باطل</option>
            </select>
          </Field>
          <Field label="تاریخ انقضا (اختیاری)">
            <input type="datetime-local" value={form.expiresAt} onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} className="inp" dir="ltr" />
          </Field>
          <button disabled={busy} onClick={create} className="btn-saff w-full justify-center">ایجاد ثبت‌نام</button>
        </div>
      </Modal>

      <Modal open={!!editTarget} onClose={() => setEditTarget(null)} title="ویرایش ثبت‌نام">
        {editTarget && (
          <div className="space-y-4">
            <p className="text-sm text-slate-400">{fullName(editTarget.user)} — {editTarget.course.title}</p>
            <Field label="وضعیت">
              <select value={editTarget.status} onChange={(e) => setEditTarget({ ...editTarget, status: e.target.value as AdminEnrollmentStatus })} className="inp cursor-pointer">
                <option value="ACTIVE">فعال</option>
                <option value="EXPIRED">منقضی</option>
                <option value="REVOKED">باطل</option>
              </select>
            </Field>
            <Field label="تاریخ انقضا">
              <input
                type="datetime-local"
                value={editTarget.expiresAt ? editTarget.expiresAt.slice(0, 16) : ""}
                onChange={(e) => setEditTarget({ ...editTarget, expiresAt: e.target.value })}
                className="inp"
                dir="ltr"
              />
            </Field>
            <button disabled={busy} onClick={saveEdit} className="btn-saff w-full justify-center">ذخیره</button>
          </div>
        )}
      </Modal>
    </div>
  );
}
