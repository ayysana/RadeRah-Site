import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import {
  COUNSELORS, FIELDS, REVENUE_MONTHS, fa, jDate, money, num, seminarStatus, uid,
  type Course, type FieldId, type Seminar,
} from "../lib/data";
import { useStore, type Review } from "../lib/store";
import {
  Avatar, FieldTag, IcBook, IcChart, IcCheck, IcEdit, IcHeadset, IcMic, IcMsg,
  IcOut, IcPlus, IcTrash, IcTrend, IcUsers, IcWallet, IcX, Modal, Stars,
} from "../lib/ui";

type Tab = "overview" | "users" | "courses" | "seminars" | "reviews" | "bookings" | "messages";

const TABS: { id: Tab; label: string; ic: React.ReactNode }[] = [
  { id: "overview", label: "آمار کلی", ic: <IcChart className="h-5 w-5" /> },
  { id: "users", label: "کاربران", ic: <IcUsers className="h-5 w-5" /> },
  { id: "courses", label: "دوره‌ها", ic: <IcBook className="h-5 w-5" /> },
  { id: "seminars", label: "سمینارها", ic: <IcMic className="h-5 w-5" /> },
  { id: "reviews", label: "نظرات", ic: <IcMsg className="h-5 w-5" /> },
  { id: "bookings", label: "مشاوره‌ها", ic: <IcHeadset className="h-5 w-5" /> },
  { id: "messages", label: "پیام‌ها", ic: <IcMsg className="h-5 w-5" /> },
];

const D = 86_400_000;
const H = 3_600_000;

export default function Admin() {
  const {
    state, user, logout, setBalance, toggleBlock, saveCourse, delCourse,
    saveSeminar, delSeminar, approveReview, delReview, setBookingStatus, toast,
  } = useStore();
  const nav = useNavigate();
  const [tab, setTab] = useState<Tab>("overview");

  /* فرم دوره */
  const [courseForm, setCourseForm] = useState<Course | null>(null);
  const [courseIsNew, setCourseIsNew] = useState(false);
  /* فرم سمینار */
  const [semForm, setSemForm] = useState<Seminar | null>(null);
  const [semIsNew, setSemIsNew] = useState(false);
  const [semStatus, setSemStatus] = useState<"ended" | "live" | "upcoming">("upcoming");
  /* تنظیم موجودی کاربر */
  const [balUser, setBalUser] = useState<string | null>(null);
  const [balAmount, setBalAmount] = useState("");

  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== "admin") return <Navigate to="/dashboard" replace />;

  const revenue =
    state.users.reduce((s, u) => s + u.history.filter((h) => h.amount < 0).reduce((x, h) => x - h.amount, 0), 0) +
    state.bookings.reduce((s, b) => s + b.price, 0);
  const enrollments = state.users.reduce((s, u) => s + u.enrolled.length + u.seminars.length, 0);
  const approved = state.reviews.filter((r) => r.approved);
  const avgAll = approved.length ? approved.reduce((s, r) => s + r.rating, 0) / approved.length : 0;
  const maxRev = Math.max(...REVENUE_MONTHS.map((x) => x.v));
  const pendingReviews = state.reviews.filter((r) => !r.approved);

  const openCourse = (c?: Course) => {
    if (c) { setCourseForm({ ...c }); setCourseIsNew(false); }
    else {
      setCourseIsNew(true);
      setCourseForm({
        id: uid(), title: "", field: "exp", teacher: "", teacherBio: "", desc: "",
        price: 1_500_000, oldPrice: 2_000_000, hours: 100, students: 0, rating: 4.5,
        lessons: [{
          id: uid(), title: "درس اول", teacher: "", teacherBio: "", hours: 20,
          outcomes: ["تسلط بر مبانی"], videos: [{ id: uid(), t: "جلسهٔ ۱ — معرفی", dur: 60, free: true }],
          classes: [{ id: uid(), day: "شنبه", time: "۱۸:۰۰", ts: Date.now() + 3 * D }],
        }],
      });
    }
  };

  const openSem = (s?: Seminar) => {
    if (s) { setSemForm({ ...s }); setSemIsNew(false); setSemStatus(seminarStatus(s)); }
    else {
      setSemIsNew(true);
      setSemStatus("upcoming");
      setSemForm({
        id: uid(), title: "", field: "exp", teacher: "", teacherBio: "", intro: "",
        duration: 90, capacity: 300, registered: 0, price: 45_000,
        start: Date.now() + 3 * D, end: Date.now() + 3 * D + 90 * H,
        agenda: [
          { t: "معرفی کلی رشته", d: "چیست و برای چه کسانی مناسب است." },
          { t: "محیط کار و درآمد", d: "بازار کار واقعی و بازهٔ درآمدی." },
          { t: "پرسش و پاسخ زنده", d: "پاسخ به سؤال‌های شرکت‌کنندگان." },
        ],
      });
    }
  };

  const saveSemWithStatus = () => {
    if (!semForm) return;
    const now = Date.now();
    const [st, en] =
      semStatus === "ended" ? [now - 3 * D, now - 3 * D + semForm.duration * H / 60] :
      semStatus === "live" ? [now - H, now + H] :
      [now + 3 * D, now + 3 * D + semForm.duration * H / 60];
    saveSeminar({ ...semForm, start: st, end: en });
    setSemForm(null);
  };

  const applyBalance = () => {
    const v = parseInt(balAmount.replace(/[^\d-]/g, ""), 10);
    if (!balUser || !v || v === 0) { toast("مبلغ معتبر وارد کن (مثبت یا منفی).", "err"); return; }
    setBalance(balUser, v);
    setBalUser(null); setBalAmount("");
  };

  const targetName = (r: Review): string =>
    r.kind === "course"
      ? state.courses.find((c) => c.id === r.targetId)?.title ?? "دورهٔ حذف‌شده"
      : `سمینار ${state.seminars.find((s) => s.id === r.targetId)?.title ?? "حذف‌شده"}`;

  return (
    <section className="mx-auto min-h-screen max-w-7xl px-4 pb-24 pt-24 sm:px-6">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-3 font-display text-3xl text-slate-50 sm:text-4xl">
            پنل مدیریت
            <span className="rounded-full bg-coral/12 px-3 py-1 text-xs font-black text-coral">دسترسی کامل</span>
          </h1>
          <p className="mt-1 text-sm text-slate-500">مدیریت دوره‌ها، سمینارها، کاربران و درآمد رَدِ راه</p>
        </div>
        <button onClick={() => { logout(); nav("/"); }} className="btn-ghost"><IcOut className="h-4 w-4" /> خروج</button>
      </div>

      <div className="grid gap-8 lg:grid-cols-[230px_1fr]">
        <aside className="flex gap-2 overflow-x-auto lg:flex-col lg:overflow-visible">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex shrink-0 cursor-pointer items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm font-bold transition ${
                tab === t.id ? "border-coral/50 bg-coral/10 text-coral" : "border-slate-800 bg-ink2/60 text-slate-400 hover:border-slate-600 hover:text-slate-200"
              }`}
            >
              <span className="flex items-center gap-3">{t.ic}{t.label}</span>
              {t.id === "reviews" && pendingReviews.length > 0 && (
                <span className="rounded-full bg-saff px-2 py-0.5 text-[10px] font-black text-ink">{fa(pendingReviews.length)}</span>
              )}
            </button>
          ))}
        </aside>

        <div>
          {/* ===== آمار ===== */}
          {tab === "overview" && (
            <div className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  { l: "درآمد کل", v: money(revenue), c: "text-saff" },
                  { l: "کاربران ثبت‌شده", v: fa(state.users.filter((u) => u.role === "user").length), c: "text-turq" },
                  { l: "ثبت‌نام دوره و سمینار", v: fa(enrollments), c: "text-turq" },
                  { l: "میانگین امتیاز", v: fa(avgAll.toFixed(1)), c: "text-coral" },
                ].map((s) => (
                  <div key={s.l} className="rounded-xl border border-slate-800 bg-ink2/70 p-5">
                    <p className="text-xs font-bold text-slate-500">{s.l}</p>
                    <p className={`mt-1.5 font-display text-2xl ${s.c}`}>{s.v}</p>
                  </div>
                ))}
              </div>

              <div className="rounded-xl border border-slate-800 bg-ink2/70 p-6">
                <h2 className="flex items-center gap-2 font-display text-xl text-slate-100">
                  <IcTrend className="h-5 w-5 text-turq" /> درآمد ۸ ماه اخیر (میلیون تومان)
                </h2>
                <div className="mt-6 flex h-48 items-end gap-3" dir="ltr">
                  {REVENUE_MONTHS.map((m, i) => (
                    <div key={m.m} className="group flex flex-1 flex-col items-center gap-2" dir="rtl">
                      <span className="text-[10px] font-black text-slate-500 opacity-0 transition group-hover:opacity-100">{num(m.v)}</span>
                      <div
                        className={`w-full rounded-t-lg transition-all duration-500 group-hover:opacity-100 ${m.v === maxRev ? "bg-saff" : "bg-turq/70"}`}
                        style={{ height: `${(m.v / maxRev) * 100}%`, animation: `tickPop .6s ${i * 60}ms cubic-bezier(.22,1,.36,1) both` }}
                      />
                      <span className="text-[10px] font-bold text-slate-500">{m.m}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-slate-800 bg-ink2/70 p-6">
                <h2 className="font-display text-xl text-slate-100">آخرین رزروهای مشاوره</h2>
                <div className="mt-4 space-y-2.5">
                  {state.bookings.slice(0, 4).map((b) => (
                    <div key={b.id} className="flex items-center justify-between gap-3 rounded-lg bg-ink p-3.5 text-sm">
                      <span className="font-bold text-slate-200">{b.userName}</span>
                      <span className="hidden text-xs text-slate-500 sm:block">{COUNSELORS.find((x) => x.id === b.counselorId)?.name} · {b.date}</span>
                      <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-black ${
                        b.status === "accepted" ? "bg-turq/12 text-turq" : b.status === "pending" ? "bg-saff/12 text-saff" : "bg-coral/12 text-coral"
                      }`}>
                        {b.status === "accepted" ? "تأییدشده" : b.status === "pending" ? "در انتظار" : "ردشده"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ===== کاربران ===== */}
          {tab === "users" && (
            <div className="overflow-x-auto rounded-xl border border-slate-800 bg-ink2/70">
              <table className="w-full min-w-[720px] text-sm">
                <thead>
                  <tr className="border-b border-slate-800 text-right text-xs text-slate-500">
                    <th className="p-4 font-bold">کاربر</th>
                    <th className="p-4 font-bold">موجودی</th>
                    <th className="p-4 font-bold">دوره‌ها</th>
                    <th className="p-4 font-bold">عضویت</th>
                    <th className="p-4 font-bold">وضعیت</th>
                    <th className="p-4 font-bold">عملیات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {state.users.filter((u) => u.role !== "admin").map((u) => (
                    <tr key={u.id} className="transition hover:bg-ink">
                      <td className="p-4">
                        <div className="flex items-center gap-3">
                          <Avatar name={u.name} className="h-9 w-9 text-xs" />
                          <div>
                            <p className="font-black text-slate-100">{u.name}</p>
                            <p className="text-[11px] text-slate-500" dir="ltr">{u.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="p-4 font-bold text-saff">{money(u.balance)}</td>
                      <td className="p-4 text-slate-300">{fa(u.enrolled.length)} دوره · {fa(u.seminars.length)} سمینار</td>
                      <td className="p-4 text-xs text-slate-500">{jDate(u.joined)}</td>
                      <td className="p-4">
                        {u.blocked
                          ? <span className="rounded-full bg-coral/12 px-2.5 py-1 text-[10px] font-black text-coral">مسدود</span>
                          : <span className="rounded-full bg-turq/12 px-2.5 py-1 text-[10px] font-black text-turq">فعال</span>}
                      </td>
                      <td className="p-4">
                        <div className="flex gap-1.5">
                          <button onClick={() => { setBalUser(u.id); setBalAmount(""); }} className="cursor-pointer rounded-lg border border-slate-700 p-2 text-slate-400 transition hover:border-saff hover:text-saff" title="تنظیم موجودی">
                            <IcWallet className="h-4 w-4" />
                          </button>
                          <button onClick={() => toggleBlock(u.id)} className={`cursor-pointer rounded-lg border p-2 transition ${u.blocked ? "border-turq/50 text-turq" : "border-slate-700 text-slate-400 hover:border-coral hover:text-coral"}`} title={u.blocked ? "آزادسازی" : "مسدودسازی"}>
                            {u.blocked ? <IcCheck className="h-4 w-4" /> : <IcX className="h-4 w-4" />}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* ===== دوره‌ها ===== */}
          {tab === "courses" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-2xl text-slate-100">مدیریت دوره‌ها ({fa(state.courses.length)})</h2>
                <button onClick={() => openCourse()} className="btn-saff !py-2 text-sm"><IcPlus className="h-4 w-4" /> دورهٔ جدید</button>
              </div>
              <div className="space-y-3">
                {state.courses.map((c) => {
                  const fld = FIELDS.find((x) => x.id === c.field)!;
                  return (
                    <div key={c.id} className="flex flex-wrap items-center gap-4 rounded-xl border border-slate-800 bg-ink2/70 p-4">
                      <FieldTag f={c.field} name={fld.name} />
                      <div className="flex-1">
                        <p className="font-black text-slate-100">{c.title}</p>
                        <p className="text-[11px] text-slate-500">{c.teacher} · {money(c.price)} · {fa(c.lessons.length)} درس</p>
                      </div>
                      <button onClick={() => openCourse(c)} className="cursor-pointer rounded-lg border border-slate-700 p-2 text-slate-400 transition hover:border-turq hover:text-turq" title="ویرایش">
                        <IcEdit className="h-4 w-4" />
                      </button>
                      <button onClick={() => delCourse(c.id)} className="cursor-pointer rounded-lg border border-slate-700 p-2 text-slate-400 transition hover:border-coral hover:text-coral" title="حذف">
                        <IcTrash className="h-4 w-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ===== سمینارها ===== */}
          {tab === "seminars" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-2xl text-slate-100">مدیریت سمینارها ({fa(state.seminars.length)})</h2>
                <button onClick={() => openSem()} className="btn-saff !py-2 text-sm"><IcPlus className="h-4 w-4" /> سمینار جدید</button>
              </div>
              <div className="space-y-3">
                {state.seminars.map((s) => {
                  const st = seminarStatus(s);
                  const fld = FIELDS.find((x) => x.id === s.field)!;
                  return (
                    <div key={s.id} className="flex flex-wrap items-center gap-4 rounded-xl border border-slate-800 bg-ink2/70 p-4">
                      <FieldTag f={s.field} name={fld.name} />
                      <div className="flex-1">
                        <p className="font-black text-slate-100">سمینار {s.title}</p>
                        <p className="text-[11px] text-slate-500">{s.teacher} · {jDate(s.start)} · {fa(s.registered)} ثبت‌نام</p>
                      </div>
                      <span className={`rounded-full px-2.5 py-1 text-[10px] font-black ${
                        st === "live" ? "bg-coral/12 text-coral" : st === "upcoming" ? "bg-turq/12 text-turq" : "bg-slate-700/60 text-slate-300"
                      }`}>
                        {st === "live" ? "زنده" : st === "upcoming" ? "به‌زودی" : "پایان‌یافته"}
                      </span>
                      <button onClick={() => openSem(s)} className="cursor-pointer rounded-lg border border-slate-700 p-2 text-slate-400 transition hover:border-turq hover:text-turq" title="ویرایش">
                        <IcEdit className="h-4 w-4" />
                      </button>
                      <button onClick={() => delSeminar(s.id)} className="cursor-pointer rounded-lg border border-slate-700 p-2 text-slate-400 transition hover:border-coral hover:text-coral" title="حذف">
                        <IcTrash className="h-4 w-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ===== نظرات ===== */}
          {tab === "reviews" && (
            <div className="space-y-3">
              <h2 className="font-display text-2xl text-slate-100">مدیریت نظرات ({fa(state.reviews.length)})</h2>
              {state.reviews.length === 0 && <p className="rounded-xl border border-dashed border-slate-700 p-10 text-center text-slate-500">نظری ثبت نشده.</p>}
              {state.reviews.map((r) => (
                <div key={r.id} className={`rounded-xl border p-5 ${r.approved ? "border-slate-800 bg-ink2/70" : "border-saff/40 bg-saff/5"}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <Avatar name={r.userName} className="h-9 w-9 text-xs" />
                      <div>
                        <p className="text-sm font-black text-slate-100">{r.userName} <span className="mr-1 text-[11px] font-normal text-slate-500">→ {targetName(r)}</span></p>
                        <p className="text-[11px] text-slate-600">{jDate(r.date)} · {r.kind === "course" ? "دوره" : "سمینار"}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Stars value={r.rating} size="w-3.5 h-3.5" />
                      <button
                        onClick={() => approveReview(r.id, !r.approved)}
                        className={`cursor-pointer rounded-lg border px-3 py-1.5 text-[11px] font-black transition ${r.approved ? "border-slate-600 text-slate-400 hover:border-saff hover:text-saff" : "border-turq/50 bg-turq/10 text-turq"}`}
                      >
                        {r.approved ? "لغو تأیید" : "تأیید و انتشار"}
                      </button>
                      <button onClick={() => delReview(r.id)} className="cursor-pointer rounded-lg border border-slate-700 p-1.5 text-slate-400 transition hover:border-coral hover:text-coral" title="حذف">
                        <IcTrash className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                  <p className="mt-3 text-sm leading-7 text-slate-400">{r.comment}</p>
                </div>
              ))}
            </div>
          )}

          {/* ===== مشاوره‌ها ===== */}
          {tab === "bookings" && (
            <div className="space-y-3">
              <h2 className="font-display text-2xl text-slate-100">رزروهای مشاوره ({fa(state.bookings.length)})</h2>
              {state.bookings.map((b) => (
                <div key={b.id} className="flex flex-wrap items-center gap-4 rounded-xl border border-slate-800 bg-ink2/70 p-4">
                  <Avatar name={b.userName} className="h-10 w-10 text-xs" />
                  <div className="flex-1">
                    <p className="text-sm font-black text-slate-100">{b.userName} <span className="text-[11px] font-normal text-slate-500">با {COUNSELORS.find((x) => x.id === b.counselorId)?.name}</span></p>
                    <p className="text-[11px] text-slate-500">{b.date} — {b.time} · {b.format} · پایهٔ {b.grade} · {money(b.price)}</p>
                  </div>
                  {b.status === "pending" ? (
                    <div className="flex gap-2">
                      <button onClick={() => setBookingStatus(b.id, "accepted")} className="btn-turq !px-3 !py-1.5 text-xs">تأیید</button>
                      <button onClick={() => setBookingStatus(b.id, "rejected")} className="btn-ghost !px-3 !py-1.5 !text-coral !border-coral/40 text-xs">رد</button>
                    </div>
                  ) : (
                    <span className={`rounded-full px-3 py-1 text-[11px] font-black ${b.status === "accepted" ? "bg-turq/12 text-turq" : "bg-coral/12 text-coral"}`}>
                      {b.status === "accepted" ? "تأییدشده" : "ردشده"}
                    </span>
                  )}
                </div>
              ))}
              {state.bookings.length === 0 && <p className="rounded-xl border border-dashed border-slate-700 p-10 text-center text-slate-500">رزروی ثبت نشده.</p>}
            </div>
          )}

          {/* ===== پیام‌ها ===== */}
          {tab === "messages" && (
            <div className="space-y-3">
              <h2 className="font-display text-2xl text-slate-100">صندوق پیام‌ها ({fa(state.messages.length)})</h2>
              {state.messages.map((m) => (
                <div key={m.id} className="rounded-xl border border-slate-800 bg-ink2/70 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-black text-slate-100">{m.subject}</p>
                    <p className="text-[11px] text-slate-600">{jDate(m.date)}</p>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500">{m.name} — <span dir="ltr">{m.email}</span></p>
                  <p className="mt-2 text-sm leading-7 text-slate-400">{m.body}</p>
                </div>
              ))}
              {state.messages.length === 0 && <p className="rounded-xl border border-dashed border-slate-700 p-10 text-center text-slate-500">پیامی نیست.</p>}
            </div>
          )}
        </div>
      </div>

      {/* مودال ویرایش دوره */}
      <Modal open={!!courseForm} onClose={() => setCourseForm(null)} title={courseIsNew ? "دورهٔ جدید" : "ویرایش دوره"} wide>
        {courseForm && (
          <div className="space-y-4">
            <label className="block">
              <span className="mb-1.5 block text-xs font-bold text-slate-400">عنوان دوره</span>
              <input value={courseForm.title} onChange={(e) => setCourseForm({ ...courseForm, title: e.target.value })} className="inp" />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="mb-1.5 block text-xs font-bold text-slate-400">رشته</span>
                <select value={courseForm.field} onChange={(e) => setCourseForm({ ...courseForm, field: e.target.value as FieldId })} className="inp cursor-pointer">
                  {FIELDS.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                </select>
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-bold text-slate-400">مدرس اصلی</span>
                <input value={courseForm.teacher} onChange={(e) => setCourseForm({ ...courseForm, teacher: e.target.value })} className="inp" />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-bold text-slate-400">قیمت (تومان)</span>
                <input value={courseForm.price} onChange={(e) => setCourseForm({ ...courseForm, price: +e.target.value || 0 })} className="inp" dir="ltr" inputMode="numeric" />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-bold text-slate-400">قیمت قبل (تومان)</span>
                <input value={courseForm.oldPrice} onChange={(e) => setCourseForm({ ...courseForm, oldPrice: +e.target.value || 0 })} className="inp" dir="ltr" inputMode="numeric" />
              </label>
            </div>
            <label className="block">
              <span className="mb-1.5 block text-xs font-bold text-slate-400">معرفی مدرس</span>
              <input value={courseForm.teacherBio} onChange={(e) => setCourseForm({ ...courseForm, teacherBio: e.target.value })} className="inp" />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-bold text-slate-400">توضیح دوره</span>
              <textarea value={courseForm.desc} onChange={(e) => setCourseForm({ ...courseForm, desc: e.target.value })} rows={3} className="inp resize-none" />
            </label>
            <label className="flex items-center gap-2 text-sm font-bold text-slate-300">
              <input type="checkbox" checked={!!courseForm.featured} onChange={(e) => setCourseForm({ ...courseForm, featured: e.target.checked })} className="h-4 w-4 accent-amber-400" />
              به‌عنوان «پیشنهاد ویژه» در صفحهٔ اصلی نمایش داده شود
            </label>
            <div className="flex gap-2 border-t border-slate-800 pt-4">
              <button
                onClick={() => {
                  if (courseForm.title.trim().length < 3) { toast("عنوان دوره را بنویس.", "err"); return; }
                  saveCourse(courseForm); setCourseForm(null);
                }}
                className="btn-saff flex-1 justify-center"
              >
                ذخیرهٔ دوره
              </button>
              <button onClick={() => setCourseForm(null)} className="btn-ghost">انصراف</button>
            </div>
          </div>
        )}
      </Modal>

      {/* مودال ویرایش سمینار */}
      <Modal open={!!semForm} onClose={() => setSemForm(null)} title={semIsNew ? "سمینار جدید" : "ویرایش سمینار"} wide>
        {semForm && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="mb-1.5 block text-xs font-bold text-slate-400">نام رشته</span>
                <input value={semForm.title} onChange={(e) => setSemForm({ ...semForm, title: e.target.value })} className="inp" />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-bold text-slate-400">رشتهٔ کنکوری</span>
                <select value={semForm.field} onChange={(e) => setSemForm({ ...semForm, field: e.target.value as FieldId })} className="inp cursor-pointer">
                  {FIELDS.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                </select>
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-bold text-slate-400">استاد سمینار</span>
                <input value={semForm.teacher} onChange={(e) => setSemForm({ ...semForm, teacher: e.target.value })} className="inp" />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-bold text-slate-400">وضعیت</span>
                <select value={semStatus} onChange={(e) => setSemStatus(e.target.value as typeof semStatus)} className="inp cursor-pointer">
                  <option value="upcoming">به‌زودی</option>
                  <option value="live">در حال برگزاری</option>
                  <option value="ended">پایان‌یافته</option>
                </select>
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-bold text-slate-400">مدت (دقیقه)</span>
                <input value={semForm.duration} onChange={(e) => setSemForm({ ...semForm, duration: +e.target.value || 0 })} className="inp" dir="ltr" inputMode="numeric" />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-bold text-slate-400">هزینه (تومان، ۰ = رایگان)</span>
                <input value={semForm.price} onChange={(e) => setSemForm({ ...semForm, price: +e.target.value || 0 })} className="inp" dir="ltr" inputMode="numeric" />
              </label>
            </div>
            <label className="block">
              <span className="mb-1.5 block text-xs font-bold text-slate-400">معرفی استاد</span>
              <input value={semForm.teacherBio} onChange={(e) => setSemForm({ ...semForm, teacherBio: e.target.value })} className="inp" />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-bold text-slate-400">توضیح مختصر رشته</span>
              <textarea value={semForm.intro} onChange={(e) => setSemForm({ ...semForm, intro: e.target.value })} rows={3} className="inp resize-none" />
            </label>
            <div className="flex gap-2 border-t border-slate-800 pt-4">
              <button
                onClick={() => {
                  if (semForm.title.trim().length < 2) { toast("نام رشته را بنویس.", "err"); return; }
                  saveSemWithStatus();
                }}
                className="btn-saff flex-1 justify-center"
              >
                ذخیرهٔ سمینار
              </button>
              <button onClick={() => setSemForm(null)} className="btn-ghost">انصراف</button>
            </div>
          </div>
        )}
      </Modal>

      {/* مودال تنظیم موجودی */}
      <Modal open={!!balUser} onClose={() => setBalUser(null)} title="تنظیم موجودی کاربر">
        <p className="text-sm text-slate-400">
          مبلغ را به تومان وارد کن؛ برای کسر، عدد منفی بنویس.
          {balUser && <span className="mr-1 font-black text-slate-200">({state.users.find((u) => u.id === balUser)?.name})</span>}
        </p>
        <input value={balAmount} onChange={(e) => setBalAmount(e.target.value)} className="inp mt-3" dir="ltr" placeholder="مثلاً 500000 یا -200000" inputMode="numeric" />
        <button onClick={applyBalance} className="btn-saff mt-4 w-full justify-center">اعمال تغییر</button>
      </Modal>

      <div className="mt-10 text-center text-xs text-slate-600">
        <Link to="/" className="transition hover:text-turq">بازگشت به سایت ←</Link>
      </div>
    </section>
  );
}
