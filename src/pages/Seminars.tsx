import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  FIELDS, FIELD_IMG, fa, jDate, jTime, money, seminarStatus, weekDay,
  type FieldId, type SeminarStatus,
} from "../lib/data";
import { avgRating, useStore } from "../lib/store";
import {
  Avatar, FieldTag, IcArrow, IcCalendar, IcCheck, IcClock, IcLock, IcMic, IcUsers,
  Progress, Reveal, SectionHead, Stars, StatusBadge,
} from "../lib/ui";

const FILTERS: { id: SeminarStatus | "all"; label: string }[] = [
  { id: "all", label: "همه" },
  { id: "live", label: "در حال برگزاری" },
  { id: "upcoming", label: "به‌زودی" },
  { id: "ended", label: "پایان‌یافته" },
];

/* ---------- لیست سمینارها ---------- */
export function Seminars() {
  const { state } = useStore();
  const [status, setStatus] = useState<SeminarStatus | "all">("all");
  const [field, setField] = useState<FieldId | "all">("all");

  const list = useMemo(
    () =>
      state.seminars
        .filter((s) => (status === "all" || seminarStatus(s) === status))
        .filter((s) => field === "all" || s.field === field)
        .sort((a, b) => {
          const order = { live: 0, upcoming: 1, ended: 2 };
          return order[seminarStatus(a)] - order[seminarStatus(b)] || a.start - b.start;
        }),
    [state.seminars, status, field],
  );

  return (
    <>
      <section className="dotgrid relative overflow-hidden pb-12 pt-28">
        <div className="pointer-events-none absolute -right-24 top-0 h-80 w-80 rounded-full bg-saff/8 blur-3xl" />
        <div className="relative mx-auto max-w-7xl px-4 sm:px-6">
          <Reveal>
            <p className="mb-2 flex items-center gap-2 text-sm font-bold text-turq">
              <span className="inline-block h-px w-8 bg-turq" /> معرفی رشته‌ها
            </p>
            <h1 className="max-w-2xl font-display text-4xl leading-tight text-slate-50 sm:text-5xl">
              قبل از انتخاب، <span className="text-saff">رشته‌ات را زندگی کن</span>
            </h1>
            <p className="mt-4 max-w-2xl leading-8 text-slate-400">
              هر سمینار یک رشته را کامل روایت می‌کند: محیط کار، شرایط شغل، درآمد و آینده. مدرس هر سمینار، متخصص شاغلِ همان رشته است.
            </p>
          </Reveal>
          <Reveal delay={150}>
            <div className="mt-8 flex flex-wrap items-center gap-2">
              {FILTERS.map((fl) => (
                <button
                  key={fl.id}
                  onClick={() => setStatus(fl.id)}
                  className={`cursor-pointer rounded-full border px-4 py-1.5 text-xs font-black transition ${
                    status === fl.id ? "border-turq bg-turq/12 text-turq" : "border-slate-700 text-slate-400 hover:border-slate-500"
                  }`}
                >
                  {fl.label}
                </button>
              ))}
              <span className="mx-2 h-5 w-px bg-slate-700" />
              {([{ id: "all" as const, name: "همهٔ رشته‌ها" }, ...FIELDS.map((x) => ({ id: x.id, name: x.name }))]).map((fl) => (
                <button
                  key={fl.id}
                  onClick={() => setField(fl.id)}
                  className={`cursor-pointer rounded-full border px-4 py-1.5 text-xs font-black transition ${
                    field === fl.id ? "border-saff bg-saff/12 text-saff" : "border-slate-700 text-slate-400 hover:border-slate-500"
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
          {list.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-700 py-20 text-center text-slate-500">
              سمیناری با این فیلتر پیدا نشد؛ فیلترها را عوض کن.
            </div>
          ) : (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {list.map((s, i) => {
                const st = seminarStatus(s);
                const fld = FIELDS.find((x) => x.id === s.field)!;
                const r = avgRating(state.reviews, "seminar", s.id);
                return (
                  <Reveal key={s.id} delay={(i % 3) * 90}>
                    <Link to={`/seminars/${s.id}`} className="card-hover group block h-full overflow-hidden rounded-xl border border-slate-800 bg-ink2/70">
                      <div className="relative h-40 overflow-hidden">
                        <img src={FIELD_IMG[s.field]} alt={s.title} className="h-full w-full object-cover transition duration-700 group-hover:scale-108" loading="lazy" />
                        <div className="absolute inset-0 bg-gradient-to-t from-ink2 via-ink2/20 to-transparent" />
                        <div className="absolute right-3 top-3"><StatusBadge status={st} /></div>
                        <div className="absolute bottom-3 right-4 left-4 flex items-end justify-between">
                          <h3 className="font-display text-2xl text-slate-50">سمینار {s.title}</h3>
                          <FieldTag f={s.field} name={fld.name} />
                        </div>
                      </div>
                      <div className="p-5">
                        <div className="flex items-center gap-2.5">
                          <Avatar name={s.teacher} className="h-9 w-9 text-xs" />
                          <div>
                            <p className="text-sm font-black text-slate-200">{s.teacher}</p>
                            <p className="text-[11px] text-slate-500">مدرس سمینار</p>
                          </div>
                          {r.count > 0 && (
                            <span className="mr-auto flex items-center gap-1 text-xs font-bold text-slate-400">
                              <Stars value={r.avg} size="w-3.5 h-3.5" /> {fa(r.avg.toFixed(1))}
                            </span>
                          )}
                        </div>
                        <p className="mt-3 line-clamp-2 text-sm leading-7 text-slate-400">{s.intro}</p>
                        <div className="mt-4 flex items-center justify-between border-t border-slate-800 pt-4 text-xs text-slate-500">
                          <span className="flex items-center gap-1.5"><IcCalendar className="h-4 w-4 text-turq" />{weekDay(s.start)}، {jDate(s.start)}</span>
                          <span className="flex items-center gap-1.5"><IcClock className="h-4 w-4 text-turq" />{fa(s.duration)} دقیقه</span>
                          <span className={s.price === 0 ? "font-black text-turq" : "font-black text-saff"}>
                            {s.price === 0 ? "رایگان" : money(s.price)}
                          </span>
                        </div>
                      </div>
                    </Link>
                  </Reveal>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </>
  );
}

/* ---------- صفحهٔ سمینار ---------- */
export function SeminarDetail() {
  const { id } = useParams();
  const { state, user, registerSeminar, addReview, toast } = useStore();
  const nav = useNavigate();
  const s = state.seminars.find((x) => x.id === id);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");

  if (!s) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 pt-16 text-center">
        <p className="font-display text-3xl text-slate-200">سمیناری با این نشانی پیدا نشد!</p>
        <Link to="/seminars" className="btn-turq">بازگشت به سمینارها</Link>
      </div>
    );
  }

  const st = seminarStatus(s);
  const fld = FIELDS.find((x) => x.id === s.field)!;
  const isReg = !!user && user.seminars.includes(s.id);
  const canReview = st === "ended" && isReg;
  const reviews = state.reviews.filter((r) => r.kind === "seminar" && r.targetId === s.id && r.approved);
  const myReview = user && state.reviews.find((r) => r.kind === "seminar" && r.targetId === s.id && r.userId === user.id);

  const onRegister = () => {
    if (!user) { toast("اول وارد حساب شو تا ثبت‌نام انجام شود.", "info"); nav("/login"); return; }
    if (user.balance < s.price) { toast("موجودی کیف پول کافی نیست؛ از داشبورد شارژش کن.", "err"); return; }
    registerSeminar(s.id);
  };

  const onReview = () => {
    if (rating === 0) { toast("اول امتیاز ستاره‌ای بده.", "err"); return; }
    if (comment.trim().length < 5) { toast("نظرت را کمی کامل‌تر بنویس.", "err"); return; }
    addReview("seminar", s.id, rating, comment.trim());
    setRating(0); setComment("");
  };

  return (
    <>
      <section className="dotgrid relative overflow-hidden pb-10 pt-28">
        <div className="relative mx-auto max-w-7xl px-4 sm:px-6">
          <Link to="/seminars" className="mb-6 inline-flex items-center gap-2 text-sm font-bold text-slate-400 transition hover:text-turq">
            <IcArrow className="h-4 w-4 rotate-180" /> همهٔ سمینارها
          </Link>
          <div className="grid items-center gap-8 lg:grid-cols-[1fr_360px]">
            <Reveal>
              <div className="flex flex-wrap items-center gap-3">
                <StatusBadge status={st} />
                <FieldTag f={s.field} name={`رشتهٔ ${fld.name}`} />
                {st === "live" && <span className="text-xs font-bold text-coral">همین حالا زنده است — بپیوند!</span>}
              </div>
              <h1 className="mt-4 font-display text-4xl leading-tight text-slate-50 sm:text-6xl">سمینار معرفی رشتهٔ {s.title}</h1>
              <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-400">
                <span className="flex items-center gap-2"><IcCalendar className="h-4 w-4 text-turq" />{weekDay(s.start)}، {jDate(s.start)} — ساعت {jTime(s.start)}</span>
                <span className="flex items-center gap-2"><IcClock className="h-4 w-4 text-turq" />{fa(s.duration)} دقیقه</span>
                <span className="flex items-center gap-2"><IcMic className="h-4 w-4 text-turq" />{s.teacher}</span>
              </div>
            </Reveal>
            <Reveal delay={150}>
              <img src={FIELD_IMG[s.field]} alt={s.title} className="h-52 w-full rounded-2xl border border-slate-700 object-cover shadow-2xl" loading="lazy" />
            </Reveal>
          </div>
        </div>
      </section>

      <section className="pb-24">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 sm:px-6 lg:grid-cols-[1fr_360px]">
          {/* محتوای اصلی */}
          <div className="space-y-8">
            <Reveal>
              <div className="rounded-xl border border-slate-800 bg-ink2/70 p-6">
                <h2 className="font-display text-2xl text-slate-100">معرفی استاد</h2>
                <div className="mt-4 flex items-start gap-4">
                  <Avatar name={s.teacher} className="h-16 w-16 text-xl" />
                  <div>
                    <p className="text-lg font-black text-slate-100">{s.teacher}</p>
                    <p className="mt-1.5 text-sm leading-7 text-slate-400">{s.teacherBio}</p>
                  </div>
                </div>
              </div>
            </Reveal>

            <Reveal delay={80}>
              <div className="rounded-xl border border-slate-800 bg-ink2/70 p-6">
                <h2 className="font-display text-2xl text-slate-100">دربارهٔ رشتهٔ {s.title}</h2>
                <p className="mt-3 leading-8 text-slate-300">{s.intro}</p>
              </div>
            </Reveal>

            <Reveal delay={140}>
              <div className="rounded-xl border border-slate-800 bg-ink2/70 p-6">
                <h2 className="font-display text-2xl text-slate-100">در این سمینار چه می‌گذرد؟</h2>
                <ol className="mt-5 space-y-0">
                  {s.agenda.map((a, i) => (
                    <li key={a.t} className="relative flex gap-4 pb-6 last:pb-0">
                      {i < s.agenda.length - 1 && <span className="absolute right-[15px] top-9 h-[calc(100%-2.25rem)] w-px bg-slate-700" />}
                      <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-xs font-black ${i % 2 ? "border-saff/50 bg-saff/10 text-saff" : "border-turq/50 bg-turq/10 text-turq"}`}>
                        {fa(i + 1)}
                      </span>
                      <div>
                        <p className="font-black text-slate-100">{a.t}</p>
                        <p className="mt-0.5 text-sm text-slate-400">{a.d}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            </Reveal>

            {/* نظرسنجی */}
            <Reveal delay={180}>
              <div id="survey" className={`rounded-xl border p-6 ${canReview ? "border-turq/50 bg-turq/5" : "border-slate-800 bg-ink2/70"}`}>
                <h2 className="flex items-center gap-2 font-display text-2xl text-slate-100">
                  نظرسنجی سمینار
                  {!canReview && <IcLock className="h-5 w-5 text-slate-500" />}
                </h2>

                {!canReview && (
                  <p className="mt-3 flex items-start gap-2 rounded-lg bg-ink px-4 py-3 text-sm leading-7 text-slate-400">
                    <IcLock className="mt-1 h-4 w-4 shrink-0 text-saff" />
                    {st !== "ended"
                      ? `نظرسنجی پس از پایان سمینار فعال می‌شود (پایان: ${jDate(s.end)} ساعت ${jTime(s.end)}).`
                      : "نظرسنجی فقط برای شرکت‌کنندگان سمینار فعال است؛ ابتدا ثبت‌نام کن."}
                  </p>
                )}

                {canReview && !myReview && (
                  <div className="mt-4 space-y-4">
                    <div>
                      <p className="mb-2 text-sm font-bold text-slate-300">به این سمینار چند ستاره می‌دهی؟</p>
                      <Stars value={rating} onChange={setRating} size="w-8 h-8" />
                    </div>
                    <textarea
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      rows={4}
                      placeholder="تجربه‌ات از سمینار را بنویس؛ چه چیزی یاد گرفتی؟ چه پیشنهادی داری؟"
                      className="inp resize-none"
                    />
                    <button onClick={onReview} className="btn-turq">ثبت نظر و امتیاز</button>
                  </div>
                )}
                {canReview && myReview && (
                  <p className="mt-3 flex items-center gap-2 text-sm font-bold text-turq">
                    <IcCheck className="h-5 w-5" /> نظر تو ثبت شد — {myReview.approved ? "منتشر شده است." : "در انتظار تأیید مدیریت است."}
                  </p>
                )}

                {reviews.length > 0 && (
                  <div className="mt-6 space-y-4 border-t border-slate-800 pt-5">
                    <p className="text-sm font-black text-slate-300">نظر شرکت‌کنندگان ({fa(reviews.length)})</p>
                    {reviews.map((r) => (
                      <div key={r.id} className="rounded-lg bg-ink p-4">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2.5">
                            <Avatar name={r.userName} className="h-8 w-8 text-[10px]" />
                            <p className="text-sm font-black text-slate-200">{r.userName}</p>
                          </div>
                          <Stars value={r.rating} size="w-3.5 h-3.5" />
                        </div>
                        <p className="mt-2 text-sm leading-7 text-slate-400">{r.comment}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </Reveal>
          </div>

          {/* سایدبار ثبت‌نام */}
          <div className="lg:sticky lg:top-24 lg:self-start">
            <Reveal delay={100}>
              <div className="rounded-2xl border border-slate-700 bg-ink2 p-6 shadow-xl shadow-black/30">
                <div className="flex items-end justify-between">
                  <div>
                    <p className="text-xs text-slate-500">{s.price > 0 && <span className="ml-2 line-through">{money(s.price * 2)}</span>}هزینهٔ شرکت</p>
                    <p className={`font-display text-3xl ${s.price === 0 ? "text-turq" : "text-saff"}`}>{s.price === 0 ? "رایگان" : money(s.price)}</p>
                  </div>
                  <span className="rounded-lg bg-coral/15 px-2.5 py-1 text-xs font-black text-coral">ظرفیت محدود</span>
                </div>
                <div className="mt-4">
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-400">ظرفیت تکمیل‌شده</span>
                    <span className="font-black text-saff">{fa(Math.min(100, Math.round((s.registered / s.capacity) * 100)))}٪</span>
                  </div>
                  <Progress value={(s.registered / s.capacity) * 100} />
                  <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-500">
                    <IcUsers className="h-3.5 w-3.5" /> {fa(s.registered)} از {fa(s.capacity)} نفر ثبت‌نام کرده‌اند
                  </p>
                </div>
                <div className="mt-5 space-y-2.5 text-sm">
                  <p className="flex items-center justify-between"><span className="text-slate-500">زمان شروع</span><span className="font-black text-slate-200">{jDate(s.start)} · {jTime(s.start)}</span></p>
                  <p className="flex items-center justify-between"><span className="text-slate-500">مدت سمینار</span><span className="font-black text-slate-200">{fa(s.duration)} دقیقه</span></p>
                  <p className="flex items-center justify-between"><span className="text-slate-500">نحوهٔ برگزاری</span><span className="font-black text-slate-200">آنلاین و زنده</span></p>
                </div>
                {isReg ? (
                  <div className="mt-5 rounded-lg border border-turq/40 bg-turq/10 p-4 text-center">
                    <p className="flex items-center justify-center gap-2 font-black text-turq"><IcCheck className="h-5 w-5" /> ثبت‌نام شدی!</p>
                    <p className="mt-1 text-xs text-slate-400">لینک ورود ۲ ساعت قبل از شروع پیامک می‌شود. فیلم سمینار هم در داشبوردت قرار می‌گیرد.</p>
                    {st === "live" && <button className="btn-saff mt-3 w-full justify-center" onClick={() => toast("در حال اتصال به اتاق سمینار…", "info")}>ورود به سمینار زنده</button>}
                  </div>
                ) : st === "ended" ? (
                  <div className="mt-5 rounded-lg bg-ink p-4 text-center text-sm text-slate-500">این سمینار پایان یافته؛ فیلم آن برای ثبت‌نام‌کنندگان در داشبورد موجود است.</div>
                ) : (
                  <button onClick={onRegister} className="btn-saff mt-5 w-full justify-center py-3 text-base">
                    {s.price === 0 ? "ثبت‌نام رایگان" : "ثبت‌نام و پرداخت"}
                    <IcArrow className="h-5 w-5" />
                  </button>
                )}
                {user && !isReg && s.price > 0 && (
                  <p className="mt-3 text-center text-xs text-slate-500">موجودی کیف پول: <span className="font-black text-turq">{money(user.balance)}</span></p>
                )}
                {!user && <p className="mt-3 text-center text-xs text-slate-500">برای ثبت‌نام، ابتدا وارد حساب شو.</p>}
              </div>
            </Reveal>
            <Reveal delay={200}>
              <div className="mt-5 rounded-xl border border-slate-800 bg-ink2/70 p-5 text-sm leading-7 text-slate-400">
                <p className="font-black text-slate-200">🎁 تضمین رَدِ راه</p>
                اگر از کیفیت سمینار راضی نبودی، تا ۲۴ ساعت بعد کل هزینه به کیف پولت برمی‌گردد.
              </div>
            </Reveal>
          </div>
        </div>
      </section>
    </>
  );
}
