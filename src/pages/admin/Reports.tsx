import { admin, type ApiReports } from "../../lib/admin";
import { fa, num } from "../../lib/data";
import { useAsync } from "../../lib/hooks";
import { IcBook, IcHeadset, IcTrend, IcUsers, IcWallet } from "../../lib/ui";
import { Card, ErrorState, Loading, PageHead, Table, Td, fmtMoney } from "./shared";

const KIND_FA: Record<string, string> = {
  COURSE: "دوره",
  SEMINAR: "سمینار",
  CONSULTATION: "مشاوره",
  OTHER: "سایر",
};

/** یک ستون نمودار سادهٔ افقی برای سری‌های ماهانه */
function BarRow({
  label, value, max, color, hint,
}: { label: string; value: number; max: number; color: string; hint?: string }) {
  const width = max > 0 ? Math.max((value / max) * 100, 2) : 0;
  return (
    <div className="flex items-center gap-3">
      <span className="w-16 shrink-0 text-[11px] text-slate-500" dir="ltr">{label}</span>
      <div className="relative h-6 flex-1 overflow-hidden rounded-lg bg-ink">
        <div
          className={`h-full rounded-lg ${color}`}
          style={{ width: `${width}%` }}
        />
        <span className="absolute inset-y-0 right-2 flex items-center text-[11px] font-black text-slate-200">
          {hint ?? num(value)}
        </span>
      </div>
    </div>
  );
}

export default function Reports() {
  const state = useAsync(() => admin.reports(), []);
  const r: ApiReports | null = state.data;

  const maxRevenue = Math.max(1, ...(r?.revenueMonthly.map((m) => m.revenue) ?? [1]));
  const maxStudents = Math.max(1, ...(r?.studentsMonthly.map((m) => m.students) ?? [1]));

  const stat = (
    label: string,
    value: string,
    icon: React.ReactNode,
    accent: string,
    sub?: string,
  ) => (
    <div className="rounded-xl border border-slate-800 bg-ink2/70 p-5">
      <div className="flex items-center justify-between">
        <p className="text-xs font-bold text-slate-500">{label}</p>
        <span className={`flex h-9 w-9 items-center justify-center rounded-lg ${accent}`}>{icon}</span>
      </div>
      <p className="mt-2 font-display text-2xl text-slate-100">{value}</p>
      {sub && <p className="mt-1 text-[11px] text-slate-500">{sub}</p>}
    </div>
  );

  const totalRevenue = r?.revenueMonthly.reduce((s, m) => s + m.revenue, 0) ?? 0;
  const totalRefunds = r?.revenueMonthly.reduce((s, m) => s + m.refunds, 0) ?? 0;
  const totalStudents = r?.studentsMonthly.reduce((s, m) => s + m.students, 0) ?? 0;

  return (
    <div>
      <PageHead
        title="گزارش‌ها"
        desc="درآمد و فروش واقعی ۱۲ ماه گذشته، پرفروش‌ترین دوره‌ها، رشد دانش‌آموزان و عملکرد کدهای تخفیف — همه از ردیف‌های واقعی محاسبه می‌شوند."
      />

      {state.loading ? (
        <Card><Loading label="در حال محاسبهٔ گزارش‌ها…" /></Card>
      ) : state.error ? (
        <Card><ErrorState message={state.error} onRetry={state.reload} /></Card>
      ) : r ? (
        <div className="space-y-6">
          {/* کارت‌های جمعی */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {stat(
              "درآمد واریزی ۱۲ ماه", fmtMoney(totalRevenue), <IcWallet className="h-4.5 w-4.5 text-saff" />, "bg-saff/12 text-saff",
              `${fa(r.revenueMonthly.filter((m) => m.revenue > 0).length)} ماه فعال`,
            )}
            {stat(
              "بازگشت‌های وجه", fmtMoney(totalRefunds), <IcTrend className="h-4.5 w-4.5 rotate-180 text-coral" />, "bg-coral/12 text-coral",
              "مجموع ۱۲ ماه",
            )}
            {stat(
              "دانش‌آموز جدید ۱۲ ماه", num(totalStudents), <IcUsers className="h-4.5 w-4.5 text-turq" />, "bg-turq/12 text-turq",
              "ثبت‌نام واقعی",
            )}
            {stat(
              "جلسات مشاورهٔ پیش‌رو", fa(r.consultations.upcoming), <IcHeadset className="h-4.5 w-4.5 text-sky-300" />, "bg-sky-400/12 text-sky-300",
              `${fa(r.consultations.completed)} جلسهٔ برگزارشده`,
            )}
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            {/* درآمد ماهانه */}
            <Card>
              <h2 className="mb-4 font-display text-xl text-slate-100">درآمد ماهانه</h2>
              <div className="space-y-2.5">
                {r.revenueMonthly.map((m) => (
                  <BarRow
                    key={m.month}
                    label={m.month}
                    value={m.revenue}
                    max={maxRevenue}
                    color="bg-gradient-to-l from-saff/70 to-saff/30"
                    hint={`${num(m.revenue)} · ${fa(m.orders)} سفارش`}
                  />
                ))}
              </div>
              <p className="mt-3 text-[11px] text-slate-600">ستون‌ها مبالغ واریزشدهٔ تأییدشده هستند؛ بازگشت وجه جداگانه حساب می‌شود.</p>
            </Card>

            {/* رشد دانش‌آموز */}
            <Card>
              <h2 className="mb-4 font-display text-xl text-slate-100">دانش‌آموز جدید در ماه</h2>
              <div className="space-y-2.5">
                {r.studentsMonthly.map((m) => (
                  <BarRow
                    key={m.month}
                    label={m.month}
                    value={m.students}
                    max={maxStudents}
                    color="bg-gradient-to-l from-turq/70 to-turq/30"
                  />
                ))}
              </div>
            </Card>

            {/* فروش بر اساس نوع محصول */}
            <Card>
              <h2 className="mb-4 font-display text-xl text-slate-100">فروش به تفکیک محصول</h2>
              {r.salesByKind.length === 0 ? (
                <p className="text-sm text-slate-500">هنوز فروشی ثبت نشده است.</p>
              ) : (
                <Table head={["نوع", "تعداد", "درآمد"]}>
                  {r.salesByKind.map((k) => (
                    <tr key={k.kind} className="transition hover:bg-slate-800/30">
                      <Td className="text-sm font-bold text-slate-200">{KIND_FA[k.kind] ?? k.kind}</Td>
                      <Td className="text-sm text-slate-300">{fa(k.count)}</Td>
                      <Td className="text-sm font-black text-saff">{fmtMoney(k.revenue)}</Td>
                    </tr>
                  ))}
                </Table>
              )}
              <div className="mt-5 grid grid-cols-2 gap-3 border-t border-slate-800 pt-4 text-sm">
                <p className="flex items-center justify-between rounded-lg bg-ink px-3 py-2.5">
                  <span className="text-slate-500">سمینارهای پیش‌رو</span>
                  <span className="font-black text-turq">{fa(r.seminars.upcoming)}</span>
                </p>
                <p className="flex items-center justify-between rounded-lg bg-ink px-3 py-2.5">
                  <span className="text-slate-500">ثبت‌نام تأییدشدهٔ سمینار</span>
                  <span className="font-black text-turq">{fa(r.seminars.registered)}</span>
                </p>
              </div>
            </Card>

            {/* پرفروش‌ترین دوره‌ها */}
            <Card>
              <h2 className="mb-4 font-display text-xl text-slate-100">پرفروش‌ترین دوره‌ها (۹۰ روز)</h2>
              {r.topCourses.length === 0 ? (
                <p className="text-sm text-slate-500">در ۹۰ روز گذشته فروشی ثبت نشده است.</p>
              ) : (
                <Table head={["دوره", "فروخته", "درآمد"]}>
                  {r.topCourses.map((c) => (
                    <tr key={c.courseId} className="transition hover:bg-slate-800/30">
                      <Td>
                        <span className="flex items-center gap-2 text-sm font-bold text-slate-200">
                          <IcBook className="h-4 w-4 text-turq" /> {c.title}
                        </span>
                      </Td>
                      <Td className="text-sm text-slate-300">{fa(c.sales)}</Td>
                      <Td className="text-sm font-black text-saff">{fmtMoney(c.revenue)}</Td>
                    </tr>
                  ))}
                </Table>
              )}
            </Card>
          </div>

          {/* کدهای تخفیف */}
          <Card>
            <h2 className="mb-4 font-display text-xl text-slate-100">عملکرد کدهای تخفیف</h2>
            {r.discounts.length === 0 ? (
              <p className="text-sm text-slate-500">کد تخفیفی ساخته نشده است.</p>
            ) : (
              <Table head={["کد", "استفاده", "سقف", "اثر تخفیف (تومان)"]}>
                {r.discounts.map((d) => (
                  <tr key={d.code} className="transition hover:bg-slate-800/30">
                    <Td><span className="rounded bg-turq/12 px-2 py-0.5 font-black text-turq" dir="ltr">{d.code}</span></Td>
                    <Td className="text-sm text-slate-300">{fa(d.usedCount)}</Td>
                    <Td className="text-sm text-slate-400">{d.maxUses > 0 ? fa(d.maxUses) : "نامحدود"}</Td>
                    <Td className="text-sm font-black text-saff">{fmtMoney(d.revenueImpact)}</Td>
                  </tr>
                ))}
              </Table>
            )}
          </Card>

          <p className="text-[11px] text-slate-600">
            محاسبه در {new Date(r.generatedAt).toLocaleString("fa-IR")} — مبنا: پرداخت‌های تأییدشده و سفارش‌های پرداخت‌شدهٔ واقعی.
          </p>
        </div>
      ) : null}
    </div>
  );
}
