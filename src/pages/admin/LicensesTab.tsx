import { useState } from "react";
import {
  adminApi, type AdminLicense,
} from "../../lib/admin";
import { fa } from "../../lib/data";
import { useAsync } from "../../lib/hooks";
import { useStore } from "../../lib/store";
import { IcFilm, IcLock, IcShield } from "../../lib/ui";
import {
  AdminCard, EmptyBlock, ErrorBlock, LoadingBlock, Pager, Pill, SearchBox,
  fmtDate, fullName, useAction,
} from "./AdminUi";

const STATUS: Record<string, { label: string; tone: "ok" | "warn" | "danger" | "muted" }> = {
  ACTIVE: { label: "فعال", tone: "ok" },
  EXPIRED: { label: "منقضی", tone: "warn" },
  REVOKED: { label: "باطل", tone: "danger" },
  FAILED: { label: "ناموفق", tone: "danger" },
};

export default function LicensesTab() {
  const { toast } = useStore();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [tick, setTick] = useState(0);
  const { busy, run } = useAction((m) => toast(m, "err"));

  const statusInfo = useAsync(() => adminApi.spotplayerStatus(), [tick]);
  const list = useAsync(
    () => adminApi.licenses({ page, limit: 12, search: search || undefined, status: status || undefined }),
    [page, search, status, tick],
  );

  const revoke = (lic: AdminLicense) => {
    if (!window.confirm("این لایسنس ویدیو باطل شود؟")) return;
    void run(async () => {
      await adminApi.revokeLicense(lic.id);
      toast("لایسنس باطل شد.", "info");
      setTick((t) => t + 1);
    });
  };

  const recheck = (lic: AdminLicense) => {
    void run(async () => {
      await adminApi.recheckLicense(lic.id);
      toast("وضعیت لایسنس بازبینی شد.");
      setTick((t) => t + 1);
    });
  };

  const st = statusInfo.data;

  return (
    <div className="space-y-4">
      <AdminCard title={<span className="flex items-center gap-2"><IcShield className="h-5 w-5 text-turq" /> وضعیت اتصال اسپات‌پلیر</span>}>
        {statusInfo.loading && <LoadingBlock />}
        {statusInfo.error && <ErrorBlock message={statusInfo.error} onRetry={statusInfo.reload} />}
        {st && (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg bg-ink p-3">
              <p className="text-[11px] font-bold text-slate-500">فعال‌سازی</p>
              <Pill tone={st.enabled ? "ok" : "warn"}>{st.enabled ? "فعال" : "غیرفعال"}</Pill>
            </div>
            <div className="rounded-lg bg-ink p-3">
              <p className="text-[11px] font-bold text-slate-500">پیکربندی اعتبارنامه</p>
              <Pill tone={st.configured ? "ok" : "danger"}>{st.configured ? "کامل" : "ناقص"}</Pill>
            </div>
            <div className="rounded-lg bg-ink p-3">
              <p className="text-[11px] font-bold text-slate-500">محدودیت دستگاه</p>
              <p className="mt-1 text-sm font-black text-slate-200">{fa(st.deviceLimit)} دستگاه · وب {fa(st.webDeviceLimit)}</p>
            </div>
            <div className="rounded-lg bg-ink p-3">
              <p className="text-[11px] font-bold text-slate-500">مدت اعتبار لایسنس</p>
              <p className="mt-1 text-sm font-black text-slate-200">{fa(st.licenseDays)} روز</p>
            </div>
          </div>
        )}
        {st && !st.configured && (
          <p className="mt-3 rounded-lg border border-saff/40 bg-saff/5 p-3 text-xs leading-6 text-saff">
            اعتبارنامهٔ اسپات‌پلیر هنوز تنظیم نشده است. برای فعال‌سازی، کلیدهای <span dir="ltr">SPOTPLAYER_API_KEY</span> و{" "}
            <span dir="ltr">SPOTPLAYER_API_SECRET</span> را در محیط سرور قرار بده.
          </p>
        )}
      </AdminCard>

      <AdminCard
        title={`لایسنس‌های ویدیو${list.data ? ` (${fa(list.data.total)})` : ""}`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <SearchBox value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="دانش‌آموز یا دوره…" />
            <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="inp !w-auto !py-2 text-sm">
              <option value="">همهٔ وضعیت‌ها</option>
              {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </div>
        }
      >
        {list.loading && <LoadingBlock />}
        {list.error && <ErrorBlock message={list.error} onRetry={list.reload} />}
        {list.data && list.data.items.length === 0 && <EmptyBlock message="لایسنسی ثبت نشده است." />}
        {list.data && list.data.items.length > 0 && (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead>
                  <tr className="border-b border-slate-800 text-right text-xs text-slate-500">
                    <th className="p-3 font-bold">دانش‌آموز</th>
                    <th className="p-3 font-bold">دوره</th>
                    <th className="p-3 font-bold">انقضا</th>
                    <th className="p-3 font-bold">وضعیت</th>
                    <th className="p-3 font-bold">عملیات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {list.data.items.map((lic) => (
                    <tr key={lic.id} className="transition hover:bg-ink">
                      <td className="p-3">
                        <p className="font-black text-slate-100">{lic.user ? fullName(lic.user) : "—"}</p>
                        <p className="text-[11px] text-slate-500" dir="ltr">{lic.user?.phone ?? lic.user?.email ?? "—"}</p>
                      </td>
                      <td className="p-3 text-slate-300">{lic.course?.title ?? "—"}</td>
                      <td className="p-3 text-xs text-slate-500">{fmtDate(lic.expiresAt)}</td>
                      <td className="p-3">
                        <Pill tone={STATUS[lic.status]?.tone ?? "muted"}>{STATUS[lic.status]?.label ?? lic.status}</Pill>
                        {lic.errorMessage && <p className="mt-1 max-w-52 truncate text-[10px] text-coral" title={lic.errorMessage}>{lic.errorMessage}</p>}
                      </td>
                      <td className="p-3">
                        <div className="flex gap-1.5">
                          <button disabled={busy} onClick={() => recheck(lic)} className="rounded-lg border border-slate-700 p-2 text-slate-400 transition hover:border-turq hover:text-turq disabled:opacity-40" title="بازبینی">
                            <IcFilm className="h-4 w-4" />
                          </button>
                          {lic.status === "ACTIVE" && (
                            <button disabled={busy} onClick={() => revoke(lic)} className="rounded-lg border border-slate-700 p-2 text-slate-400 transition hover:border-coral hover:text-coral disabled:opacity-40" title="ابطال">
                              <IcLock className="h-4 w-4" />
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
    </div>
  );
}
