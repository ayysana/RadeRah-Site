import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import {
  COUNSELORS, FIELDS, FIELD_IMG, fa, jDate, money, num, seminarStatus, type FieldId,
} from "../lib/data";
import { useAsync } from "../lib/hooks";
import { platform } from "../lib/platform";
import { useStore, type WalletTx } from "../lib/store";
import {
  Avatar, IcArrow, IcBook, IcCalendar, IcCard, IcChart, IcCheck, IcHeadset, IcMsg,
  IcOut, IcPlus, IcTarget, IcUsers, IcWallet, Modal, Progress, Stars, StatusBadge,
} from "../lib/ui";

type Tab = "overview" | "courses" | "seminars" | "bookings" | "wallet" | "reviews" | "settings";

const TABS: { id: Tab; label: string; ic: React.ReactNode }[] = [
  { id: "overview", label: "نمای کلی", ic: <IcChart className="h-5 w-5" /> },
  { id: "courses", label: "دوره‌های من", ic: <IcBook className="h-5 w-5" /> },
  { id: "seminars", label: "سمینارهای من", ic: <IcUsers className="h-5 w-5" /> },
  { id: "bookings", label: "مشاوره‌ها", ic: <IcHeadset className="h-5 w-5" /> },
  { id: "wallet", label: "کیف پول", ic: <IcWallet className="h-5 w-5" /> },
  { id: "reviews", label: "نظرات من", ic: <IcMsg className="h-5 w-5" /> },
  { id: "settings", label: "تنظیمات", ic: <IcTarget className="h-5 w-5" /> },
];

const PRESETS = [200_000, 500_000, 1_000_000, 2_000_000];

export default function Dashboard() {
  const { state, user, logout, addFunds, setProfile, toast } = useStore();
  const nav = useNavigate();
  const [tab, setTab] = useState<Tab>("overview");
  const [fundOpen, setFundOpen] = useState(false);
  const [amount, setAmount] = useState(500_000);
  const [custom, setCustom] = useState("");
  const [paying, setPaying] = useState(false);
  const [pName, setPName] = useState("");
  const [pEmail, setPEmail] = useState("");
  const enrollmentsState = useAsync(() => platform.myEnrollments(), []);

  if (!user) return <Navigate to="/login" replace />;
  const name = pName || user.name;
  const email = pEmail || user.email;

  const myCourses = enrollmentsState.data ?? [];
  const mySeminars = state.seminars.filter((s) => user.seminars.includes(s.id));
  const myBookings = state.bookings.filter((b) => b.userId === user.id);
  const myReviews = state.reviews.filter((r) => r.userId === user.id);
  const counselor = COUNSELORS.find((c) => c.id === user.counselorId);
  const nextBooking = myBookings.find((b) => b.status === "accepted" || b.status === "pending");
  const doneCourses = myCourses.filter((c) => c.progress.percent >= 100);

  const pay = () => {
    const val = custom ? parseInt(custom.replace(/[^\d]/g, ""), 10) : amount;
    if (!val || val < 10_000) { toast("حداقل مبلغ شارژ ۱۰ هزار تومان است.", "err"); return; }
    setPaying(true);
    setTimeout(() => {
      addFunds(val);
      setPaying(false);
      setFundOpen(false);
      setCustom("");
    }, 1300);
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
          <button onClick={() => setFundOpen(true)} className="btn-saff"><IcPlus className="h-4 w-4" /> شارژ کیف پول</button>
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
                {stat("موجودی کیف پول", money(user.balance), "text-saff")}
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

                {/* آخرین تراکنش‌ها */}
                <div className="rounded-xl border border-slate-800 bg-ink2/70 p-6">
                  <div className="mb-4 flex items-center justify-between">
                    <h2 className="font-display text-xl text-slate-100">آخرین تراکنش‌ها</h2>
                    <button onClick={() => setTab("wallet")} className="cursor-pointer text-xs font-black text-turq transition hover:text-teal-300">کیف پول ←</button>
                  </div>
                  <div className="space-y-2.5">
                    {user.history.slice(0, 3).map((h) => <TxRow key={h.id} h={h} />)}
                    {user.history.length === 0 && <p className="text-sm text-slate-500">تراکنشی نداری.</p>}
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
                <p className="text-sm font-bold text-slate-400">موجودی فعلی کیف پول</p>
                <p className="mt-2 font-display text-5xl text-saff">{money(user.balance)}</p>
                <button onClick={() => setFundOpen(true)} className="btn-saff mt-5"><IcCard className="h-5 w-5" /> شارژ از درگاه بانکی</button>
              </div>
              <div className="rounded-xl border border-slate-800 bg-ink2/70 p-6">
                <h3 className="font-display text-xl text-slate-100">تاریخچهٔ تراکنش‌ها</h3>
                <div className="mt-4 divide-y divide-slate-800">
                  {user.history.map((h) => <TxRow key={h.id} h={h} big />)}
                  {user.history.length === 0 && <p className="py-4 text-sm text-slate-500">تراکنشی ثبت نشده.</p>}
                </div>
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

      {/* مودال شارژ کیف پول */}
      <Modal open={fundOpen} onClose={() => !paying && setFundOpen(false)} title="شارژ کیف پول">
        <div className="grid grid-cols-2 gap-2.5">
          {PRESETS.map((p) => (
            <button
              key={p}
              onClick={() => { setAmount(p); setCustom(""); }}
              className={`cursor-pointer rounded-lg border px-3 py-3 text-sm font-black transition ${
                !custom && amount === p ? "border-saff bg-saff/12 text-saff" : "border-slate-700 text-slate-300 hover:border-slate-500"
              }`}
            >
              {num(p)} تومان
            </button>
          ))}
        </div>
        <label className="mt-4 block">
          <span className="mb-1.5 block text-xs font-bold text-slate-400">یا مبلغ دلخواه (تومان)</span>
          <input value={custom} onChange={(e) => setCustom(e.target.value)} className="inp" dir="ltr" placeholder="مثلاً 750000" inputMode="numeric" />
        </label>
        <button onClick={pay} disabled={paying} className="btn-saff mt-5 w-full justify-center py-3 disabled:cursor-wait disabled:opacity-70">
          {paying ? "در حال اتصال به درگاه بانک…" : <><IcCard className="h-5 w-5" /> پرداخت امن</>}
        </button>
        <p className="mt-3 text-center text-[11px] text-slate-600">پرداخت آزمایشی (دمو) — هیچ پول واقعی جابه‌جا نمی‌شود.</p>
      </Modal>
    </section>
  );
}

function TxRow({ h, big = false }: { h: WalletTx; big?: boolean }) {
  const plus = h.amount > 0;
  return (
    <div className={`flex items-center justify-between gap-3 ${big ? "py-3.5" : "py-2"}`}>
      <div>
        <p className={`font-bold text-slate-200 ${big ? "text-sm" : "text-xs"}`}>{h.title}</p>
        <p className="text-[11px] text-slate-600">{jDate(h.date)}</p>
      </div>
      <span className={`shrink-0 font-display text-lg ${plus ? "text-turq" : "text-coral"}`}>
        {plus ? "+" : "−"}{money(Math.abs(h.amount))}
      </span>
    </div>
  );
}
