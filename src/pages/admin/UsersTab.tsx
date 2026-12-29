import { useState } from "react";
import {
  adminApi, ROLE_LABELS, roleAtLeast,
  type AdminRole, type AdminUserDetail, type AdminUserSummary, type AdminUserStatus,
} from "../../lib/admin";
import { fa, money } from "../../lib/data";
import { useAsync } from "../../lib/hooks";
import { useStore } from "../../lib/store";
import { Avatar, IcCheck, IcEdit, IcEye, IcLock, IcSearch, IcX, Modal } from "../../lib/ui";
import {
  AdminCard, EmptyBlock, ErrorBlock, Field, LoadingBlock, Pager, Pill, SearchBox,
  fmtDate, fullName, useAction,
} from "./AdminUi";

const ROLE_OPTIONS: AdminRole[] = ["STUDENT", "EDITOR", "ADMIN", "SUPERADMIN"];

function UserDetailModal({
  userId, actorRole, onClose, onChanged,
}: { userId: string; actorRole: AdminRole; onClose: () => void; onChanged: () => void }) {
  const { toast } = useStore();
  const detail = useAsync<AdminUserDetail>(() => adminApi.user(userId), [userId]);
  const [form, setForm] = useState<{ firstName: string; lastName: string; email: string; phone: string; role: AdminRole; status: AdminUserStatus } | null>(null);
  const { busy, run } = useAction((m) => toast(m, "err"));

  const d = detail.data;
  const current = form ?? (d ? {
    firstName: d.firstName ?? "",
    lastName: d.lastName ?? "",
    email: d.email ?? "",
    phone: d.phone ?? "",
    role: d.role,
    status: d.status,
  } : null);

  const canChangeRole = roleAtLeast(actorRole, "SUPERADMIN");

  return (
    <Modal open onClose={onClose} title="جزئیات کاربر" wide>
      {detail.loading && <LoadingBlock />}
      {detail.error && <ErrorBlock message={detail.error} onRetry={detail.reload} />}
      {d && current && (
        <div className="space-y-5">
          <div className="flex items-center gap-3">
            <Avatar name={d.name ?? "کاربر"} className="h-12 w-12 text-sm" />
            <div>
              <p className="font-black text-slate-100">{d.name ?? "بدون نام"}</p>
              <p className="text-xs text-slate-500" dir="ltr">{d.phone ?? d.email ?? "—"}</p>
            </div>
            <div className="mr-auto flex flex-wrap gap-1.5">
              <Pill tone={d.status === "ACTIVE" ? "ok" : "danger"}>{d.status === "ACTIVE" ? "فعال" : "غیرفعال"}</Pill>
              <Pill tone="info">{ROLE_LABELS[d.role]}</Pill>
              {d.totpEnabled && <Pill tone="ok">ورود دومرحله‌ای</Pill>}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="نام">
              <input value={current.firstName} onChange={(e) => setForm({ ...current, firstName: e.target.value })} className="inp" />
            </Field>
            <Field label="نام خانوادگی">
              <input value={current.lastName} onChange={(e) => setForm({ ...current, lastName: e.target.value })} className="inp" />
            </Field>
            <Field label="ایمیل">
              <input value={current.email} onChange={(e) => setForm({ ...current, email: e.target.value })} className="inp" dir="ltr" />
            </Field>
            <Field label="موبایل">
              <input value={current.phone} onChange={(e) => setForm({ ...current, phone: e.target.value })} className="inp" dir="ltr" />
            </Field>
            <Field label="نقش" hint={canChangeRole ? "تغییر نقش، نشست‌های کاربر را باطل می‌کند." : "فقط مدیر ارشد می‌تواند نقش را تغییر دهد."}>
              <select
                value={current.role}
                disabled={!canChangeRole}
                onChange={(e) => setForm({ ...current, role: e.target.value as AdminRole })}
                className="inp cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
              >
                {ROLE_OPTIONS.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
              </select>
            </Field>
            <Field label="وضعیت حساب">
              <select
                value={current.status}
                onChange={(e) => setForm({ ...current, status: e.target.value as AdminUserStatus })}
                className="inp cursor-pointer"
              >
                <option value="ACTIVE">فعال</option>
                <option value="DISABLED">غیرفعال</option>
              </select>
            </Field>
          </div>

          <div className="flex flex-wrap gap-2 border-t border-slate-800 pt-4">
            <button
              disabled={busy}
              onClick={() => run(async () => {
                await adminApi.updateUser(userId, {
                  firstName: current.firstName,
                  lastName: current.lastName,
                  email: current.email,
                  phone: current.phone,
                  ...(canChangeRole ? { role: current.role } : {}),
                  status: current.status,
                });
                toast("اطلاعات کاربر ذخیره شد.");
                detail.reload();
                onChanged();
              })}
              className="btn-saff !py-2 text-sm"
            >
              <IcCheck className="h-4 w-4" /> ذخیرهٔ تغییرات
            </button>
            <button
              disabled={busy}
              onClick={() => run(async () => {
                await adminApi.revokeSessions(userId);
                toast("نشست‌های کاربر باطل شد.", "info");
              })}
              className="btn-ghost !py-2 text-sm"
            >
              <IcLock className="h-4 w-4" /> باطل‌کردن نشست‌ها
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <p className="mb-2 text-xs font-black text-slate-400">ثبت‌نام‌ها ({fa(d.enrollments.length)})</p>
              {d.enrollments.length === 0 ? (
                <p className="rounded-lg bg-ink p-3 text-xs text-slate-500">ثبت‌نامی ندارد.</p>
              ) : (
                <div className="space-y-1.5">
                  {d.enrollments.map((en) => (
                    <div key={en.id} className="flex items-center justify-between gap-2 rounded-lg bg-ink p-2.5 text-xs">
                      <span className="truncate font-bold text-slate-200">{en.course.title}</span>
                      <Pill tone={en.status === "ACTIVE" ? "ok" : en.status === "EXPIRED" ? "warn" : "danger"}>
                        {en.status === "ACTIVE" ? "فعال" : en.status === "EXPIRED" ? "منقضی" : "باطل"}
                      </Pill>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div>
              <p className="mb-2 text-xs font-black text-slate-400">سفارش‌ها ({fa(d.orders.length)})</p>
              {d.orders.length === 0 ? (
                <p className="rounded-lg bg-ink p-3 text-xs text-slate-500">سفارشی ندارد.</p>
              ) : (
                <div className="space-y-1.5">
                  {d.orders.map((o) => (
                    <div key={o.id} className="flex items-center justify-between gap-2 rounded-lg bg-ink p-2.5 text-xs">
                      <span className="truncate font-bold text-slate-200" dir="ltr">{o.orderNumber}</span>
                      <span className="shrink-0 text-saff">{money(o.total)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}

export default function UsersTab({ actorRole }: { actorRole: AdminRole }) {
  const { toast } = useStore();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [role, setRole] = useState("");
  const [status, setStatus] = useState("");
  const [detailId, setDetailId] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  const list = useAsync(
    () => adminApi.users({ page, limit: 15, search: search || undefined, role: role || undefined, status: status || undefined }),
    [page, search, role, status, tick],
  );
  const { busy, run } = useAction((m) => toast(m, "err"));

  const toggleStatus = (u: AdminUserSummary) => {
    void run(async () => {
      await adminApi.updateUser(u.id, { status: u.status === "ACTIVE" ? "DISABLED" : "ACTIVE" });
      toast(u.status === "ACTIVE" ? "حساب کاربر غیرفعال شد." : "حساب کاربر فعال شد.", "info");
      setTick((t) => t + 1);
    });
  };

  return (
    <div className="space-y-4">
      <AdminCard
        title={`مدیریت دانش‌آموزان${list.data ? ` (${fa(list.data.total)})` : ""}`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <SearchBox value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="نام، موبایل یا ایمیل…" />
            <select value={role} onChange={(e) => { setRole(e.target.value); setPage(1); }} className="inp !w-auto !py-2 text-sm">
              <option value="">همهٔ نقش‌ها</option>
              {ROLE_OPTIONS.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
            </select>
            <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="inp !w-auto !py-2 text-sm">
              <option value="">همهٔ وضعیت‌ها</option>
              <option value="ACTIVE">فعال</option>
              <option value="DISABLED">غیرفعال</option>
            </select>
          </div>
        }
      >
        {list.loading && <LoadingBlock />}
        {list.error && <ErrorBlock message={list.error} onRetry={list.reload} />}
        {list.data && list.data.items.length === 0 && <EmptyBlock message="کاربری با این فیلترها پیدا نشد." />}
        {list.data && list.data.items.length > 0 && (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead>
                  <tr className="border-b border-slate-800 text-right text-xs text-slate-500">
                    <th className="p-3 font-bold">کاربر</th>
                    <th className="p-3 font-bold">نقش</th>
                    <th className="p-3 font-bold">ثبت‌نام / سفارش</th>
                    <th className="p-3 font-bold">عضویت</th>
                    <th className="p-3 font-bold">وضعیت</th>
                    <th className="p-3 font-bold">عملیات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {list.data.items.map((u) => (
                    <tr key={u.id} className="transition hover:bg-ink">
                      <td className="p-3">
                        <div className="flex items-center gap-3">
                          <Avatar name={u.name ?? "کاربر"} className="h-9 w-9 text-xs" />
                          <div className="min-w-0">
                            <p className="truncate font-black text-slate-100">{u.name ?? "بدون نام"}</p>
                            <p className="truncate text-[11px] text-slate-500" dir="ltr">{u.phone ?? u.email ?? "—"}</p>
                          </div>
                        </div>
                      </td>
                      <td className="p-3"><Pill tone={u.role === "STUDENT" ? "muted" : "info"}>{ROLE_LABELS[u.role]}</Pill></td>
                      <td className="p-3 text-xs text-slate-400">
                        {fa(u.counts?.enrollments ?? 0)} دوره · {fa(u.counts?.orders ?? 0)} سفارش
                      </td>
                      <td className="p-3 text-xs text-slate-500">{fmtDate(u.createdAt)}</td>
                      <td className="p-3">
                        <Pill tone={u.status === "ACTIVE" ? "ok" : "danger"}>{u.status === "ACTIVE" ? "فعال" : "غیرفعال"}</Pill>
                      </td>
                      <td className="p-3">
                        <div className="flex gap-1.5">
                          <button onClick={() => setDetailId(u.id)} className="rounded-lg border border-slate-700 p-2 text-slate-400 transition hover:border-turq hover:text-turq" title="مشاهده و ویرایش">
                            <IcEye className="h-4 w-4" />
                          </button>
                          <button disabled={busy} onClick={() => toggleStatus(u)} className={`rounded-lg border p-2 transition disabled:opacity-40 ${u.status === "ACTIVE" ? "border-slate-700 text-slate-400 hover:border-coral hover:text-coral" : "border-turq/50 text-turq"}`} title={u.status === "ACTIVE" ? "غیرفعال‌سازی" : "فعال‌سازی"}>
                            {u.status === "ACTIVE" ? <IcX className="h-4 w-4" /> : <IcCheck className="h-4 w-4" />}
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

      {detailId && (
        <UserDetailModal
          userId={detailId}
          actorRole={actorRole}
          onClose={() => setDetailId(null)}
          onChanged={() => setTick((t) => t + 1)}
        />
      )}
    </div>
  );
}
