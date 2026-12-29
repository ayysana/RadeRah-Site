import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import {
  COUNSELORS, FIELDS, FIELD_IMG, fa, jDate, money, seminarStatus,
} from "../lib/data";
import { useAsync } from "../lib/hooks";
import {
  newIdempotencyKey, paymentsApi, type ApiOrder, type ApiOrderStatus,
} from "../lib/payments";
import { platform } from "../lib/platform";
import { useStore } from "../lib/store";
import {
  Avatar, IcArrow, IcBook, IcCalendar, IcChart, IcCheck, IcHeadset, IcMsg,
  IcOut, IcPlus, IcTarget, IcUsers, IcWallet, Modal, Progress, Stars, StatusBadge,
} from "../lib/ui";

type Tab = "overview" | "courses" | "seminars" | "bookings" | "wallet" | "reviews" | "settings";

const TABS: { id: Tab; label: string; ic: React.ReactNode }[] = [
  { id: "overview", label: "نمای کلی", ic: <IcChart className="h-5 w-5" /> },
  { id: "courses", label: "دوره‌های من", ic: <IcBook className="h-5 w-5" /> },
  { id: "seminars", label: "سمینارهای من", ic: <IcUsers className="h-5 w-5" /> },
  { id: "bookings", label: "مشاوره‌ها", ic: <IcHeadset className="h-5 w-5" /> },
  { id: "wallet", label: "پرداخت‌ها", ic: <IcWallet className="h-5 w-5" /> },
  { id: "reviews", label: "نظرات من", ic: <IcMsg className="h-5 w-5" /> },
  { id: "settings", label: "تنظیمات", ic: <IcTarget className="h-5 w-5" /> },
];

export default function Dashboard() {
  const { state, user, logout, setProfile, toast } = useStore();
  const nav = useNavigate();
  const [tab, setTab] = useState<Tab>("overview");
  const [payingId, setPayingId] = useState<string | null>(null);
  const [invoiceOrderId, setInvoiceOrderId] = useState<string | null>(null);
  const [pName, setPName] = useState("");
  const [pEmail, setPEmail] = useState("");
  const enrollmentsState = useAsync(() => platform.myEnrollments(), []);
  const ordersState = useAsync(() => paymentsApi.myOrders({ limit: 50 }), []);
  const invoicesState = useAsync(() => paymentsApi.myInvoices(), []);
  const gatewayState = useAsync(() => paymentsApi.status(), []);
  const invoiceState = useAsync(
    () => (invoiceOrderId ? paymentsApi.invoice(invoiceOrderId) : Promise.resolve(null)),
    [invoiceOrderId],
  );

  if (!user) return <Navigate to="/login" replace />;
  const name = pName || user.name;
  const email = pEmail || user.email;

  const myCourses = enrollmentsState.data ?? [];
  const orders = ordersState.data?.items ?? [];
  const invoices = invoicesState.data ?? [];
  const paidOrders = orders.filter((o) => o.status === "PAID");
  const gatewayEnabled = Boolean(gatewayState.data?.enabled);
  const mySeminars = state.seminars.filter((s) => user.seminars.includes(s.id));
  const myBookings = state.bookings.filter((b) => b.userId === user.id);
  const myReviews = state.reviews.filter((r) => r.userId === user.id);
  const counselor = COUNSELORS.find((c) => c.id === user.counselorId);
  const nextBooking = myBookings.find((b) => b.status === "accepted" || b.status === "pending");
  const doneCourses = myCourses.filter((c) => c.progress.percent >= 100);

  const resumePayment = async (order: ApiOrder) => {
    setPayingId(order.id);
    try {
      const init = await paymentsApi.payOrder(order.id, newIdempotencyKey("pay"));
      window.location.href = init.redirectUrl;
    } catch (err) {
      toast(err instanceof Error ? err.message : "اتصال به درگاه پرداخت ناموفق بود.", "err");
      setPayingId(null);
      ordersState.reload();
    }
  };

  const saveProfile = async () => {
    if (name.trim().length < 3) { toast("نام کوتاه است.", "err"); return; }
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) { toast("ایمیل معتبر نیست.", "err"); return; }
    try {
      await setProfile(name.trim(), email.trim());
    } catch { /* toast در store نمایش داده شد */ }
  };

  const stat = (label: string, value: string, accent: string) => (
    <div className="rounded-xl border border-slate-800 bg-ink2/70 p-5">
      <p className="text-xs font-bold text-slate-500">{label}</p>
      <p className={`mt-1.5 font-display text-3xl ${accent}`}>{value}</p>
    </div>
  );

  return (
    <section className="mx-auto min-h-screen max-w-7xl px-4 pb-24 pt-24 sm:px-6">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl text-slate-50 sm:text-4xl">داشبورد {user.name}</h1>
          <p className="mt-1 text-sm text-slate-500">عضویت از {jDate(user.joined)} · خوشحالیم که اینجایی 👋</p>
        </div>
        <div className="flex gap-2">
          <Link to="/courses" className="btn-saff"><IcPlus className="h-4 w-4" /> خرید دوره</Link>
          <button onClick={() => { logout(); nav("/"); }} className="btn-ghost"><IcOut className="h-4 w-4" /> خروج</button>
        </div>
      </div>

      <div className="grid gap-8 lg:grid-cols-[240px_1fr]">
        {/* سایدبار */}
        <aside className="flex gap-2 overflow-x-auto lg:flex-col lg:overflow-visible">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex shrink-0 cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-sm font-bold transition ${
                tab === t.id ? "border-turq/60 bg-turq/10 text-turq" : "border-slate-800 bg-ink2/60 text-slate-400 hover:border-slate-600 hover:text-slate-200"
              }`}
            >
              {t.ic}
              {t.label}
            </button>
          ))}
          {counselor && (
            <div className="mt-2 hidden rounded-xl border border-saff/30 bg-saff/5 p-4 lg:block">
              <p className="text-[11px] font-black text-saff">مشاور اختصاصی تو</p>
              <div className="mt-2 flex items-center gap-2.5">
                <Avatar name={counselor.name} className="h-10 w-10 text-xs" />
                <div>
                  <p className="text-sm font-black text-slate-100">{counselor.name}</p>
                  <p className="text-[10px] text-slate-500">{counselor.rank}</p>
                </div>
              </div>
              <Link to="/konkur" className="mt-3 block text-center text-xs font-black text-saff transition hover:text-amber-300">رزرو جلسهٔ بعدی ←</Link>
            </div>
          )}
        </aside>

        {/* محتوا */}
        <div>
          {tab === "overview" && (
            <div className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {stat("سفارش‌های پرداخت‌شده", fa(paidOrders.length), "text-saff")}
                {stat("دوره‌های فعال", fa(myCourses.length), "text-turq")}
                {stat("سمینارهای من", fa(mySeminars.length), "text-turq")}
                {stat("دورهٔ کامل‌شده", fa(doneCourses.length), "text-coral")}
              </div>

              {/* دوره‌های در حال پیشرفت */}
              <div className="rounded-xl border border-slate-800 bg-ink2/70 p-6">
                <div className="mb-4 flex items-center justify-between">
                  <h2 className="font-display text-xl text-slate-100">ادامهٔ یادگیری</h2>
                  <button onClick={() => setTab("courses")} className="cursor-pointer text-xs font-black text-turq transition hover:text-teal-300">همهٔ دوره‌ها ←</button>
                </div>
                {myCourses.length === 0 ? (
                  <p className="rounded-lg bg-ink p-5 text-sm text-slate-500">
                    هنوز دوره‌ای نگرفتی. <Link to="/courses" className="font-black text-saff">از اینجا شروع کن ←</Link>
                  </p>
                ) : (
                  <div className="space-y-4">
                    {myCourses.slice(0, 3).map((c) => {
                      const p = c.progress.percent;
                      return (
                        <div key={c.id} className="flex items-center gap-4 rounded-lg bg-ink p-4">
                          <img src={c.course.coverImageUrl || FIELD_IMG[c.course.field]} alt="" className="h-14 w-20 rounded-lg object-cover" />
                          <div className="flex-1">
                            <div className="flex items-center justify-between">
                              <Link to={`/learn/${c.course.slug}`} className="text-sm font-black text-slate-100 transition hover:text-turq">{c.course.title}</Link>
                              <span className={`text-xs font-black ${p >= 100 ? "text-saff" : "text-turq"}`}>{fa(p)}٪</span>
                            </div>
                            <Progress value={p} className="mt-2" />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                {/* مشاورهٔ بعدی */}
                <div className="rounded-xl border border-slate-800 bg-ink2/70 p-6">
                  <h2 className="font-display text-xl text-slate-100">مشاورهٔ بعدی</h2>
                  {nextBooking ? (
                    <div className="mt-4 flex items-center gap-4 rounded-lg bg-ink p-4">
                      <Avatar name={COUNSELORS.find((x) => x.id === nextBooking.counselorId)?.name ?? "مشاور"} className="h-12 w-12" />
                      <div className="flex-1">
                        <p className="text-sm font-black text-slate-100">{COUNSELORS.find((x) => x.id === nextBooking.counselorId)?.name}</p>
                        <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
                          <IcCalendar className="h-4 w-4 text-turq" /> {nextBooking.date} — ساعت {nextBooking.time} · {nextBooking.format}
                        </p>
                      </div>
                      <span className={`rounded-full px-3 py-1 text-[11px] font-black ${nextBooking.status === "accepted" ? "bg-turq/12 text-turq" : "bg-saff/12 text-saff"}`}>
                        {nextBooking.status === "accepted" ? "تأییدشده" : "در انتظار تأیید"}
                      </span>
                    </div>
                  ) : (
                    <p className="mt-4 rounded-lg bg-ink p-5 text-sm text-slate-500">
                      جلسه‌ای نداری. <Link to="/konkur" className="font-black text-saff">مشاوره رزرو کن ←</Link>
                    </p>
                  )}
                </div>

                {/* آخرین سفارش‌ها */}
                <div className="rounded-xl border border-slate-800 bg-ink2/70 p-6">
                  <div className="mb-4 flex items-center justify-between">
                    <h2 className="font-display text-xl text-slate-100">آخرین سفارش‌ها</h2>
                    <button onClick={() => setTab("wallet")} className="cursor-pointer text-xs font-black text-turq transition hover:text-teal-300">همهٔ پرداخت‌ها ←</button>
                  </div>
                  <div className="space-y-2.5">
                    {orders.slice(0, 3).map((order) => <OrderRow key={order.id} order={order} />)}
                    {orders.length === 0 && <p className="text-sm text-slate-500">هنوز سفارشی نداری.</p>}
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === "courses" && (
            <div className="space-y-4">
              {myCourses.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-700 p-14 text-center">
                  <p className="font-display text-2xl text-slate-300">هنوز دوره‌ای نداری</p>
                  <p className="mt-2 text-sm text-slate-500">دورهٔ تخصصی رشته‌ات را بگیر و از همین امروز شروع کن.</p>
                  <Link to="/courses" className="btn-saff mt-5">دیدن دوره‌ها</Link>
                </div>
              ) : (
                myCourses.map((c) => {
                  const p = c.progress.percent;
                  const fld = FIELDS.find((x) => x.id === c.course.field)!;
                  return (
                    <div key={c.id} className="flex flex-col gap-4 rounded-xl border border-slate-800 bg-ink2/70 p-5 sm:flex-row sm:items-center">
                      <img src={c.course.coverImageUrl || FIELD_IMG[c.course.field]} alt="" className="h-24 w-full rounded-lg object-cover sm:w-36" />
                      <div className="flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-display text-xl text-slate-100">{c.course.title}</h3>
                          <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-black ${fld.id === "exp" ? "bg-coral/12 text-coral" : fld.id === "math" ? "bg-turq/12 text-turq" : "bg-saff/12 text-saff"}`}>{fld.name}</span>
                          {p >= 100 && <span className="rounded-full bg-saff px-2.5 py-0.5 text-[10px] font-black text-ink">🎓 کامل شد</span>}
                        </div>
                        <p className="mt-1 text-xs text-slate-500">{c.course.teacherName} · {fa(c.course.durationHours)} ساعت</p>
                        <div className="mt-3 flex items-center gap-3">
                          <Progress value={p} className="flex-1" />
                          <span className="text-xs font-black text-turq">{fa(p)}٪</span>
                        </div>
                      </div>
                      <Link to={`/learn/${c.course.slug}`} className="btn-turq shrink-0 justify-center !py-2 text-sm">ادامهٔ دوره</Link>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {tab === "seminars" && (
            <div className="space-y-4">
              {mySeminars.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-700 p-14 text-center">
                  <p className="font-display text-2xl text-slate-300">در سمیناری ثبت‌نام نکرده‌ای</p>
                  <Link to="/seminars" className="btn-turq mt-5">دیدن سمینارها</Link>
                </div>
              ) : (
                mySeminars.map((s) => {
                  const st = seminarStatus(s);
                  return (
                    <div key={s.id} className="flex flex-col gap-4 rounded-xl border border-slate-800 bg-ink2/70 p-5 sm:flex-row sm:items-center">
                      <img src={FIELD_IMG[s.field]} alt="" className="h-20 w-full rounded-lg object-cover sm:w-32" />
                      <div className="flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-display text-xl text-slate-100">سمینار {s.title}</h3>
                          <StatusBadge status={st} />
                        </div>
                        <p className="mt-1 text-xs text-slate-500">{s.teacher} · {jDate(s.start)} ساعت {fa(new Date(s.start).getHours())}:{fa(String(new Date(s.start).getMinutes()).padStart(2, "0"))}</p>
                      </div>
                      <Link to={`/seminars/${s.id}`} className={`shrink-0 justify-center !py-2 text-sm ${st === "ended" ? "btn-saff" : "btn-turq"}`}>
                        {st === "ended" ? "شرکت در نظرسنجی" : "صفحهٔ سمینار"}
                      </Link>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {tab === "bookings" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-2xl text-slate-100">جلسات مشاوره</h2>
                <Link to="/konkur" className="btn-saff !py-2 text-sm"><IcPlus className="h-4 w-4" /> رزرو جدید</Link>
              </div>
              {myBookings.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-700 p-14 text-center text-slate-500">
                  هنوز جلسه‌ای رزرو نکرده‌ای؛ یک مشاور رتبه‌برتر می‌تواند مسیرت را کوتاه کند.
                </div>
              ) : (
                myBookings.map((b) => {
                  const c = COUNSELORS.find((x) => x.id === b.counselorId);
                  return (
                    <div key={b.id} className="flex flex-wrap items-center gap-4 rounded-xl border border-slate-800 bg-ink2/70 p-5">
                      <Avatar name={c?.name ?? "مشاور"} className="h-12 w-12" />
                      <div className="flex-1">
                        <p className="text-sm font-black text-slate-100">{c?.name} <span className="mr-1 text-xs font-normal text-slate-500">({c?.rank})</span></p>
                        <p className="mt-1 flex flex-wrap items-center gap-x-3 text-xs text-slate-500">
                          <span className="flex items-center gap-1"><IcCalendar className="h-3.5 w-3.5 text-turq" />{b.date} — {b.time}</span>
                          <span>{b.format}</span>
                          <span>پایه: {b.grade}</span>
                        </p>
                      </div>
                      <span className={`rounded-full px-3 py-1 text-[11px] font-black ${
                        b.status === "accepted" ? "bg-turq/12 text-turq" : b.status === "pending" ? "bg-saff/12 text-saff" : "bg-coral/12 text-coral"
                      }`}>
                        {b.status === "accepted" ? "تأییدشده" : b.status === "pending" ? "در انتظار تأیید" : "ردشده"}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {tab === "wallet" && (
            <div className="space-y-6">
              <div className="relative overflow-hidden rounded-2xl border border-saff/30 bg-gradient-to-l from-pine/80 to-ink2 p-7">
                <div className="pointer-events-none absolute -left-10 -top-10 h-40 w-40 rounded-full bg-saff/10 blur-2xl" />
                <p className="text-sm font-bold text-slate-400">مجموع پرداخت‌های موفق</p>
                <p className="mt-2 font-display text-5xl text-saff">
                  {money(paidOrders.reduce((sum, o) => sum + o.total, 0))}
                </p>
                <p className="mt-2 text-xs text-slate-500">
                  {fa(paidOrders.length)} سفارش پرداخت‌شده · {fa(invoices.length)} فاکتور صادرشده
                </p>
                {!gatewayEnabled && (
                  <p className="mt-4 rounded-lg border border-saff/30 bg-ink/60 px-4 py-3 text-xs leading-6 text-slate-400">
                    درگاه پرداخت آنلاین هنوز فعال نشده است؛ سفارش‌های در انتظار پرداخت پس از
                    فعال‌سازی درگاه قابل پرداخت می‌شوند.
                  </p>
                )}
              </div>
              <div className="rounded-xl border border-slate-800 bg-ink2/70 p-6">
                <h3 className="font-display text-xl text-slate-100">سفارش‌ها و فاکتورها</h3>
                {ordersState.loading ? (
                  <div className="mt-4 space-y-3">
                    <div className="h-16 animate-pulse rounded-lg bg-ink" />
                    <div className="h-16 animate-pulse rounded-lg bg-ink" />
                  </div>
                ) : ordersState.error ? (
                  <p className="mt-4 rounded-lg bg-ink p-4 text-sm text-coral">{ordersState.error}</p>
                ) : orders.length === 0 ? (
                  <p className="mt-4 rounded-lg bg-ink p-5 text-sm text-slate-500">
                    هنوز سفارشی نداری. <Link to="/courses" className="font-black text-saff">دیدن دوره‌ها ←</Link>
                  </p>
                ) : (
                  <div className="mt-4 space-y-3">
                    {orders.map((order) => (
                      <div key={order.id} className="rounded-xl border border-slate-800 bg-ink p-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <p className="text-sm font-black text-slate-100" dir="ltr">{order.orderNumber}</p>
                            <p className="mt-1 text-[11px] text-slate-500">
                              {jDate(new Date(order.createdAt).getTime())}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <OrderStatusBadge status={order.status} />
                            <span className="font-display text-lg text-saff">{money(order.total)}</span>
                          </div>
                        </div>
                        <div className="mt-3 space-y-1 border-t border-slate-800 pt-3 text-xs text-slate-400">
                          {order.items.map((item) => (
                            <p key={item.id}>• {item.title} — {money(item.unitPrice)}</p>
                          ))}
                        </div>
                        <div className="mt-3 flex flex-wrap gap-2">
                          {order.status === "PENDING" && (
                            <button
                              onClick={() => resumePayment(order)}
                              disabled={!gatewayEnabled || payingId === order.id}
                              className="btn-saff !py-1.5 text-xs disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {payingId === order.id ? "در حال اتصال…" : "پرداخت"}
                            </button>
                          )}
                          {order.invoice && (
                            <button
                              onClick={() => setInvoiceOrderId(order.id)}
                              className="btn-ghost !py-1.5 text-xs"
                            >
                              مشاهدهٔ فاکتور
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === "reviews" && (
            <div className="space-y-4">
              {myReviews.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-700 p-14 text-center text-slate-500">
                  هنوز نظری ثبت نکرده‌ای؛ بعد از هر دوره یا سمینار، نظرت به بقیه کمک می‌کند.
                </div>
              ) : (
                myReviews.map((r) => {
                  const target = r.kind === "course"
                    ? state.courses.find((c) => c.id === r.targetId)?.title
                    : `سمینار ${state.seminars.find((s) => s.id === r.targetId)?.title ?? ""}`;
                  return (
                    <div key={r.id} className="rounded-xl border border-slate-800 bg-ink2/70 p-5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-black text-slate-100">{target}</p>
                        <div className="flex items-center gap-3">
                          <Stars value={r.rating} size="w-3.5 h-3.5" />
                          <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-black ${r.approved ? "bg-turq/12 text-turq" : "bg-saff/12 text-saff"}`}>
                            {r.approved ? "منتشرشده" : "در انتظار تأیید"}
                          </span>
                        </div>
                      </div>
                      <p className="mt-2 text-sm leading-7 text-slate-400">{r.comment}</p>
                      <p className="mt-2 text-[11px] text-slate-600">{jDate(r.date)}</p>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {tab === "settings" && (
            <div className="max-w-lg space-y-4">
              <div className="rounded-xl border border-slate-800 bg-ink2/70 p-6">
                <h2 className="font-display text-xl text-slate-100">اطلاعات حساب</h2>
                <div className="mt-4 space-y-4">
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-bold text-slate-400">نام و نام خانوادگی</span>
                    <input value={name} onChange={(e) => setPName(e.target.value)} className="inp" />
                  </label>
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-bold text-slate-400">ایمیل</span>
                    <input value={email} onChange={(e) => setPEmail(e.target.value)} className="inp" dir="ltr" />
                  </label>
                  <button onClick={saveProfile} className="btn-turq"><IcCheck className="h-4 w-4" /> ذخیرهٔ تغییرات</button>
                </div>
              </div>
              <div className="rounded-xl border border-coral/30 bg-coral/5 p-6">
                <h2 className="font-display text-xl text-coral">خروج از حساب</h2>
                <p className="mt-2 text-sm text-slate-400">دوره‌ها و کیف پولت حفظ می‌شود؛ هر وقت خواستی برگرد.</p>
                <button onClick={() => { logout(); nav("/"); }} className="btn-ghost mt-4 !border-coral/40 !text-coral hover:!border-coral">
                  <IcOut className="h-4 w-4" /> خروج
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* مودال فاکتور */}
      <Modal
        open={Boolean(invoiceOrderId)}
        onClose={() => setInvoiceOrderId(null)}
        title="فاکتور سفارش"
      >
        {invoiceState.loading && <p className="text-sm text-slate-500">در حال بارگذاری فاکتور…</p>}
        {invoiceState.error && <p className="text-sm text-coral">{invoiceState.error}</p>}
        {invoiceState.data && (
          <div className="space-y-4 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-slate-500">شمارهٔ فاکتور</span>
              <span className="font-black text-slate-100" dir="ltr">{invoiceState.data.invoiceNumber}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">تاریخ صدور</span>
              <span className="text-slate-200">
                {jDate(new Date(invoiceState.data.issuedAt).getTime())}
              </span>
            </div>
            <div className="rounded-lg bg-ink p-3">
              {invoiceState.data.snapshot.items.map((item, index) => (
                <div key={index} className="flex items-center justify-between py-1 text-xs">
                  <span className="text-slate-300">{item.title}</span>
                  <span className="text-slate-200">{money(item.unitPrice)}</span>
                </div>
              ))}
              <div className="mt-2 flex items-center justify-between border-t border-slate-800 pt-2 font-black">
                <span className="text-slate-200">جمع کل</span>
                <span className="text-saff">{money(invoiceState.data.snapshot.total)}</span>
              </div>
            </div>
            {invoiceState.data.snapshot.payment && (
              <p className="text-[11px] text-slate-500">
                کد پیگیری پرداخت:{" "}
                <span dir="ltr">{invoiceState.data.snapshot.payment.refId ?? "—"}</span>
              </p>
            )}
          </div>
        )}
      </Modal>
    </section>
  );
}

const ORDER_STATUS: Record<ApiOrderStatus, { label: string; cls: string }> = {
  PENDING: { label: "در انتظار پرداخت", cls: "bg-saff/12 text-saff" },
  PAID: { label: "پرداخت‌شده", cls: "bg-turq/12 text-turq" },
  FAILED: { label: "ناموفق", cls: "bg-coral/12 text-coral" },
  CANCELED: { label: "لغوشده", cls: "bg-slate-700/60 text-slate-300" },
  REFUNDED: { label: "بازگشت‌وجه", cls: "bg-saff/12 text-saff" },
};

function OrderStatusBadge({ status }: { status: ApiOrderStatus }) {
  const meta = ORDER_STATUS[status] ?? { label: status, cls: "bg-slate-700/60 text-slate-300" };
  return (
    <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-black ${meta.cls}`}>
      {meta.label}
    </span>
  );
}

function OrderRow({ order }: { order: ApiOrder }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2">
      <div>
        <p className="text-xs font-bold text-slate-200">
          {order.items.map((item) => item.title).join("، ") || order.orderNumber}
        </p>
        <p className="text-[11px] text-slate-600">
          {jDate(new Date(order.createdAt).getTime())} · {ORDER_STATUS[order.status]?.label ?? order.status}
        </p>
      </div>
      <span className="shrink-0 font-display text-lg text-saff">{money(order.total)}</span>
    </div>
  );
}
