import { useState } from "react";
import { admin, type ApiOverview } from "../../lib/admin";
import { Link } from "react-router-dom";
import { useAdminQuery, Card, ErrorState, Loading, PageHead, Pill, StatCard, fmtDate, fmtMoney, fmtNum } from "./shared";

/** نمودار میله‌ای سادهٔ SVG — بدون کتابخانهٔ خارجی */
function Bars({ values, color, format }: { values: number[]; color: string; format: (n: number) => string }) {
  const max = Math.max(1, ...values);
  const w = 100 / values.length;
  const [hover, setHover] = useState<number | null>(null);
  return (
    <div>
      <div className="relative flex h-36 items-end gap-px">
        {values.map((v, i) => (
          <div
            key={i}
            className="group relative flex-1 rounded-t-sm transition-all"
            style={{ height: `${Math.max(2, (v / max) * 100)}%`, background: color, opacity: hover === null || hover === i ? 1 : 0.45 }}
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
          />
        ))}
        {hover !== null && (
          <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 -translate-x-1/2 whitespace-nowrap rounded-md bg-slate-900 px-2 py-1 text-[11px] font-bold text-slate-100 shadow-lg">
            {format(values[hover])}
          </div>
        )}
      </div>
    </div>
  );
}

export default function Overview() {
  const q = useAdminQuery<ApiOverview>(() => admin.overview(), []);
  const { data } = q;

  if (q.loading) return <Loading label="در حال محاسبهٔ آمار…" />;
  if (q.error || !data) {
    return <ErrorState message={q.error ?? "داده‌ای در دسترس نیست."} onRetry={q.reload} />;
  }

  const studentsSeries = data.series.map((d) => d.students);
  const revenueSeries = data.series.map((d) => d.revenue);
  const ordersSeries = data.series.map((d) => d.orders);

  return (
    <div>
      <PageHead
        title="نمای کلی"
        desc={`آمار زندهٔ پایگاه داده — به‌روزرسانی: ${fmtDate(data.generatedAt)}`}
        action={
          <button onClick={q.reload} className="btn-ghost !py-2 text-sm">به‌روزرسانی</button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="دانشجوها" value={fmtNum(data.users.students)} sub={`${fmtNum(data.users.newStudents30d)} نفر در ۳۰ روز اخیر`} />
        <StatCard label="ثبت‌نام‌های فعال" value={fmtNum(data.enrollments.active)} sub={`${fmtNum(data.enrollments.new30d)} ثبت‌نام جدید در ۳۰ روز اخیر`} tone="sky" />
        <StatCard label="درآمد خالص (تومان)" value={fmtNum(data.payments.netRevenue)} sub={`${fmtNum(data.payments.paidOrders30d)} پرداخت در ۳۰ روز اخیر`} tone="saff" />
        <StatCard label="دوره‌های منتشرشده" value={fmtNum(data.courses.byStatus.PUBLISHED ?? 0)} sub={`${fmtNum(data.courses.total)} دوره در مجموع`} tone="coral" />
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <Card title="درآمد روزانه (۳۰ روز)" desc="مجموع پرداخت‌های تأییدشدهٔ هر روز">
          <Bars values={revenueSeries} color="#2cc9bc" format={(n) => fmtMoney(n)} />
        </Card>
        <Card title="دانشجویان جدید (۳۰ روز)" desc="حساب‌های دانشجویی ایجادشده">
          <Bars values={studentsSeries} color="#f2a93b" format={(n) => `${fmtNum(n)} نفر`} />
        </Card>
        <Card title="پرداخت‌های روزانه (۳۰ روز)" desc="تعداد پرداخت‌های تأییدشده">
          <Bars values={ordersSeries} color="#7dd3fc" format={(n) => `${fmtNum(n)} پرداخت`} />
        </Card>
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <Card title="وضعیت دوره‌ها">
          <dl className="grid grid-cols-3 gap-2 text-center">
            {["PUBLISHED", "DRAFT", "ARCHIVED"].map((s) => (
              <div key={s} className="rounded-xl bg-slate-800/50 p-3">
                <dt className="mb-2 flex justify-center"><Pill status={s} /></dt>
                <dd className="font-display text-2xl text-slate-100">{fmtNum(data.courses.byStatus[s] ?? 0)}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-xs text-slate-500">{fmtNum(data.courses.categories)} دسته · {fmtNum(data.courses.instructors)} مدرس</p>
        </Card>

        <Card title="پرداخت‌ها" action={<Link to="/admin/payments" className="text-xs font-bold text-turq hover:underline">مشاهدهٔ گزارش</Link>}>
          <dl className="space-y-2 text-sm">
            <Row label="ناخالص تأییدشده" value={fmtMoney(data.payments.grossVerified)} />
            <Row label="بازگشت‌خورده" value={fmtMoney(data.payments.refunded)} />
            <Row label="خالص" value={fmtMoney(data.payments.netRevenue)} strong />
            <Row label="سفارش‌های در انتظار" value={fmtNum(data.payments.ordersByStatus.PENDING ?? 0)} />
            <Row label="نیازمند بازگشت وجه" value={fmtNum(data.payments.needsRefundCount)} />
          </dl>
          <p className="mt-3 text-xs text-slate-500">
            درگاه: {data.payments.gatewayEnabled ? <span className="font-bold text-turq">فعال</span> : <span className="font-bold text-saff">غیرفعال (تا دریافت مجوز)</span>}
          </p>
        </Card>

        <Card title="محتوا، ویدیو و پیام‌ها" action={<Link to="/admin/requests" className="text-xs font-bold text-turq hover:underline">پیام‌ها و درخواست‌ها</Link>}>
          <dl className="space-y-2 text-sm">
            <Row label="مقالات منتشرشده" value={fmtNum(data.content.articles.PUBLISHED ?? 0)} />
            <Row label="فایل‌های منتشرشده" value={fmtNum(data.content.files.PUBLISHED ?? 0)} />
            <Row label="مجموع دانلودها" value={fmtNum(data.content.totalDownloads)} />
            <Row label="نظرات در انتظار تأیید" value={fmtNum(data.content.pendingReviews)} />
            <Row label="لایسنس‌های فعال ویدیو" value={fmtNum(data.video.licensesByStatus.ACTIVE ?? 0)} />
            <Row label="پیام‌ها و درخواست‌های جدید" value={fmtNum(data.support.newCount)} strong={data.support.newCount > 0} />
            <Row label="درخواست‌های باز (نیازمند پیگیری)" value={fmtNum(data.support.open)} />
          </dl>
          <p className="mt-3 text-xs text-slate-500">
            اسپات‌پلیر: {data.video.configured ? <span className="font-bold text-turq">متصل</span> : <span className="font-bold text-saff">پیکربندی نشده</span>}
          </p>
        </Card>
      </div>

      <Card title="آخرین فعالیت‌ها" className="mt-6" action={<Link to="/admin/audit" className="text-xs font-bold text-turq hover:underline">گزارش کامل</Link>}>
        {data.recentActivity.length === 0 ? (
          <p className="text-sm text-slate-500">هنوز فعالیتی ثبت نشده است.</p>
        ) : (
          <ul className="divide-y divide-slate-800/80">
            {data.recentActivity.map((entry) => (
              <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                <div className="flex min-w-0 items-center gap-3">
                  <code className="rounded-md bg-slate-800 px-2 py-0.5 text-[11px] font-bold text-turq">{entry.action}</code>
                  <span className="truncate text-slate-300">{entry.user?.name ?? entry.user?.email ?? "سیستم"}</span>
                  {entry.entityType && <span className="text-xs text-slate-500">{entry.entityType}{entry.entityId ? ` · ${entry.entityId.slice(0, 8)}…` : ""}</span>}
                </div>
                <span className="text-xs text-slate-500">{fmtDate(entry.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

const Row = ({ label, value, strong }: { label: string; value: string; strong?: boolean }) => (
  <div className="flex items-center justify-between gap-3">
    <dt className="text-slate-400">{label}</dt>
    <dd className={`font-bold ${strong ? "text-turq" : "text-slate-100"}`}>{value}</dd>
  </div>
);

