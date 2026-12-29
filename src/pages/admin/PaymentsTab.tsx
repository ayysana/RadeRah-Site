import { useState } from "react";
import {
  adminApi,
  type AdminOrder, type AdminPayment, type PaymentReports,
} from "../../lib/admin";
import { fa, money, num } from "../../lib/data";
import { useAsync } from "../../lib/hooks";
import { useStore } from "../../lib/store";
import { IcCard, IcEye, IcTrend, Modal } from "../../lib/ui";
import {
  AdminCard, EmptyBlock, ErrorBlock, Field, LoadingBlock, Pager, Pill, SearchBox,
  fmtDate, fullName, useAction,
} from "./AdminUi";

const ORDER_STATUS: Record<string, { label: string; tone: "ok" | "warn" | "danger" | "info" | "muted" }> = {
  PENDING: { label: "در انتظار", tone: "warn" },
  PAID: { label: "پرداخت‌شده", tone: "ok" },
  FAILED: { label: "ناموفق", tone: "danger" },
  CANCELED: { label: "لغوشده", tone: "muted" },
  REFUNDED: { label: "بازگشت‌شده", tone: "info" },
};
const PAY_STATUS: Record<string, { label: string; tone: "ok" | "warn" | "danger" | "info" | "muted" }> = {
  INITIATED: { label: "آغازشده", tone: "warn" },
  VERIFIED: { label: "تأییدشده", tone: "ok" },
  FAILED: { label: "ناموفق", tone: "danger" },
  REFUNDED: { label: "بازگشت‌شده", tone: "info" },
  CANCELED: { label: "لغوشده", tone: "muted" },
};

function OrdersPanel() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [detailId, setDetailId] = useState<string | null>(null);
  const list = useAsync(
    () => adminApi.orders({ page, limit: 12, search: search || undefined, status: status || undefined }),
    [page, search, status],
  );

  return (
    <>
      <AdminCard
        title={`سفارش‌ها${list.data ? ` (${fa(list.data.total)})` : ""}`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <SearchBox value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="شماره سفارش، نام یا موبایل…" />
            <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="inp !w-auto !py-2 text-sm">
              <option value="">همهٔ وضعیت‌ها</option>
              {Object.entries(ORDER_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </div>
        }
      >
        {list.loading && <LoadingBlock />}
        {list.error && <ErrorBlock message={list.error} onRetry={list.reload} />}
        {list.data && list.data.items.length === 0 && <EmptyBlock message="سفارشی پیدا نشد." />}
        {list.data && list.data.items.length > 0 && (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead>
                  <tr className="border-b border-slate-800 text-right text-xs text-slate-500">
                    <th className="p-3 font-bold">شماره</th>
                    <th className="p-3 font-bold">خریدار</th>
                    <th className="p-3 font-bold">مبلغ</th>
                    <th className="p-3 font-bold">تاریخ</th>
                    <th className="p-3 font-bold">وضعیت</th>
                    <th className="p-3 font-bold" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {list.data.items.map((o) => (
                    <tr key={o.id} className="transition hover:bg-ink">
                      <td className="p-3 font-mono text-xs text-slate-200" dir="ltr">{o.orderNumber}</td>
                      <td className="p-3">
                        <p className="font-bold text-slate-200">{o.user ? fullName(o.user) : "—"}</p>
                        <p className="text-[11px] text-slate-500" dir="ltr">{o.user?.phone ?? o.user?.email ?? "—"}</p>
                      </td>
                      <td className="p-3 font-bold text-saff">{money(o.total)}</td>
                      <td className="p-3 text-xs text-slate-500">{fmtDate(o.createdAt)}</td>
                      <td className="p-3"><Pill tone={ORDER_STATUS[o.status]?.tone ?? "muted"}>{ORDER_STATUS[o.status]?.label ?? o.status}</Pill></td>
                      <td className="p-3">
                        <button onClick={() => setDetailId(o.id)} className="rounded-lg border border-slate-700 p-2 text-slate-400 transition hover:border-turq hover:text-turq" title="جزئیات">
                          <IcEye className="h-4 w-4" />
                        </button>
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
      {detailId && <OrderDetailModal orderId={detailId} onClose={() => setDetailId(null)} />}
    </>
  );
}

function OrderDetailModal({ orderId, onClose }: { orderId: string; onClose: () => void }) {
  const detail = useAsync<AdminOrder>(() => adminApi.order(orderId), [orderId]);
  const o = detail.data;
  return (
    <Modal open onClose={onClose} title="جزئیات سفارش" wide>
      {detail.loading && <LoadingBlock />}
      {detail.error && <ErrorBlock message={detail.error} onRetry={detail.reload} />}
      {o && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-mono text-sm text-slate-100" dir="ltr">{o.orderNumber}</p>
            <Pill tone={ORDER_STATUS[o.status]?.tone ?? "muted"}>{ORDER_STATUS[o.status]?.label ?? o.status}</Pill>
          </div>
          <div className="grid gap-2 text-xs text-slate-400 sm:grid-cols-2">
            <p>خریدار: <span className="font-bold text-slate-200">{o.user ? fullName(o.user) : "—"}</span></p>
            <p dir="ltr">{o.user?.phone ?? o.user?.email ?? "—"}</p>
            <p>مبلغ کل: <span className="font-bold text-saff">{money(o.total)}</span></p>
            <p>تاریخ ثبت: {fmtDate(o.createdAt)}</p>
          </div>
          <div>
            <p className="mb-2 text-xs font-black text-slate-400">اقلام ({fa(o.items.length)})</p>
            <div className="space-y-1.5">
              {o.items.map((item) => (
                <div key={item.id} className="flex items-center justify-between rounded-lg bg-ink p-2.5 text-xs">
                  <span className="font-bold text-slate-200">{item.title}</span>
                  <span className="text-saff">{money(item.unitPrice)}</span>
                </div>
              ))}
            </div>
          </div>
          <div>
            <p className="mb-2 text-xs font-black text-slate-400">پرداخت‌ها ({fa(o.payments.length)})</p>
            {o.payments.length === 0 ? (
              <p className="rounded-lg bg-ink p-3 text-xs text-slate-500">پرداختی ثبت نشده است.</p>
            ) : (
              <div className="space-y-1.5">
                {o.payments.map((p) => (
                  <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-ink p-2.5 text-xs">
                    <span className="font-mono text-slate-300" dir="ltr">{p.gateway} · {p.refId ?? p.authority ?? "—"}</span>
                    <Pill tone={PAY_STATUS[p.status]?.tone ?? "muted"}>{PAY_STATUS[p.status]?.label ?? p.status}</Pill>
                  </div>
                ))}
              </div>
            )}
          </div>
          {o.invoice && (
            <p className="text-xs text-slate-500">فاکتور: <span className="font-mono text-slate-300" dir="ltr">{o.invoice.invoiceNumber}</span></p>
          )}
        </div>
      )}
    </Modal>
  );
}

function PaymentsPanel() {
  const { toast } = useStore();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [tick, setTick] = useState(0);
  const [refundTarget, setRefundTarget] = useState<AdminPayment | null>(null);
  const [reason, setReason] = useState("");
  const [revokeAccess, setRevokeAccess] = useState(true);
  const { busy, run } = useAction((m) => toast(m, "err"));

  const list = useAsync(
    () => adminApi.payments({ page, limit: 12, search: search || undefined, status: status || undefined }),
    [page, search, status, tick],
  );

  const refund = () => {
    if (!refundTarget) return;
    void run(async () => {
      await adminApi.refundPayment(refundTarget.id, {
        reason: reason.trim() || undefined,
        revokeAccess,
      });
      toast("پرداخت بازگردانده شد.");
      setRefundTarget(null);
      setReason("");
      setTick((t) => t + 1);
    });
  };

  return (
    <>
      <AdminCard
        title={`تراکنش‌های پرداخت${list.data ? ` (${fa(list.data.total)})` : ""}`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <SearchBox value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="شناسه، شماره سفارش…" />
            <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="inp !w-auto !py-2 text-sm">
              <option value="">همهٔ وضعیت‌ها</option>
              {Object.entries(PAY_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </div>
        }
      >
        {list.loading && <LoadingBlock />}
        {list.error && <ErrorBlock message={list.error} onRetry={list.reload} />}
        {list.data && list.data.items.length === 0 && <EmptyBlock message="تراکنشی پیدا نشد." />}
        {list.data && list.data.items.length > 0 && (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-sm">
                <thead>
                  <tr className="border-b border-slate-800 text-right text-xs text-slate-500">
                    <th className="p-3 font-bold">سفارش</th>
                    <th className="p-3 font-bold">درگاه</th>
                    <th className="p-3 font-bold">مبلغ</th>
                    <th className="p-3 font-bold">کد پیگیری</th>
                    <th className="p-3 font-bold">وضعیت</th>
                    <th className="p-3 font-bold" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {list.data.items.map((p) => (
                    <tr key={p.id} className="transition hover:bg-ink">
                      <td className="p-3">
                        <p className="font-mono text-xs text-slate-200" dir="ltr">{p.order.orderNumber}</p>
                        <p className="text-[11px] text-slate-500">{p.order.user ? fullName(p.order.user) : "—"}</p>
                      </td>
                      <td className="p-3"><Pill tone="muted">{p.gateway}</Pill></td>
                      <td className="p-3 font-bold text-saff">{money(p.amount)}</td>
                      <td className="p-3 font-mono text-[11px] text-slate-400" dir="ltr">{p.refId ?? "—"}</td>
                      <td className="p-3"><Pill tone={PAY_STATUS[p.status]?.tone ?? "muted"}>{PAY_STATUS[p.status]?.label ?? p.status}</Pill></td>
                      <td className="p-3">
                        {p.status === "VERIFIED" && (
                          <button onClick={() => setRefundTarget(p)} className="rounded-lg border border-coral/40 px-2.5 py-1.5 text-[11px] font-black text-coral transition hover:bg-coral/10">
                            بازگشت وجه
                          </button>
                        )}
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

      <Modal open={!!refundTarget} onClose={() => setRefundTarget(null)} title="بازگشت وجه">
        {refundTarget && (
          <div className="space-y-4">
            <p className="text-sm text-slate-400">
              پرداخت <span className="font-bold text-saff">{money(refundTarget.amount)}</span> برای سفارش{" "}
              <span className="font-mono text-slate-200" dir="ltr">{refundTarget.order.orderNumber}</span> بازگردانده شود؟
            </p>
            <Field label="دلیل (اختیاری)">
              <input value={reason} onChange={(e) => setReason(e.target.value)} className="inp" />
            </Field>
            <label className="flex items-center gap-2 text-sm font-bold text-slate-300">
              <input type="checkbox" checked={revokeAccess} onChange={(e) => setRevokeAccess(e.target.checked)} className="h-4 w-4 accent-amber-400" />
              لغو دسترسی دوره و لایسنس ویدیو
            </label>
            <button disabled={busy} onClick={refund} className="btn-saff w-full justify-center disabled:opacity-40">تأیید بازگشت وجه</button>
          </div>
        )}
      </Modal>
    </>
  );
}

function ReportsPanel() {
  const reports = useAsync<PaymentReports>(() => adminApi.paymentReports(), []);
  if (reports.loading) return <LoadingBlock />;
  if (reports.error || !reports.data) return <ErrorBlock message={reports.error ?? "گزارش دریافت نشد."} onRetry={reports.reload} />;
  const r = reports.data;
  const max = Math.max(1, ...r.daily.map((d) => d.amount));
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { l: "مجموع پرداخت‌های موفق", v: money(r.totals.paidAmount), c: "text-saff" },
          { l: "تعداد پرداخت موفق", v: fa(r.totals.paidCount), c: "text-turq" },
          { l: "بازگشت وجه", v: money(r.totals.refundedAmount), c: "text-coral" },
          { l: "سفارش‌های در انتظار", v: fa(r.totals.pendingOrders), c: "text-slate-100" },
        ].map((s) => (
          <div key={s.l} className="rounded-xl border border-slate-800 bg-ink2/70 p-5">
            <p className="text-xs font-bold text-slate-500">{s.l}</p>
            <p className={`mt-1.5 font-display text-2xl ${s.c}`}>{s.v}</p>
          </div>
        ))}
      </div>

      <AdminCard title={<span className="flex items-center gap-2"><IcTrend className="h-5 w-5 text-turq" /> روند روزانهٔ پرداخت‌ها</span>}>
        {r.daily.length === 0 ? (
          <EmptyBlock message="هنوز پرداخت موفقی ثبت نشده است." />
        ) : (
          <div className="flex h-44 items-end gap-2" dir="ltr">
            {r.daily.slice(-20).map((d) => (
              <div key={d.date} className="group flex flex-1 flex-col items-center gap-1.5" dir="rtl">
                <span className="text-[10px] font-black text-slate-500 opacity-0 transition group-hover:opacity-100">{num(d.amount)}</span>
                <div className="w-full rounded-t-lg bg-turq/70 transition-all group-hover:bg-saff" style={{ height: `${Math.max(4, (d.amount / max) * 100)}%` }} />
                <span className="text-[9px] font-bold text-slate-500">{d.date.slice(5)}</span>
              </div>
            ))}
          </div>
        )}
      </AdminCard>

      <AdminCard title={<span className="flex items-center gap-2"><IcCard className="h-5 w-5 text-turq" /> تفکیک بر اساس درگاه</span>}>
        {r.byGateway.length === 0 ? (
          <EmptyBlock message="داده‌ای موجود نیست." />
        ) : (
          <div className="space-y-2">
            {r.byGateway.map((g) => (
              <div key={g.gateway} className="flex items-center justify-between rounded-lg bg-ink p-3 text-sm">
                <span className="font-black text-slate-200" dir="ltr">{g.gateway}</span>
                <span className="text-slate-400">{fa(g.count)} پرداخت</span>
                <span className="font-bold text-saff">{money(g.amount)}</span>
              </div>
            ))}
          </div>
        )}
      </AdminCard>
    </div>
  );
}

export default function PaymentsTab() {
  const [sub, setSub] = useState<"orders" | "payments" | "reports">("orders");
  const tabs: Array<{ id: typeof sub; label: string }> = [
    { id: "orders", label: "سفارش‌ها" },
    { id: "payments", label: "تراکنش‌ها" },
    { id: "reports", label: "گزارش مالی" },
  ];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setSub(t.id)}
            className={`cursor-pointer rounded-xl border px-4 py-2 text-sm font-bold transition ${
              sub === t.id ? "border-coral/50 bg-coral/10 text-coral" : "border-slate-800 bg-ink2/60 text-slate-400 hover:border-slate-600 hover:text-slate-200"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {sub === "orders" && <OrdersPanel />}
      {sub === "payments" && <PaymentsPanel />}
      {sub === "reports" && <ReportsPanel />}
    </div>
  );
}
