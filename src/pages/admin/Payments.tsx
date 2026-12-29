import { useEffect, useState } from "react";
import { admin, type ApiAdminOrder, type ApiAdminPayment, type ApiPaymentReports } from "../../lib/admin";
import { Modal } from "../../lib/ui";
import {
  Card, EmptyState, ErrorState, Field, Loading, PageHead, Pagination, Pill, SearchInput, Select, StatCard, Table, Td,
  fmtDate, fmtMoney, fmtNum, useAdminAction, useAdminQuery,
} from "./shared";

type Sub = "orders" | "payments" | "reports";
const SUBS: { id: Sub; label: string }[] = [
  { id: "orders", label: "سفارش‌ها" },
  { id: "payments", label: "تراکنش‌ها" },
  { id: "reports", label: "گزارش پرداخت" },
];

export default function Payments() {
  const [sub, setSub] = useState<Sub>("orders");
  const status = useAdminQuery(() => admin.paymentStatus(), []);
  return (
    <div>
      <PageHead
        title="سفارش‌ها و پرداخت‌ها"
        desc={
          status.data?.enabled
            ? `درگاه «${status.data.gateway}» فعال است.`
            : "درگاه پرداخت تا دریافت مجوز ایننماد و اعتبارنامه‌ها غیرفعال است؛ سفارش‌ها ثبت می‌شوند اما پرداخت آنلاین انجام نمی‌شود."
        }
      />
      <div className="mb-5 flex flex-wrap gap-1.5 rounded-2xl border border-slate-800 bg-ink2/60 p-1.5">
        {SUBS.map((s) => (
          <button key={s.id} onClick={() => setSub(s.id)} className={`rounded-xl px-4 py-2 text-sm font-bold transition ${sub === s.id ? "bg-turq text-ink" : "text-slate-400 hover:text-slate-100"}`}>{s.label}</button>
        ))}
      </div>
      {sub === "orders" && <Orders />}
      {sub === "payments" && <PaymentsList />}
      {sub === "reports" && <Reports />}
    </div>
  );
}

/* --------------------------------- orders --------------------------------- */

function Orders() {
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState<ApiAdminOrder | null>(null);
  useEffect(() => { const t = setTimeout(() => { setDebounced(search); setPage(1); }, 350); return () => clearTimeout(t); }, [search]);
  const q = useAdminQuery(() => admin.orders({ status, search: debounced, page, limit: 20 }), [status, debounced, page]);
  const open = async (id: string) => setDetail(await admin.order(id));
  return (
    <Card title="سفارش‌ها">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchInput value={search} onChange={setSearch} placeholder="شمارهٔ سفارش، نام یا موبایل…" />
        <Select label="وضعیت" value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={[{ value: "", label: "همهٔ وضعیت‌ها" }, { value: "PENDING", label: "در انتظار پرداخت" }, { value: "PAID", label: "پرداخت‌شده" }, { value: "FAILED", label: "ناموفق" }, { value: "CANCELED", label: "لغوشده" }, { value: "REFUNDED", label: "بازگشت‌خورده" }]} />
      </div>
      {q.loading ? <Loading /> : q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : q.data && q.data.items.length === 0 ? <EmptyState title="سفارشی وجود ندارد" /> : q.data ? (
        <>
          <Table head={["شماره", "دانشجو", "مبلغ", "اقلام", "وضعیت", "تاریخ", "عملیات"]}>
            {q.data.items.map((row) => (
              <tr key={row.id} className="transition hover:bg-slate-800/30">
                <Td className="font-mono text-xs text-slate-200" dir="ltr">{row.orderNumber}</Td>
                <Td><span className="font-bold text-slate-100">{[row.user.firstName, row.user.lastName].filter(Boolean).join(" ") || "—"}</span><span className="block text-[11px] text-slate-500" dir="ltr">{row.user.phone ?? ""}</span></Td>
                <Td className="font-bold text-saff">{fmtMoney(row.total)}</Td>
                <Td className="text-xs text-slate-400">{row.items.map((i) => i.title).join("، ")}</Td>
                <Td><Pill status={row.status} /></Td>
                <Td className="text-xs text-slate-400">{fmtDate(row.paidAt ?? row.createdAt)}</Td>
                <Td><button onClick={() => open(row.id)} className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs hover:border-turq hover:text-turq">جزئیات</button></Td>
              </tr>
            ))}
          </Table>
          <div className="mt-4"><Pagination page={q.data} onChange={setPage} /></div>
        </>
      ) : null}

      <Modal open={detail !== null} onClose={() => setDetail(null)} title="جزئیات سفارش" wide>
        {detail && (
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="font-mono text-slate-200" dir="ltr">{detail.orderNumber}</span>
              <Pill status={detail.status} />
            </div>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl bg-slate-800/50 p-3"><dt className="text-[11px] text-slate-500">جمع اقلام</dt><dd className="mt-1 font-bold text-slate-100">{fmtMoney(detail.subtotal)}</dd></div>
              <div className="rounded-xl bg-slate-800/50 p-3"><dt className="text-[11px] text-slate-500">تخفیف</dt><dd className="mt-1 font-bold text-slate-100">{fmtMoney(detail.discount)}</dd></div>
              <div className="rounded-xl bg-slate-800/50 p-3"><dt className="text-[11px] text-slate-500">مبلغ نهایی</dt><dd className="mt-1 font-bold text-saff">{fmtMoney(detail.total)}</dd></div>
              <div className="rounded-xl bg-slate-800/50 p-3"><dt className="text-[11px] text-slate-500">فاکتور</dt><dd className="mt-1 font-mono text-xs text-slate-100" dir="ltr">{detail.invoice?.invoiceNumber ?? "—"}</dd></div>
            </dl>
            <div>
              <h4 className="mb-2 text-xs font-bold text-slate-400">اقلام</h4>
              <ul className="divide-y divide-slate-800">{detail.items.map((i) => <li key={i.id} className="flex justify-between py-2"><span className="text-slate-200">{i.title} × {fmtNum(i.quantity)}</span><span className="text-slate-300">{fmtMoney(i.unitPrice * i.quantity)}</span></li>)}</ul>
            </div>
            <div>
              <h4 className="mb-2 text-xs font-bold text-slate-400">تلاش‌های پرداخت</h4>
              {detail.payments.length === 0 ? <p className="text-xs text-slate-500">پرداختی انجام نشده است.</p> : (
                <ul className="divide-y divide-slate-800">{detail.payments.map((p) => <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"><span className="text-slate-300">{p.gateway} · {fmtMoney(p.amount)}</span><span className="flex items-center gap-2"><Pill status={p.status} />{p.refId && <span className="font-mono text-slate-500" dir="ltr">{p.refId}</span>}</span></li>)}</ul>
              )}
            </div>
          </div>
        )}
      </Modal>
    </Card>
  );
}

/* -------------------------------- payments -------------------------------- */

function PaymentsList() {
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [refund, setRefund] = useState<ApiAdminPayment | null>(null);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [revokeAccess, setRevokeAccess] = useState(true);
  const { busy, run } = useAdminAction();
  const q = useAdminQuery(() => admin.payments({ status, page, limit: 20 }), [status, page]);
  const submitRefund = async () => {
    if (!refund) return;
    const result = await run(() => admin.refund(refund.id, { amount: amount ? Number(amount.replace(/[^\d]/g, "")) : undefined, reason: reason || undefined, revokeAccess }), "بازگشت وجه ثبت شد و در صورت انتخاب، دسترسی دوره لغو شد.");
    if (result) { setRefund(null); setAmount(""); setReason(""); q.reload(); }
  };
  return (
    <Card title="تراکنش‌های درگاه" desc="هر تلاش پرداخت یک ردیف است. مبلغ همیشه از پایگاه داده خوانده می‌شود، نه از پاسخ درگاه.">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Select label="وضعیت" value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={[{ value: "", label: "همهٔ وضعیت‌ها" }, { value: "VERIFIED", label: "تأییدشده" }, { value: "INITIATED", label: "آغازشده" }, { value: "FAILED", label: "ناموفق" }, { value: "CANCELED", label: "لغوشده" }, { value: "REFUNDED", label: "بازگشت‌خورده" }]} />
      </div>
      {q.loading ? <Loading /> : q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : q.data && q.data.items.length === 0 ? <EmptyState title="تراکنشی وجود ندارد" hint="پس از فعال‌شدن درگاه، تلاش‌های پرداخت این‌جا ثبت می‌شوند." /> : q.data ? (
        <>
          <Table head={["تراکنش", "سفارش", "دانشجو", "درگاه", "مبلغ", "وضعیت", "تاریخ", "عملیات"]}>
            {q.data.items.map((row) => (
              <tr key={row.id} className="transition hover:bg-slate-800/30">
                <Td className="font-mono text-[11px] text-slate-400" dir="ltr">{row.id.slice(0, 10)}…{row.refId && <span className="block text-slate-500">ref: {row.refId}</span>}</Td>
                <Td className="font-mono text-xs text-slate-200" dir="ltr">{row.order.orderNumber}</Td>
                <Td className="text-slate-200">{[row.order.user.firstName, row.order.user.lastName].filter(Boolean).join(" ") || "—"}</Td>
                <Td className="text-xs text-slate-400" dir="ltr">{row.gateway}</Td>
                <Td className="font-bold text-slate-100">{fmtMoney(row.amount)}</Td>
                <Td>
                  <Pill status={row.status} />
                  {row.errorCode === "order_not_payable_needs_refund" && <span className="mt-1 block rounded-md bg-coral/15 px-1.5 py-0.5 text-[10px] font-bold text-coral">نیازمند بازگشت وجه</span>}
                </Td>
                <Td className="text-xs text-slate-400">{fmtDate(row.verifiedAt ?? row.createdAt)}</Td>
                <Td>
                  {row.status === "VERIFIED" ? (
                    <button disabled={busy} onClick={() => { setRefund(row); setAmount(String(row.amount)); }} className="rounded-lg border border-coral/40 px-2.5 py-1 text-xs text-coral hover:bg-coral/10">بازگشت وجه</button>
                  ) : row.status === "REFUNDED" ? (
                    <span className="text-xs text-slate-500">{row.refunds.map((r) => fmtMoney(r.amount)).join(" + ")}</span>
                  ) : null}
                </Td>
              </tr>
            ))}
          </Table>
          <div className="mt-4"><Pagination page={q.data} onChange={setPage} /></div>
        </>
      ) : null}

      <Modal open={refund !== null} onClose={() => setRefund(null)} title="بازگشت وجه">
        {refund && (
          <div className="space-y-4 text-sm">
            <p className="rounded-xl border border-saff/40 bg-saff/10 p-3 leading-7 text-saff">
              این عملیات وضعیت تراکنش را در سیستم ثبت می‌کند؛ انتقال واقعی پول به مشتری باید در پنل درگاه انجام شود. ثبت‌نام و لایسنس ویدیوی دانشجو (در صورت انتخاب) لغو می‌شود.
            </p>
            <Field label="مبلغ (تومان)" hint={`حداکثر ${fmtMoney(refund.amount)} — کمتر از این مبلغ = بازگشت جزئی`}>
              <input className="inp" value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="numeric" />
            </Field>
            <Field label="دلیل"><textarea className="inp" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
            <label className="flex items-center gap-2 text-xs text-slate-300"><input type="checkbox" checked={revokeAccess} onChange={(e) => setRevokeAccess(e.target.checked)} /> لغو دسترسی دوره و لایسنس ویدیو</label>
            <div className="flex justify-end gap-2">
              <button onClick={() => setRefund(null)} className="btn-ghost !py-2 text-sm">انصراف</button>
              <button disabled={busy} onClick={submitRefund} className="btn-coral !py-2 text-sm">ثبت بازگشت وجه</button>
            </div>
          </div>
        )}
      </Modal>
    </Card>
  );
}

/* -------------------------------- reports -------------------------------- */

function Reports() {
  const q = useAdminQuery<ApiPaymentReports>(() => admin.paymentReports(), []);
  if (q.loading) return <Loading />;
  if (q.error || !q.data) return <ErrorState message={q.error ?? "گزارش در دسترس نیست."} onRetry={q.reload} />;
  const d = q.data;
  const daily = Array.isArray(d.daily) ? d.daily : [];
  const max = Math.max(1, ...daily.map((x) => x.amount));
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="پرداخت‌شده (تومان)" value={fmtNum(d.totals.paidAmount)} tone="turq" />
        <StatCard label="تعداد تراکنش تأییدشده" value={fmtNum(d.totals.paidCount)} tone="sky" />
        <StatCard label="بازگشت‌خورده (تومان)" value={fmtNum(d.totals.refundedAmount)} sub={`${fmtNum(d.totals.refundedCount)} تراکنش`} tone="coral" />
        <StatCard label="سفارش‌های در انتظار" value={fmtNum(d.totals.pendingOrders)} sub={`${fmtNum(d.totals.failedPayments)} پرداخت ناموفق`} tone="saff" />
      </div>
      <Card title="تراکنش‌های تأییدشده — ۳۰ روز اخیر">
        {daily.length === 0 ? <EmptyState title="داده‌ای برای نمایش نیست" hint="پس از فعال‌شدن درگاه، نمودار این‌جا رسم می‌شود." /> : (
          <div className="flex h-44 items-end gap-px">
            {daily.map((x, i) => (
              <div key={i} title={`${x.date}: ${fmtMoney(x.amount)} (${x.count})`} className="flex-1 rounded-t-sm bg-turq/80 hover:bg-turq" style={{ height: `${Math.max(2, (x.amount / max) * 100)}%` }} />
            ))}
          </div>
        )}
      </Card>
      <Card title="تفکیک درگاه">
        {(d.byGateway ?? []).length === 0 ? <EmptyState title="تراکنشی ثبت نشده است" /> : (
          <Table head={["درگاه", "تعداد", "مبلغ"]}>
            {d.byGateway.map((g) => <tr key={g.gateway}><Td className="font-mono text-slate-200" dir="ltr">{g.gateway}</Td><Td>{fmtNum(g.count)}</Td><Td className="font-bold text-saff">{fmtMoney(g.amount)}</Td></tr>)}
          </Table>
        )}
      </Card>
      <Card title="وضعیت تراکنش‌ها">
        <div className="flex flex-wrap gap-2">
          {Object.entries(d.byStatus ?? {}).map(([s, n]) => <span key={s} className="inline-flex items-center gap-2 rounded-xl bg-slate-800/60 px-3 py-2 text-sm"><Pill status={s} /> <span className="font-bold text-slate-100">{fmtNum(n)}</span></span>)}
        </div>
      </Card>
    </div>
  );
}
