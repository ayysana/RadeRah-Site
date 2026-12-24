import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  FIELDS, FIELD_IMG, courseTotalVideos, fa, jDate, money, weekDay, type FieldId,
} from "../lib/data";
import { avgRating, courseProgress, enrollCount, useStore } from "../lib/store";
import {
  Avatar, FieldTag, IcArrow, IcBook, IcCalendar, IcCheck, IcChev, IcClock, IcFilm,
  IcHeadset, IcLock, IcPlay, IcShield, IcSpark, IcUsers, Progress, Reveal,
  SectionHead, Stars,
} from "../lib/ui";

/* ---------- لیست دوره‌ها ---------- */
export function Courses() {
  const { state } = useStore();
  const [field, setField] = useState<FieldId | "all">("all");

  const list = useMemo(
    () => state.courses.filter((c) => field === "all" || c.field === field),
    [state.courses, field],
  );

  return (
    <>
      <section className="dotgrid relative overflow-hidden pb-12 pt-28">
        <div className="pointer-events-none absolute -left-24 top-0 h-80 w-80 rounded-full bg-turq/8 blur-3xl" />
        <div className="relative mx-auto max-w-7xl px-4 sm:px-6">
          <Reveal>
            <p className="mb-2 flex items-center gap-2 text-sm font-bold text-turq">
              <span className="inline-block h-px w-8 bg-turq" /> دوره‌های تخصصی
            </p>
            <h1 className="max-w-2xl font-display text-4xl leading-tight text-slate-50 sm:text-5xl">
              یک دوره، <span className="text-saff">کلِ رشته</span> را پوشش می‌دهد
            </h1>
            <p className="mt-4 max-w-2xl leading-8 text-slate-400">
              برای هر رشته‌ای که در سمینارها معرفی شد، یک دورهٔ جامع ساختیم: همهٔ درس‌های تخصصی، ویدیوهای آموزشی، کلاس آنلاین هفتگی و تحلیل آزمون.
            </p>
          </Reveal>
          <Reveal delay={150}>
            <div className="mt-8 flex flex-wrap gap-2">
              {([{ id: "all" as const, name: "همهٔ دوره‌ها" }, ...FIELDS.map((x) => ({ id: x.id, name: `رشتهٔ ${x.name}` }))]).map((fl) => (
                <button
                  key={fl.id}
                  onClick={() => setField(fl.id)}
                  className={`cursor-pointer rounded-full border px-4 py-1.5 text-xs font-black transition ${
                    field === fl.id ? "border-turq bg-turq/12 text-turq" : "border-slate-700 text-slate-400 hover:border-slate-500"
                  }`}
                >
                  {fl.name}
                </button>
              ))}
            </div>
          </Reveal>
        </div>
      </section>

      <section className="pb-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {list.map((c, i) => {
              const r = avgRating(state.reviews, "course", c.id);
              const fld = FIELDS.find((x) => x.id === c.field)!;
              const students = c.students + enrollCount(state, c.id);
              return (
                <Reveal key={c.id} delay={(i % 3) * 90}>
                  <Link to={`/courses/${c.id}`} className="card-hover group flex h-full flex-col overflow-hidden rounded-xl border border-slate-800 bg-ink2/70">
                    <div className="relative h-40 overflow-hidden">
                      <img src={FIELD_IMG[c.field]} alt={c.title} className="h-full w-full object-cover transition duration-700 group-hover:scale-108" loading="lazy" />
                      <div className="absolute inset-0 bg-gradient-to-t from-ink2 via-ink2/20 to-transparent" />
                      <FieldTag f={c.field} name={fld.name} className="absolute right-3 top-3" />
                      {c.featured && (
                        <span className="absolute left-3 top-3 rounded-full bg-saff px-2.5 py-0.5 text-[10px] font-black text-ink">پیشنهاد ویژه</span>
                      )}
                      <h3 className="absolute bottom-3 right-4 left-4 font-display text-2xl leading-tight text-slate-50">{c.title}</h3>
                    </div>
                    <div className="flex flex-1 flex-col p-5">
                      <p className="text-xs font-bold text-slate-500">{c.teacher}</p>
                      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-500">
                        <span className="flex items-center gap-1.5"><IcBook className="h-4 w-4 text-turq" />{fa(c.lessons.length)} درس تخصصی</span>
                        <span className="flex items-center gap-1.5"><IcFilm className="h-4 w-4 text-turq" />{fa(courseTotalVideos(c))} ویدیو</span>
                        <span className="flex items-center gap-1.5"><IcClock className="h-4 w-4 text-turq" />{fa(c.hours)} ساعت</span>
                        <span className="flex items-center gap-1.5"><IcUsers className="h-4 w-4 text-turq" />{fa(students)} دانشجو</span>
                      </div>
                      <div className="mt-3 flex items-center gap-2 text-xs">
                        <Stars value={r.avg || c.rating} size="w-3.5 h-3.5" />
                        <span className="font-black text-slate-300">{fa((r.avg || c.rating).toFixed(1))}</span>
                        <span className="text-slate-600">({r.count > 0 ? fa(r.count) : "۸۰+"} نظر)</span>
                      </div>
                      <div className="mt-auto flex items-end justify-between pt-4">
                        <div>
                          <p className="text-[11px] text-slate-600 line-through">{money(c.oldPrice)}</p>
                          <p className="font-display text-2xl text-saff">{money(c.price)}</p>
                        </div>
                        <span className="rounded-lg bg-coral/15 px-2 py-1 text-xs font-black text-coral">
                          {fa(Math.round((1 - c.price / c.oldPrice) * 100))}٪−
                        </span>
                      </div>
                    </div>
                  </Link>
                </Reveal>
              );
            })}
          </div>
        </div>
      </section>
    </>
  );
}

/* ---------- صفحهٔ دوره ---------- */
export function CourseDetail() {
  const { id } = useParams();
  const { state, user, enroll, toggleWatched, addReview, toast } = useStore();
  const nav = useNavigate();
  const [open, setOpen] = useState<string | null>(null);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");

  const c = state.courses.find((x) => x.id === id);

  if (!c) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 pt-16 text-center">
        <p className="font-display text-3xl text-slate-200">دوره‌ای با این نشانی پیدا نشد!</p>
        <Link to="/courses" className="btn-turq">بازگشت به دوره‌ها</Link>
      </div>
    );
  }

  const fld = FIELDS.find((x) => x.id === c.field)!;
  const r = avgRating(state.reviews, "course", c.id);
  const enrolled = !!user && user.enrolled.includes(c.id);
  const progress = courseProgress(user, c);
  const watched = user?.watched[c.id] ?? [];
  const reviews = state.reviews.filter((x) => x.kind === "course" && x.targetId === c.id && x.approved);
  const myReview = user && state.reviews.find((x) => x.kind === "course" && x.targetId === c.id && x.userId === user.id);
  const students = c.students + enrollCount(state, c.id);

  const onBuy = () => {
    if (!user) { toast("برای خرید دوره اول وارد حساب شو.", "info"); nav("/login"); return; }
    if (enrolled) return;
    if (user.balance < c.price) {
      toast("موجودی کیف پول کافی نیست — از داشبورد شارژش کن.", "err");
      nav("/dashboard");
      return;
    }
    enroll(c.id);
    setOpen(c.lessons[0]?.id ?? null);
  };

  const onReview = () => {
    if (rating === 0) { toast("اول امتیاز ستاره‌ای بده.", "err"); return; }
    if (comment.trim().length < 5) { toast("نظرت را کمی کامل‌تر بنویس.", "err"); return; }
    addReview("course", c.id, rating, comment.trim());
    setRating(0); setComment("");
  };

  return (
    <>
      {/* سربرگ دوره */}
      <section className="dotgrid relative overflow-hidden pb-12 pt-28">
        <div className="relative mx-auto max-w-7xl px-4 sm:px-6">
          <Link to="/courses" className="mb-6 inline-flex items-center gap-2 text-sm font-bold text-slate-400 transition hover:text-turq">
            <IcArrow className="h-4 w-4 rotate-180" /> همهٔ دوره‌ها
          </Link>
          <div className="grid gap-8 lg:grid-cols-[1fr_380px]">
            <Reveal>
              <div className="flex flex-wrap items-center gap-3">
                <FieldTag f={c.field} name={`رشتهٔ ${fld.name}`} />
                {c.featured && <span className="rounded-full bg-saff px-3 py-0.5 text-[11px] font-black text-ink">پیشنهاد ویژه</span>}
                {enrolled && (
                  <span className="flex items-center gap-1.5 rounded-full border border-turq/50 bg-turq/10 px-3 py-0.5 text-[11px] font-black text-turq">
                    <IcCheck className="h-3.5 w-3.5" /> ثبت‌نام شده — {fa(progress)}٪ پیشرفت
                  </span>
                )}
              </div>
              <h1 className="mt-4 font-display text-4xl leading-tight text-slate-50 sm:text-5xl">{c.title}</h1>
              <p className="mt-4 max-w-2xl leading-8 text-slate-400">{c.desc}</p>
              <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-400">
                <span className="flex items-center gap-2"><Stars value={r.avg || c.rating} /> <b className="text-slate-200">{fa((r.avg || c.rating).toFixed(1))}</b> ({r.count > 0 ? fa(r.count) : "۸۰+"} نظر)</span>
                <span className="flex items-center gap-2"><IcUsers className="h-4 w-4 text-turq" />{fa(students)} دانشجو</span>
                <span className="flex items-center gap-2"><IcClock className="h-4 w-4 text-turq" />{fa(c.hours)} ساعت آموزش</span>
                <span className="flex items-center gap-2"><IcFilm className="h-4 w-4 text-turq" />{fa(courseTotalVideos(c))} ویدیو</span>
              </div>
              <div className="mt-5 flex items-center gap-3 rounded-xl border border-slate-800 bg-ink2/60 p-4 max-w-lg">
                <Avatar name={c.teacher} className="h-12 w-12 text-sm" />
                <div>
                  <p className="text-sm font-black text-slate-100">{c.teacher}</p>
                  <p className="text-[11px] text-slate-500">مدرس اصلی دوره</p>
                </div>
              </div>
            </Reveal>
            <Reveal delay={120}>
              <img src={FIELD_IMG[c.field]} alt={c.title} className="h-56 w-full rounded-2xl border border-slate-700 object-cover shadow-2xl lg:h-64" loading="lazy" />
            </Reveal>
          </div>
        </div>
      </section>

      <section className="pb-24">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 sm:px-6 lg:grid-cols-[1fr_380px]">
          <div className="space-y-8">
            {/* سرفصل‌ها */}
            <Reveal>
              <div>
                <h2 className="font-display text-2xl text-slate-100">سرفصل‌های دوره ({fa(c.lessons.length)} درس)</h2>
                <div className="mt-4 space-y-3">
                  {c.lessons.map((l, li) => {
                    const isOpen = open === l.id || (open === null && li === 0);
                    return (
                      <div key={l.id} className="overflow-hidden rounded-xl border border-slate-800 bg-ink2/70">
                        <button
                          onClick={() => setOpen(isOpen ? null : l.id)}
                          className="flex w-full cursor-pointer items-center gap-4 p-5 text-right transition hover:bg-ink2"
                        >
                          <span className="font-display text-3xl text-turq/30">{fa(String(li + 1).padStart(2, "0"))}</span>
                          <div className="flex-1">
                            <p className="font-display text-xl text-slate-100">{l.title}</p>
                            <p className="mt-0.5 text-xs text-slate-500">
                              {l.teacher} · {fa(l.videos.length)} ویدیو · {fa(l.classes.length)} کلاس آنلاین · {fa(l.hours)} ساعت
                            </p>
                          </div>
                          <IcChev className={`h-5 w-5 text-turq transition-transform duration-300 ${isOpen ? "rotate-180" : ""}`} />
                        </button>
                        <div className={`grid transition-all duration-300 ${isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
                          <div className="overflow-hidden">
                            <div className="space-y-5 border-t border-slate-800 p-5">
                              {/* معرفی استاد درس */}
                              <div className="flex items-start gap-3 rounded-lg bg-ink p-4">
                                <Avatar name={l.teacher} className="h-11 w-11 text-xs" />
                                <div>
                                  <p className="text-sm font-black text-slate-100">{l.teacher} <span className="mr-1 text-[11px] font-normal text-saff">مدرس این درس</span></p>
                                  <p className="mt-1 text-xs leading-6 text-slate-400">{l.teacherBio}</p>
                                  <div className="mt-2 flex flex-wrap gap-1.5">
                                    {l.outcomes.map((o) => (
                                      <span key={o} className="flex items-center gap-1 rounded-full bg-pine/60 px-2.5 py-1 text-[11px] font-bold text-turq">
                                        <IcCheck className="h-3 w-3" /> {o}
                                      </span>
                                    ))}
                                  </div>
                                </div>
                              </div>

                              {/* ویدیوها */}
                              <div>
                                <p className="mb-2.5 flex items-center gap-2 text-xs font-black text-slate-300">
                                  <IcFilm className="h-4 w-4 text-turq" /> فیلم‌های آموزشی
                                </p>
                                <div className="space-y-2">
                                  {l.videos.map((v) => {
                                    const isWatched = watched.includes(v.id);
                                    return (
                                      <div key={v.id} className={`flex items-center gap-3 rounded-lg border px-4 py-3 transition ${isWatched ? "border-turq/40 bg-turq/6" : "border-slate-800 bg-ink hover:border-slate-600"}`}>
                                        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${v.free ? "bg-saff text-ink" : "bg-pine text-turq"}`}>
                                          {isWatched ? <IcCheck className="h-4 w-4" /> : <IcPlay className="h-4 w-4" />}
                                        </span>
                                        <div className="flex-1">
                                          <p className="text-sm font-bold text-slate-200">{v.t}</p>
                                          <p className="text-[11px] text-slate-500">{fa(v.dur)} دقیقه {v.free && <span className="mr-2 rounded bg-saff/15 px-1.5 py-0.5 font-black text-saff">پیش‌نمایش رایگان</span>}</p>
                                        </div>
                                        {enrolled ? (
                                          <button
                                            onClick={() => toggleWatched(c.id, v.id)}
                                            className={`cursor-pointer rounded-lg border px-3 py-1.5 text-[11px] font-black transition ${isWatched ? "border-turq/50 text-turq" : "border-slate-600 text-slate-400 hover:border-turq hover:text-turq"}`}
                                          >
                                            {isWatched ? "تماشا شد ✓" : "علامت تماشا"}
                                          </button>
                                        ) : (
                                          !v.free && <IcLock className="h-4 w-4 text-slate-600" />
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>

                              {/* کلاس‌های آنلاین */}
                              <div>
                                <p className="mb-2.5 flex items-center gap-2 text-xs font-black text-slate-300">
                                  <IcHeadset className="h-4 w-4 text-saff" /> کلاس‌های آنلاین زنده
                                </p>
                                <div className="grid gap-2 sm:grid-cols-2">
                                  {l.classes.map((cl) => (
                                    <div key={cl.id} className="flex items-center gap-3 rounded-lg border border-slate-800 bg-ink px-4 py-3">
                                      <IcCalendar className="h-5 w-5 shrink-0 text-saff" />
                                      <div className="flex-1">
                                        <p className="text-sm font-bold text-slate-200">{cl.day}، ساعت {cl.time}</p>
                                        <p className="text-[11px] text-slate-500">{jDate(cl.ts)} — رفع اشکال زنده با {l.teacher}</p>
                                      </div>
                                      {cl.live && (
                                        <span className="flex items-center gap-1.5 rounded-full border border-coral/40 bg-coral/10 px-2 py-0.5 text-[10px] font-black text-coral">
                                          <span className="live-dot h-1.5 w-1.5 rounded-full bg-coral" /> این هفته
                                        </span>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </Reveal>

            {/* معرفی مدرس اصلی */}
            <Reveal delay={80}>
              <div className="rounded-xl border border-slate-800 bg-ink2/70 p-6">
                <h2 className="font-display text-2xl text-slate-100">مدرس اصلی دوره</h2>
                <div className="mt-4 flex items-start gap-4">
                  <Avatar name={c.teacher} className="h-16 w-16 text-xl" />
                  <div>
                    <p className="text-lg font-black text-slate-100">{c.teacher}</p>
                    <p className="mt-1.5 text-sm leading-7 text-slate-400">{c.teacherBio}</p>
                  </div>
                </div>
              </div>
            </Reveal>

            {/* نظرسنجی دوره */}
            <Reveal delay={120}>
              <div id="survey" className={`rounded-xl border p-6 ${enrolled ? "border-turq/50 bg-turq/5" : "border-slate-800 bg-ink2/70"}`}>
                <h2 className="flex items-center gap-2 font-display text-2xl text-slate-100">
                  نظرسنجی دوره {!enrolled && <IcLock className="h-5 w-5 text-slate-500" />}
                </h2>
                {!enrolled && (
                  <p className="mt-3 flex items-start gap-2 rounded-lg bg-ink px-4 py-3 text-sm leading-7 text-slate-400">
                    <IcLock className="mt-1 h-4 w-4 shrink-0 text-saff" />
                    نظرسنجی فقط برای دانشجویان دوره فعال است؛ بعد از ثبت‌نام می‌توانی امتیاز و نظرت را بنویسی.
                  </p>
                )}
                {enrolled && !myReview && (
                  <div className="mt-4 space-y-4">
                    <div>
                      <p className="mb-2 text-sm font-bold text-slate-300">این دوره چطور بود؟</p>
                      <Stars value={rating} onChange={setRating} size="w-8 h-8" />
                    </div>
                    <textarea
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      rows={4}
                      placeholder="کیفیت تدریس، محتوا و پشتیبانی را چطور دیدی؟"
                      className="inp resize-none"
                    />
                    <button onClick={onReview} className="btn-turq">ثبت نظر و امتیاز</button>
                  </div>
                )}
                {enrolled && myReview && (
                  <p className="mt-3 flex items-center gap-2 text-sm font-bold text-turq">
                    <IcCheck className="h-5 w-5" /> نظر تو ثبت شد — {myReview.approved ? "منتشر شده است." : "در انتظار تأیید مدیریت است."}
                  </p>
                )}
                {reviews.length > 0 && (
                  <div className="mt-6 space-y-4 border-t border-slate-800 pt-5">
                    <p className="text-sm font-black text-slate-300">نظر دانشجویان ({fa(reviews.length)})</p>
                    {reviews.map((rv) => (
                      <div key={rv.id} className="rounded-lg bg-ink p-4">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2.5">
                            <Avatar name={rv.userName} className="h-8 w-8 text-[10px]" />
                            <div>
                              <p className="text-sm font-black text-slate-200">{rv.userName}</p>
                              <p className="text-[10px] text-slate-600">{jDate(rv.date)}</p>
                            </div>
                          </div>
                          <Stars value={rv.rating} size="w-3.5 h-3.5" />
                        </div>
                        <p className="mt-2 text-sm leading-7 text-slate-400">{rv.comment}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </Reveal>
          </div>

          {/* کارت خرید */}
          <div className="lg:sticky lg:top-24 lg:self-start">
            <Reveal delay={100}>
              <div className="rounded-2xl border border-saff/30 bg-ink2 p-6 shadow-xl shadow-black/30">
                <div className="flex items-end gap-3">
                  <p className="font-display text-4xl text-saff">{money(c.price)}</p>
                  <p className="pb-1 text-sm text-slate-500 line-through">{money(c.oldPrice)}</p>
                  <span className="mr-auto rounded-lg bg-coral/15 px-2.5 py-1 text-sm font-black text-coral">
                    {fa(Math.round((1 - c.price / c.oldPrice) * 100))}٪ تخفیف
                  </span>
                </div>
                <p className="mt-1 flex items-center gap-1.5 text-[11px] font-bold text-coral">
                  <IcSpark className="h-3.5 w-3.5" /> تخفیف ثبت‌نام زودهنگام — تا پایان این هفته
                </p>

                {enrolled && (
                  <div className="mt-4">
                    <div className="mb-1.5 flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-400">پیشرفت تو در دوره</span>
                      <span className="font-black text-turq">{fa(progress)}٪</span>
                    </div>
                    <Progress value={progress} />
                    {progress >= 100 && <p className="mt-2 text-xs font-black text-saff">🎉 تبریک! این دوره را کامل کردی.</p>}
                  </div>
                )}

                <ul className="mt-5 space-y-2.5 border-t border-slate-800 pt-5 text-sm text-slate-300">
                  {[
                    { ic: <IcFilm className="h-4 w-4" />, t: `${fa(courseTotalVideos(c))} ویدیوی آموزشی (دسترسی تا روز نتایج)` },
                    { ic: <IcHeadset className="h-4 w-4" />, t: "کلاس آنلاین رفع اشکال هر هفته" },
                    { ic: <IcBook className="h-4 w-4" />, t: "جزوهٔ اختصاصی و بانک تست" },
                    { ic: <IcUsers className="h-4 w-4" />, t: "گروه رفع اشکال با مدرس" },
                    { ic: <IcShield className="h-4 w-4" />, t: "ضمانت بازگشت وجه ۷ روزه" },
                  ].map((x) => (
                    <li key={x.t} className="flex items-center gap-2.5">
                      <span className="text-turq">{x.ic}</span>{x.t}
                    </li>
                  ))}
                </ul>

                {enrolled ? (
                  <button onClick={() => setOpen(open === null ? c.lessons[0]?.id ?? null : null)} className="btn-turq mt-5 w-full justify-center py-3 text-base">
                    ادامهٔ یادگیری
                    <IcArrow className="h-5 w-5" />
                  </button>
                ) : (
                  <button onClick={onBuy} className="btn-saff mt-5 w-full justify-center py-3 text-base">
                    خرید و شروع دوره
                    <IcArrow className="h-5 w-5" />
                  </button>
                )}
                {user && !enrolled && (
                  <p className="mt-3 text-center text-xs text-slate-500">موجودی کیف پول: <span className="font-black text-turq">{money(user.balance)}</span></p>
                )}
                {!user && <p className="mt-3 text-center text-xs text-slate-500">برای خرید، ابتدا وارد حساب شو.</p>}
              </div>
            </Reveal>
            <Reveal delay={200}>
              <div className="mt-5 rounded-xl border border-slate-800 bg-ink2/70 p-5">
                <p className="text-sm font-black text-slate-200">⏳ چرا امروز؟</p>
                <p className="mt-2 text-sm leading-7 text-slate-400">
                  {fa(Math.max(1, students - 900))}+ دانشجو همین ماه شروع کرده‌اند؛ هر هفته دیرتر، یعنی یک جلسهٔ کلاس آنلاین از دست رفته.
                </p>
              </div>
            </Reveal>
          </div>
        </div>
      </section>
    </>
  );
}
