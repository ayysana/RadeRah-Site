import { useState } from "react";
import { adminApi } from "../../lib/admin";
import { fa } from "../../lib/data";
import { useAsync } from "../../lib/hooks";
import {
  AdminCard, EmptyBlock, ErrorBlock, LoadingBlock, Pager, Pill, SearchBox, fmtDate,
} from "./AdminUi";

export default function AuditTab() {
  const [page, setPage] = useState(1);
  const [action, setAction] = useState("");
  const list = useAsync(
    () => adminApi.auditLogs({ page, limit: 20, action: action || undefined }),
    [page, action],
  );

  return (
    <AdminCard
      title={`گزارش رویدادها${list.data ? ` (${fa(list.data.total)})` : ""}`}
      action={<SearchBox value={action} onChange={(v) => { setAction(v); setPage(1); }} placeholder="مانند admin.user_updated" />}
    >
      {list.loading && <LoadingBlock />}
      {list.error && <ErrorBlock message={list.error} onRetry={list.reload} />}
      {list.data && list.data.items.length === 0 && <EmptyBlock message="رویدادی ثبت نشده است." />}
      {list.data && list.data.items.length > 0 && (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                <tr className="border-b border-slate-800 text-right text-xs text-slate-500">
                  <th className="p-3 font-bold">رویداد</th>
                  <th className="p-3 font-bold">کاربر</th>
                  <th className="p-3 font-bold">موجودیت</th>
                  <th className="p-3 font-bold">IP</th>
                  <th className="p-3 font-bold">زمان</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {list.data.items.map((log) => (
                  <tr key={log.id} className="transition hover:bg-ink">
                    <td className="p-3">
                      <span className="font-mono text-xs font-bold text-slate-200" dir="ltr">{log.action}</span>
                    </td>
                    <td className="p-3">
                      <p className="text-xs font-bold text-slate-300">{log.user ? (log.user.name ?? log.user.email ?? log.user.phone ?? "—") : "سیستم"}</p>
                      {log.user?.role && <Pill tone="muted">{log.user.role}</Pill>}
                    </td>
                    <td className="p-3 text-xs text-slate-500" dir="ltr">
                      {log.entityType ? `${log.entityType}${log.entityId ? `:${log.entityId.slice(0, 8)}` : ""}` : "—"}
                    </td>
                    <td className="p-3 font-mono text-[11px] text-slate-500" dir="ltr">{log.ipAddress ?? "—"}</td>
                    <td className="p-3 text-xs text-slate-500">{fmtDate(log.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={list.data.page} totalPages={list.data.totalPages} total={list.data.total} onChange={setPage} />
        </>
      )}
    </AdminCard>
  );
}
