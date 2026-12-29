import { useState } from "react";
import { admin, type ApiLicense, type ApiSpotplayerStatus } from "../../lib/admin";
import {
  Card, EmptyState, ErrorState, Loading, PageHead, Pagination, Pill, SearchInput, Select, Table, Td,
  fmtDate, useAdminAction, useAdminQuery,
} from "./shared";

export default function Licenses() {
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const { busy, run } = useAdminAction();
  const q = useAdminQuery(() => admin.licenses({ status, search, page, limit: 20 }), [status, search, page]);
  const s = useAdminQuery<ApiSpotplayerStatus>(() => admin.spotplayerStatus(), []);

  const revoke = async (row: ApiLicense) => {
    if (!window.confirm("لایسنس این دانشجو لغو می‌شود و ویدیوها در همهٔ دستگاه‌های اسپات‌پلیر او متوقف می‌شوند. مطمئنی؟")) return;
    const result = await run(() => admin.revokeLicense(row.id), "لایسنس لغو شد.");
    if (result) q.setData((prev) => prev && { ...prev, items: prev.items.map((i) => (i.id === row.id ? { ...i, ...result } : i)) });
  };
  const recheck = async (row: ApiLicense) => {
    const result = await run(() => admin.recheckLicense(row.id), "وضعیت لایسنس بررسی شد.");
    if (result) q.setData((prev) => prev && { ...prev, items: prev.items.map((i) => (i.id === row.id ? { ...i, ...result } : i)) });
  };

  return (
    <div>
      <PageHead title="لایسنس‌های ویدیو (اسپات‌پلیر)" desc="برای هر دانشجو و هر دوره یک لایسنس اختصاصی با واترمارک شمارهٔ موبایل صادر می‌شود. کلید لایسنس رمزگذاری‌شده نگهداری می‌شود و هرگز در این فهرست نمایش داده نمی‌شود." />
      {s.data && (
        <Card className="mb-4">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
            <span>اتصال اسپات‌پلیر: {s.data.configured ? <span className="font-bold text-turq">فعال</span> : <span className="font-bold text-saff">پیکربندی نشده</span>}</span>
            <span> دستگاه‌ها: <span className="font-bold text-slate-100">{s.data.deviceLimit}</span></span>
            <span> وب: <span className="font-bold text-slate-100">{s.data.webDeviceLimit}</span></span>
            <span> اعتبار لایسنس: <span className="font-bold text-slate-100">{s.data.licenseDays ? `${s.data.licenseDays} روز` : "بدون انقضا"}</span></span>
          </div>
          {!s.data.configured && <p className="mt-2 text-xs leading-6 text-slate-500">برای فعال‌سازی، SPOTPLAYER_ENABLED=true و SPOTPLAYER_API_KEY را در محیط API تنظیم کن (راهنما: docs/spotplayer.md).</p>}
        </Card>
      )}
      <Card>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <SearchInput value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="نام، موبایل یا عنوان دوره…" />
          <Select label="وضعیت" value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={[{ value: "", label: "همهٔ وضعیت‌ها" }, { value: "ACTIVE", label: "فعال" }, { value: "EXPIRED", label: "منقضی" }, { value: "REVOKED", label: "لغوشده" }, { value: "FAILED", label: "ناموفق" }]} />
        </div>
        {q.loading ? <Loading /> : q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : q.data && q.data.items.length === 0 ? (
          <EmptyState title="لایسنسی صادر نشده است" hint="لایسنس هنگام اولین تماشای ویدیو توسط دانشجو به‌طور خودکار صادر می‌شود." />
        ) : q.data ? (
          <>
            <Table head={["دانشجو", "دوره", "شناسهٔ اسپات‌پلیر", "وضعیت", "انقضا", "صدور", "آخرین بررسی", "عملیات"]}>
              {q.data.items.map((row) => (
                <tr key={row.id} className="transition hover:bg-slate-800/30">
                  <Td>
                    <span className="font-bold text-slate-100">{[row.user?.firstName, row.user?.lastName].filter(Boolean).join(" ") || "—"}</span>
                    <span className="block text-[11px] text-slate-500" dir="ltr">{row.user?.phone ?? row.user?.email}</span>
                  </Td>
                  <Td className="text-slate-200">{row.course?.title ?? "—"}</Td>
                  <Td className="font-mono text-[11px] text-slate-500" dir="ltr">{row.spotplayerCourseId}<span className="block">{row.spotplayerLicenseId ?? "—"}</span></Td>
                  <Td>
                    <Pill status={row.status} />
                    {row.errorMessage && <span className="mt-1 block max-w-[220px] rounded-md bg-coral/10 px-1.5 py-0.5 text-[10px] text-coral" title={row.errorMessage}>{row.errorMessage}</span>}
                  </Td>
                  <Td className="text-xs text-slate-400">{row.expiresAt ? fmtDate(row.expiresAt) : "بدون انقضا"}</Td>
                  <Td className="text-xs text-slate-400">{fmtDate(row.createdAt)}</Td>
                  <Td className="text-xs text-slate-400">{fmtDate(row.lastCheckedAt)}</Td>
                  <Td>
                    <div className="flex flex-wrap gap-1.5">
                      {row.status === "ACTIVE" && <button disabled={busy} onClick={() => revoke(row)} className="rounded-lg border border-coral/40 px-2.5 py-1 text-xs text-coral hover:bg-coral/10">لغو لایسنس</button>}
                      {row.status !== "REVOKED" && <button disabled={busy} onClick={() => recheck(row)} className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs hover:border-turq hover:text-turq">بررسی مجدد</button>}
                    </div>
                  </Td>
                </tr>
              ))}
            </Table>
            <div className="mt-4"><Pagination page={q.data} onChange={setPage} /></div>
          </>
        ) : null}
      </Card>
    </div>
  );
}
