import { useState } from "react";
import {
  adminApi, ROLE_LABELS, roleAtLeast,
  type AdminRole, type AdminStaffCreated, type AdminUserSummary, type AdminUserStatus,
} from "../../lib/admin";
import { fa } from "../../lib/data";
import { useAsync } from "../../lib/hooks";
import { useStore } from "../../lib/store";
import { Avatar, IcCheck, IcCopy, IcPlus, IcTrash, IcX, Modal } from "../../lib/ui";
import {
  AdminCard, EmptyBlock, ErrorBlock, Field, LoadingBlock, Pager, Pill, SearchBox,
  fmtDate, useAction,
} from "./AdminUi";

const STAFF_ROLES: AdminRole[] = ["EDITOR", "ADMIN", "SUPERADMIN"];

function CredentialsModal({ created, onClose }: { created: AdminStaffCreated; onClose: () => void }) {
  const { toast } = useStore();
  const c = created.credentials;
  const copy = (label: string, value: string) => {
    void navigator.clipboard?.writeText(value).then(
      () => toast(`${label} کپی شد.`),
      () => toast("کپی انجام نشد.", "err"),
    );
  };
  return (
    <Modal open onClose={onClose} title="اعتبارنامهٔ کارمند جدید" wide>
      <div className="space-y-4">
        <div className="rounded-xl border border-saff/40 bg-saff/5 p-4 text-sm leading-7 text-saff">
          این اطلاعات فقط همین یک‌بار نمایش داده می‌شود. آن‌ها را در جای امن ذخیره کن و به کارمند بده.
        </div>
        <div className="space-y-2.5">
          {[
            { label: "ایمیل ورود", value: c.email },
            { label: "رمز عبور", value: c.password },
            { label: "کلید دومرحله‌ای (TOTP)", value: c.totpSecret },
          ].map((row) => (
            <div key={row.label} className="flex items-center justify-between gap-3 rounded-lg bg-ink p-3">
              <div className="min-w-0">
                <p className="text-[11px] font-bold text-slate-500">{row.label}</p>
                <p className="truncate font-mono text-sm text-slate-100" dir="ltr">{row.value}</p>
              </div>
              <button onClick={() => copy(row.label, row.value)} className="shrink-0 rounded-lg border border-slate-700 p-2 text-slate-400 transition hover:border-turq hover:text-turq" title="کپی">
                <IcCopy className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
        <div className="rounded-lg bg-ink p-3">
          <p className="mb-1.5 text-[11px] font-bold text-slate-500">کدهای بازیابی (هرکدام یک‌بار مصرف)</p>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5" dir="ltr">
            {c.recoveryCodes.map((code) => (
              <span key={code} className="rounded bg-slate-800 px-2 py-1 text-center font-mono text-[11px] text-slate-200">{code}</span>
            ))}
          </div>
        </div>
        <p className="text-[11px] text-slate-500" dir="ltr">{c.otpUri}</p>
        <button onClick={onClose} className="btn-saff w-full justify-center">متوجه شدم</button>
      </div>
    </Modal>
  );
}

export default function StaffTab({ actorRole }: { actorRole: AdminRole }) {
  const { toast } = useStore();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [tick, setTick] = useState(0);
  const [createOpen, setCreateOpen] = useState(false);
  const [created, setCreated] = useState<AdminStaffCreated | null>(null);
  const [form, setForm] = useState<{ email: string; firstName: string; lastName: string; role: AdminRole }>({
    email: "", firstName: "", lastName: "", role: "EDITOR",
  });
  const [editTarget, setEditTarget] = useState<AdminUserSummary | null>(null);

  const list = useAsync(
    () => adminApi.staff({ page, limit: 15, search: search || undefined }),
    [page, search, tick],
  );
  const { busy, run } = useAction((m) => toast(m, "err"));
  const isSuper = roleAtLeast(actorRole, "SUPERADMIN");
  const allowedRoles: AdminRole[] = isSuper ? STAFF_ROLES : ["EDITOR"];

  const create = () => {
    void run(async () => {
      const res = await adminApi.createStaff({
        email: form.email.trim(),
        firstName: form.firstName.trim() || undefined,
        lastName: form.lastName.trim() || undefined,
        role: form.role,
      });
      setCreated(res);
      setCreateOpen(false);
      setForm({ email: "", firstName: "", lastName: "", role: "EDITOR" });
      setTick((t) => t + 1);
    });
  };

  const saveEdit = () => {
    if (!editTarget) return;
    void run(async () => {
      await adminApi.updateStaff(editTarget.id, {
        ...(isSuper ? { role: editTarget.role } : {}),
        status: editTarget.status,
        firstName: editTarget.firstName ?? "",
        lastName: editTarget.lastName ?? "",
      });
      toast("کارمند به‌روزرسانی شد.");
      setEditTarget(null);
      setTick((t) => t + 1);
    });
  };

  const remove = (u: AdminUserSummary) => {
    if (!window.confirm(`حساب کارمند «${u.name ?? u.email ?? ""}» حذف شود؟`)) return;
    void run(async () => {
      await adminApi.deleteStaff(u.id);
      toast("کارمند حذف شد.", "info");
      setTick((t) => t + 1);
    });
  };

  return (
    <div className="space-y-4">
      <AdminCard
        title={`کارکنان و نقش‌ها${list.data ? ` (${fa(list.data.total)})` : ""}`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <SearchBox value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="نام یا ایمیل…" />
            <button onClick={() => setCreateOpen(true)} className="btn-saff !py-2 text-sm">
              <IcPlus className="h-4 w-4" /> کارمند جدید
            </button>
          </div>
        }
      >
        {list.loading && <LoadingBlock />}
        {list.error && <ErrorBlock message={list.error} onRetry={list.reload} />}
        {list.data && list.data.items.length === 0 && <EmptyBlock message="کارمندی پیدا نشد." />}
        {list.data && list.data.items.length > 0 && (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="border-b border-slate-800 text-right text-xs text-slate-500">
                    <th className="p-3 font-bold">کارمند</th>
                    <th className="p-3 font-bold">نقش</th>
                    <th className="p-3 font-bold">آخرین ورود</th>
                    <th className="p-3 font-bold">وضعیت</th>
                    <th className="p-3 font-bold">عملیات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {list.data.items.map((u) => (
                    <tr key={u.id} className="transition hover:bg-ink">
                      <td className="p-3">
                        <div className="flex items-center gap-3">
                          <Avatar name={u.name ?? "کارمند"} className="h-9 w-9 text-xs" />
                          <div className="min-w-0">
                            <p className="truncate font-black text-slate-100">{u.name ?? "بدون نام"}</p>
                            <p className="truncate text-[11px] text-slate-500" dir="ltr">{u.email ?? "—"}</p>
                          </div>
                        </div>
                      </td>
                      <td className="p-3"><Pill tone="info">{ROLE_LABELS[u.role]}</Pill></td>
                      <td className="p-3 text-xs text-slate-500">{fmtDate(u.lastLoginAt)}</td>
                      <td className="p-3"><Pill tone={u.status === "ACTIVE" ? "ok" : "danger"}>{u.status === "ACTIVE" ? "فعال" : "غیرفعال"}</Pill></td>
                      <td className="p-3">
                        <div className="flex gap-1.5">
                          <button onClick={() => setEditTarget({ ...u })} className="rounded-lg border border-slate-700 p-2 text-slate-400 transition hover:border-turq hover:text-turq" title="ویرایش">
                            <IcCheck className="h-4 w-4" />
                          </button>
                          {isSuper && (
                            <button disabled={busy} onClick={() => remove(u)} className="rounded-lg border border-slate-700 p-2 text-slate-400 transition hover:border-coral hover:text-coral disabled:opacity-40" title="حذف">
                              <IcTrash className="h-4 w-4" />
                            </button>
                          )}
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

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="کارمند جدید">
        <div className="space-y-4">
          <Field label="ایمیل">
            <input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="inp" dir="ltr" placeholder="name@raderah.ir" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="نام">
              <input value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} className="inp" />
            </Field>
            <Field label="نام خانوادگی">
              <input value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} className="inp" />
            </Field>
          </div>
          <Field label="نقش" hint={isSuper ? undefined : "فقط مدیر ارشد می‌تواند مدیر بسازد."}>
            <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as AdminRole })} className="inp cursor-pointer">
              {allowedRoles.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
            </select>
          </Field>
          <button disabled={busy || !form.email.trim()} onClick={create} className="btn-saff w-full justify-center disabled:opacity-40">
            ساخت حساب و نمایش اعتبارنامه
          </button>
        </div>
      </Modal>

      {created && <CredentialsModal created={created} onClose={() => setCreated(null)} />}

      <Modal open={!!editTarget} onClose={() => setEditTarget(null)} title="ویرایش کارمند">
        {editTarget && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <Field label="نام">
                <input value={editTarget.firstName ?? ""} onChange={(e) => setEditTarget({ ...editTarget, firstName: e.target.value })} className="inp" />
              </Field>
              <Field label="نام خانوادگی">
                <input value={editTarget.lastName ?? ""} onChange={(e) => setEditTarget({ ...editTarget, lastName: e.target.value })} className="inp" />
              </Field>
            </div>
            <Field label="نقش" hint={isSuper ? "تغییر نقش، نشست‌های کارمند را باطل می‌کند." : "فقط مدیر ارشد می‌تواند نقش را تغییر دهد."}>
              <select
                value={editTarget.role}
                disabled={!isSuper}
                onChange={(e) => setEditTarget({ ...editTarget, role: e.target.value as AdminRole })}
                className="inp cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
              >
                {STAFF_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
              </select>
            </Field>
            <Field label="وضعیت">
              <select value={editTarget.status} onChange={(e) => setEditTarget({ ...editTarget, status: e.target.value as AdminUserStatus })} className="inp cursor-pointer">
                <option value="ACTIVE">فعال</option>
                <option value="DISABLED">غیرفعال</option>
              </select>
            </Field>
            <button disabled={busy} onClick={saveEdit} className="btn-saff w-full justify-center">ذخیره</button>
          </div>
        )}
      </Modal>
    </div>
  );
}
