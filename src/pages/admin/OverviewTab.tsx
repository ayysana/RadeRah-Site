import { adminApi, ROLE_LABELS, type AdminStats, type PaymentReports } from "../../lib/admin";
import { fa, money, num } from "../../lib/data";
import { useAsync } from "../../lib/hooks";
import { IcChart, IcTrend } from "../../lib/ui";
import {
  AdminCard, EmptyBlock, ErrorBlock, LoadingBlock, Pill, fmtDate, fullName,
} from "./AdminUi";

function StatCard({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone: string }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-ink2/70 p-5">
      <p className="text-xs font-bold text-slate-500">{label}</p>
      <p className={`mt-1.5 font-display text-2xl ${tone}`}>{value}</p>
      {hint && <p className="mt-1 text-[11px] text-slate-500">{hint}</p>}
    </div>
  );
}

function RevenueChart({ reports }: { reports: PaymentReports }) {
  const days = reports.daily.slice(-14);
  const max = Math.max(1, ...days.map((d) => d.amount));
  if (days.length === 0) {
    return <EmptyBlock message="هنوز پرداخت موفقی ثبت نشده است." />;
  }
  return (
    <div className="mt-4 flex h-44 items-end gap-2" dir="ltr">
      {days.map((d) => (
        <div key={d.date} className="group flex flex-1 flex-col items-center gap-1.5" dir="rtl">
          <span className="text-[10px] font-black text-slate-500 opacity-0 transition group-hover:opacity-100">
            {num(d.amount)}
          </span>
          <div
            className="w-full rounded-t-lg bg-turq/70 transition-all duration-500 group-hover:bg-saff"
            style={{ height: `${Math.max(4, (d.amount / max) * 100)}%` }}
            title={`${num(d.amount)} تومان — ${fa(d.count)} پرداخت`}
          />
          <span className="text-[9px] font-bold text-slate-500">{d.date.slice(5)}</span>
        </div>
      ))}
    </div>
  );
}

export default function OverviewTab() {
  const stats = useAsync<AdminStats>(() => adminApi.stats(), []);
  const reports = useAsync<PaymentReports>(() => adminApi.paymentReports(), []);

  if (stats.loading) return <LoadingBlock label="در حال دریافت آمار…" />;
  if (stats.error || !stats.data) {
    return <ErrorBlock message={stats.error ?? "آمار دریافت نشد."} onRetry={stats.reload} />;
  }
  const s = stats.data;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="درآمد پرداخت‌شده" value={money(s.orders.revenue)} hint={`${fa(s.orders.paidCount)} سفارش پرداخت‌شده`} tone="text-saff" />
        <StatCard label="کاربران ثبت‌شده" value={fa(s.users.total)} hint={`${fa(s.users.disabled)} غیرفعال`} tone="text-turq" />
        <StatCard label="ثبت‌نام‌های فعال" value={fa(s.enrollments.active)} hint={`از ${fa(s.enrollments.total)} ثبت‌نام`} tone="text-turq" />
        <StatCard label="دوره‌های منتشرشده" value={fa(s.courses.published)} hint={`${fa(s.courses.draft)} پیش‌نویس · ${fa(s.courses.archived)} بایگانی`} tone="text-coral" />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="سفارش‌های در انتظار" value={fa(s.orders.pending)} tone="text-saff" />
        <StatCard label="لایسنس‌های فعال ویدیو" value={fa(s.licenses.active)} hint={`از ${fa(s.licenses.total)} لایسنس`} tone="text-turq" />
        <StatCard label="مقالات منتشرشده" value={fa(s.articles.published)} hint={`از ${fa(s.articles.total)} مقاله`} tone="text-slate-100" />
        <StatCard label="فایل‌های آموزشی" value={fa(s.files.published)} hint={`از ${fa(s.files.total)} فایل`} tone="text-slate-100" />
      </div>

      <AdminCard
        title={<span className="flex items-center gap-2"><IcTrend className="h-5 w-5 text-turq" /> درآمد ۱۴ روز اخیر</span>}
        action={reports.data && (
          <span className="text-xs text-slate-500">
            مجموع {money(reports.data.totals.paidAmount)} · بازگشت {money(reports.data.totals.refundedAmount)}
          </span>
        )}
      >
        {reports.loading && <LoadingBlock />}
        {reports.error && <ErrorBlock message={reports.error} onRetry={reports.reload} />}
        {reports.data && <RevenueChart reports={reports.data} />}
      </AdminCard>

      <div className="grid gap-6 lg:grid-cols-2">
        <AdminCard title={<span className="flex items-center gap-2"><IcChart className="h-5 w-5 text-turq" /> آخرین سفارش‌ها</span>}>
          {s.recent.orders.length === 0 ? (
            <EmptyBlock message="سفارشی ثبت نشده است." />
          ) : (
            <div className="space-y-2.5">
              {s.recent.orders.map((o) => (
                <div key={o.id} className="flex items-center justify-between gap-3 rounded-lg bg-ink p-3 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-black text-slate-100">{o.orderNumber}</p>
                    <p className="truncate text-[11px] text-slate-500">
                      {o.user ? fullName(o.user) : "—"} · {o.items.join("، ") || "—"}
                    </p>
                  </div>
                  <div className="shrink-0 text-left">
                    <p className="font-bold text-saff">{money(o.total)}</p>
                    <Pill tone={o.status === "PAID" ? "ok" : o.status === "PENDING" ? "warn" : o.status === "REFUNDED" ? "info" : "danger"}>
                      {o.status === "PAID" ? "پرداخت‌شده" : o.status === "PENDING" ? "در انتظار" : o.status === "REFUNDED" ? "بازگشت‌شده" : o.status === "CANCELED" ? "لغوشده" : "ناموفق"}
                    </Pill>
                  </div>
                </div>
              ))}
            </div>
          )}
        </AdminCard>

        <AdminCard title="آخرین کاربران">
          {s.recent.users.length === 0 ? (
            <EmptyBlock message="کاربری ثبت نشده است." />
          ) : (
            <div className="space-y-2.5">
              {s.recent.users.map((u) => (
                <div key={u.id} className="flex items-center justify-between gap-3 rounded-lg bg-ink p-3 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-black text-slate-100">{u.name ?? fullName(u)}</p>
                    <p className="truncate text-[11px] text-slate-500" dir="ltr">{u.phone ?? u.email ?? "—"}</p>
                  </div>
                  <div className="shrink-0 text-left">
                    <Pill tone={u.role === "STUDENT" ? "muted" : "info"}>{ROLE_LABELS[u.role]}</Pill>
                    <p className="mt-1 text-[10px] text-slate-500">{fmtDate(u.createdAt)}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </AdminCard>
      </div>

      <AdminCard title="آخرین رویدادهای ممیزی">
        {s.recent.audit.length === 0 ? (
          <EmptyBlock message="رویدادی ثبت نشده است." />
        ) : (
          <div className="space-y-2">
            {s.recent.audit.map((log) => (
              <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-ink p-3 text-xs">
                <span className="font-black text-slate-200" dir="ltr">{log.action}</span>
                <span className="text-slate-500">{log.user ? (log.user.name ?? log.user.email ?? log.user.phone ?? "—") : "سیستم"}</span>
                <span className="text-slate-600">{fmtDate(log.createdAt)}</span>
              </div>
            ))}
          </div>
        )}
      </AdminCard>
    </div>
  );
}
