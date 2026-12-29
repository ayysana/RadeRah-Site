import { useState } from "react";
import { adminApi, type AdminReview } from "../../lib/admin";
import { fa } from "../../lib/data";
import { useAsync } from "../../lib/hooks";
import { useStore } from "../../lib/store";
import { Avatar, Stars } from "../../lib/ui";
import {
  AdminCard, EmptyBlock, ErrorBlock, LoadingBlock, Pager, Pill, fmtDate, fullName, useAction,
} from "./AdminUi";

export default function ReviewsTab() {
  const { toast } = useStore();
  const [page, setPage] = useState(1);
  const [tick, setTick] = useState(0);
  const list = useAsync(() => adminApi.reviews({ page, limit: 15 }), [page, tick]);
  const { busy, run } = useAction((m) => toast(m, "err"));

  const moderate = (r: AdminReview) => {
    void run(async () => {
      await adminApi.moderateReview(r.id, !r.approved);
      toast(r.approved ? "تأیید نظر لغو شد." : "نظر تأیید و منتشر شد.");
      setTick((t) => t + 1);
    });
  };

  return (
    <AdminCard title={`مدیریت نظرات${list.data ? ` (${fa(list.data.total)})` : ""}`}>
      {list.loading && <LoadingBlock />}
      {list.error && <ErrorBlock message={list.error} onRetry={list.reload} />}
      {list.data && list.data.items.length === 0 && <EmptyBlock message="نظری ثبت نشده است." />}
      {list.data && list.data.items.length > 0 && (
        <>
          <div className="space-y-3">
            {list.data.items.map((r) => (
              <div key={r.id} className={`rounded-xl border p-4 ${r.approved ? "border-slate-800 bg-ink" : "border-saff/40 bg-saff/5"}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <Avatar name={fullName(r.user)} className="h-9 w-9 text-xs" />
                    <div>
                      <p className="text-sm font-black text-slate-100">
                        {fullName(r.user)}
                        <span className="mr-1 text-[11px] font-normal text-slate-500">→ {r.course.title}</span>
                      </p>
                      <p className="text-[11px] text-slate-600">{fmtDate(r.createdAt)}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Stars value={r.rating} size="w-3.5 h-3.5" />
                    <Pill tone={r.approved ? "ok" : "warn"}>{r.approved ? "منتشرشده" : "در انتظار تأیید"}</Pill>
                    <button
                      disabled={busy}
                      onClick={() => moderate(r)}
                      className={`cursor-pointer rounded-lg border px-3 py-1.5 text-[11px] font-black transition disabled:opacity-40 ${
                        r.approved ? "border-slate-600 text-slate-400 hover:border-saff hover:text-saff" : "border-turq/50 bg-turq/10 text-turq"
                      }`}
                    >
                      {r.approved ? "لغو تأیید" : "تأیید و انتشار"}
                    </button>
                  </div>
                </div>
                <p className="mt-3 text-sm leading-7 text-slate-400">{r.comment}</p>
              </div>
            ))}
          </div>
          <Pager page={list.data.page} totalPages={list.data.totalPages} total={list.data.total} onChange={setPage} />
        </>
      )}
    </AdminCard>
  );
}
