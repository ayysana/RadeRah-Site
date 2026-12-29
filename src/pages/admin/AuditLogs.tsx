import { useState } from "react";
import { admin, type ApiAuditEntry } from "../../lib/admin";
import { Card, EmptyState, ErrorState, Loading, PageHead, Pagination, Pill, ROLE_FA, SearchInput, Select, Table, Td, fmtDate, useAdminQuery } from "./shared";

export default function AuditLogs() {
  const [action, setAction] = useState("");
  const [userId, setUserId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const q = useAdminQuery(() => admin.auditLogs({ action, userId, from: from || undefined, to: to || undefined, page, limit: 25 }), [action, userId, from, to, page]);
  const actions = useAdminQuery(() => admin.auditActions(), []);

  return (
    <div>
      <PageHead title="گزارش فعالیت" desc="گزارش فقط‌افزودنی از رویدادهای امنیتی و مدیریتی: ورود، تغییر دسترسی، پرداخت، لایسنس و تنظیمات" />
      <Card>
        <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Select
            label="کنش"
            value={action}
            onChange={(v) => { setAction(v); setPage(1); }}
            options={[{ value: "", label: "همهٔ کنش‌ها" }, ...(actions.data?.actions ?? []).map((a) => ({ value: a, label: a }))]}
          />
          <SearchInput value={userId} onChange={(v) => { setUserId(v); setPage(1); }} placeholder="شناسهٔ کاربر…" />
          <label className="block">
            <span className="mb-1.5 block text-xs font-bold text-slate-400">از تاریخ</span>
            <input type="date" className="inp" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-bold text-slate-400">تا تاریخ</span>
            <input type="date" className="inp" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} />
          </label>
        </div>
        {q.loading ? <Loading /> : q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : q.data && q.data.items.length === 0 ? <EmptyState title="رویدادی با این فیلترها پیدا نشد" /> : q.data ? (
          <>
            <Table head={["زمان", "کاربر", "کنش", "موجودیت", "IP", "جزئیات"]}>
              {q.data.items.map((row: ApiAuditEntry) => (
                <tr key={row.id} className="align-top transition hover:bg-slate-800/30">
                  <Td className="whitespace-nowrap text-xs text-slate-400">{fmtDate(row.createdAt)}</Td>
                  <Td>
                    {row.user ? (
                      <>
                        <span className="block font-bold text-slate-100">{row.user.name ?? row.user.email}</span>
                        <span className="block text-[11px] text-slate-500">{ROLE_FA[row.user.role]}</span>
                      </>
                    ) : <span className="text-xs text-slate-500">سیستم / ناشناس</span>}
                  </Td>
                  <Td><code className="rounded-md bg-slate-800 px-2 py-0.5 text-[11px] font-bold text-turq">{row.action}</code></Td>
                  <Td className="text-xs text-slate-400">{row.entityType ? `${row.entityType}${row.entityId ? ` · ${row.entityId.slice(0, 8)}…` : ""}` : "—"}</Td>
                  <Td className="font-mono text-[11px] text-slate-500" dir="ltr">{row.ipAddress ?? "—"}</Td>
                  <Td>
                    {row.metadata ? (
                      <details>
                        <summary className="cursor-pointer text-xs text-slate-400 hover:text-turq">مشاهده</summary>
                        <pre className="mt-1 max-w-md overflow-x-auto rounded-lg bg-slate-900 p-2 text-[10px] leading-5 text-slate-300" dir="ltr">{JSON.stringify(row.metadata, null, 2)}</pre>
                      </details>
                    ) : <span className="text-xs text-slate-600">—</span>}
                  </Td>
                </tr>
              ))}
            </Table>
            <div className="mt-4"><Pagination page={q.data} onChange={setPage} /></div>
          </>
        ) : null}
      </Card>
      <p className="mt-3 text-[11px] text-slate-600">
        <Pill status="ACTIVE" label="نکته" /> گزارش فعالیت فقط‌افزودنی است؛ هیچ‌گونه ویرایش یا حذفی از طریق پنل ممکن نیست.
      </p>
    </div>
  );
}
