import { useEffect, useState } from "react";
import { useMeta } from "../lib/seo";
import { Link } from "react-router-dom";
import {
  COUNSELORS, FIELDS, FIELD_IMG, HOME_STATS, KONKUR_TIME, SEMINARS, TESTIMONIALS,
  TICKER_MAJORS, fa, jDate, money, seminarStatus, type FieldId,
} from "../lib/data";
import { useAsync } from "../lib/hooks";
import { cmsApi, type ApiBanner } from "../lib/cms";
import { platform } from "../lib/platform";
import { useStore } from "../lib/store";
import {
  Avatar, CountUp, FieldTag, IcArrow, IcCalendar, IcCap, IcChev, IcClock, IcHeadset,
  IcPlay, IcSpark, IcTarget, IcUsers, Reveal, SectionHead, Stars, StatusBadge,
} from "../lib/ui";

/* ---------- نوار اطلاع‌رسانی از CMS (فاز ۱۳) ---------- */
function HomeBannerStrip() {
  const state = useAsync(() => cmsApi.banners("HOME_STRIP"), []);
  const banners: ApiBanner[] = state.data?.items ?? [];
  if (banners.length === 0) return null;
  const banner = banners[0];
  return (
    <div className="relative overflow-hidden border-y border-saff/25 bg-gradient-to-l from-pine/70 to-ink2">
      <div className="pointer-events-none absolute -left-16 -top-16 h-40 w-40 rounded-full bg-saff/10 blur-2xl" />
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
        <p className="flex items-center gap-2.5 text-sm font-bold text-slate-200">
          <span className="live-dot inline-block h-2 w-2 rounded-full bg-saff" />
          {banner.title}
          {banner.subtitle && <span className="hidden font-normal text-slate-400 sm:inline">— {banner.subtitle}</span>}
        </p>
        {banner.linkUrl && (
          <Link to={banner.linkUrl} className="btn-saff !px-4 !py-1.5 text-xs">
            {banner.buttonLabel ?? "مشاهده"} <IcArrow className="h-4 w-4" />
          </Link>
        )}
      </div>
    </div>
  );
}

/* ---------- شمارش معکوس ---------- */
function useNow(interval = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), interval);
    return () => clearInterval(t);
  }, [interval]);
  return now;
}

function CountdownBoard() {
  const now = useNow();
  const left = Math.max(0, KONKUR_TIME - now);
  const d = Math.floor(left / 86_400_000);
  const h = Math.floor((left % 86_400_000) / 3_600_000);
  const m = Math.floor((left % 3_600_000) / 60_000);
  const s = Math.floor((left % 60_000) / 1000);
  const cells = [
    { v: d, l: "روز" },
    { v: h, l: "ساعت" },
    { v: m, l: "دقیقه" },
    { v: s, l: "ثانیه" },
  ];
  return (
    <div className="relative">
      <div className="glow-breath absolute -inset-8 rounded-[2rem] bg-turq/12 blur-3xl" />
      <div className="relative rounded-2xl border border-slate-700/80 bg-ink2/90 p-6 shadow-2xl shadow-black/50 backdrop-blur-sm sm:p-8">
        <div className="mb-5 flex items-center justify-between">
          <p className="text-sm font-bold text-slate-300">تا آزمون سراسری</p>
          <span className="flex items-center gap-1.5 rounded-full border border-saff/40 bg-saff/10 px-3 py-1 text-xs font-bold text-saff">
            <IcTarget className="h-3.5 w-3.5" />
            کنکور ۱۴۰۵
          </span>
        </div>
        <div className="grid grid-cols-4 gap-2 sm:gap-3">
          {cells.map((c) => (
            <div key={c.l} className="overflow-hidden rounded-xl border border-slate-700/70 bg-ink px-1 py-4 text-center">
              <div className="overflow-hidden">
                <span key={c.v} className="tick-pop block font-display text-3xl leading-none text-saff sm:text-4xl">
                  {fa(String(c.v).padStart(2, "0"))}
                </span>
              </div>
              <span className="mt-2 block text-[11px] font-bold text-slate-400">{c.l}</span>
            </div>
          ))}
        </div>
        <div className="mt-5 flex flex-col gap-2.5">
          <Link to="/konkur" className="btn-saff justify-center">رزرو مشاورهٔ کنکور</Link>
          <Link to="/courses" className="btn-ghost justify-center">دیدن دوره‌های تخصصی</Link>
        </div>
        <p className="mt-4 flex items-center justify-center gap-2 text-xs text-slate-500">
          <span className="live-dot inline-block h-2 w-2 rounded-full bg-coral" />
          همین حالا {fa(SEMINARS.filter((x) => seminarStatus(x) === "live").length)} سمینار زنده در حال برگزاری است
        </p>
      </div>
    </div>
  );
}

/* ---------- صفحهٔ اصلی ---------- */
export default function Home() {
  const { state } = useStore();
  useMeta({
    title: "رَدِ راه | مشاورهٔ کنکور، سمینار معرفی رشته و دوره‌های تخصصی",
    description: "مشاورهٔ آنلاین با رتبه‌برترها، رزرو جلسه، سمینارهای زندهٔ معرفی رشته و دوره‌های تخصصی ریاضی، تجربی و انسانی — نقشهٔ راه کامل داوطلب کنکور.",
    path: "/",
  });
  const [field, setField] = useState<FieldId>("exp");
  const f = FIELDS.find((x) => x.id === field)!;
  const coursesState = useAsync(() => platform.courses({ limit: 6 }), []);
  const courses = coursesState.data?.items ?? [];
  const featuredCourse = courses.find((course) => course.featured) ?? courses[0];
  const otherCourses = courses.filter((course) => course.id !== featuredCourse?.id).slice(0, 4);

  return (
    <>
      {/* ====== افتتاحیه: تابلوی حرکت ====== */}
      <section className="dotgrid relative overflow-hidden pb-20 pt-28 lg:pt-32">
        <svg className="pointer-events-none absolute inset-0 h-full w-full opacity-40" aria-hidden="true">
          <path className="dash-anim" d="M-40,520 C240,470 380,300 640,320 C900,340 1020,180 1300,140" stroke="#2CC9BC" strokeWidth="2.5" fill="none" />
          <path className="dash-anim" d="M-40,640 C300,600 520,470 780,470 C1040,470 1180,340 1480,300" stroke="#F2A93B" strokeWidth="2" fill="none" style={{ animationDelay: "-6s" }} />
        </svg>
        <div className="pointer-events-none absolute -left-32 top-10 h-96 w-96 rounded-full bg-turq/8 blur-3xl" />
        <div className="pointer-events-none absolute -right-24 bottom-0 h-80 w-80 rounded-full bg-saff/8 blur-3xl" />

        <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-[1.15fr_1fr]">
          <div>
            <Reveal>
              <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-turq/30 bg-turq/8 px-4 py-1.5 text-xs font-bold text-turq">
                <IcSpark className="h-3.5 w-3.5" />
                مشاورهٔ کنکور · معرفی رشته · دوره‌های تخصصی
              </p>
            </Reveal>
            <h1 className="font-display text-6xl leading-[1.05] text-slate-50 sm:text-7xl lg:text-8xl">
              <span className="letter-in" style={{ animationDelay: "0.05s" }}>رَدِ</span>{" "}
              <span className="letter-in text-turq" style={{ animationDelay: "0.22s" }}>راه</span>
            </h1>
            <Reveal delay={250}>
              <p className="mt-5 max-w-xl text-lg leading-9 text-slate-300">
                از سردرگمیِ «چی بخونم؟» تا روزِ کنکور، یک نقشهٔ دقیق:
                <strong className="text-saff"> مشاورهٔ تخصصی</strong> با رتبه‌برترها،
                <strong className="text-turq"> سمینارهای معرفی رشته</strong> و
                <strong className="text-slate-100"> دوره‌های جامع</strong> برای ریاضی، تجربی و انسانی.
              </p>
            </Reveal>
            <Reveal delay={380}>
              <div className="mt-8 flex flex-wrap items-center gap-4">
                <Link to="/konkur" className="btn-saff px-7 py-3 text-base">
                  رزرو مشاوره
                  <IcArrow className="h-5 w-5" />
                </Link>
                <Link to="/seminars" className="group flex items-center gap-3 text-sm font-bold text-slate-300 transition hover:text-turq">
                  <span className="flex h-11 w-11 items-center justify-center rounded-full border border-slate-600 transition group-hover:border-turq group-hover:bg-turq/10">
                    <IcPlay className="h-4 w-4" />
                  </span>
                  سمینارهای معرفی رشته
                </Link>
              </div>
            </Reveal>
            <Reveal delay={500}>
              <div className="mt-10 flex flex-wrap gap-x-8 gap-y-3 text-sm text-slate-400">
                <span className="flex items-center gap-2"><IcUsers className="h-4 w-4 text-turq" /> بیش از ۱۲ هزار دانش‌آموز</span>
                <span className="flex items-center gap-2"><IcCap className="h-4 w-4 text-saff" /> ۳۸ مشاور رتبه‌برتر</span>
                <span className="flex items-center gap-2"><IcHeadset className="h-4 w-4 text-coral" /> پشتیبانی تا روز نتایج</span>
              </div>
            </Reveal>
          </div>
          <Reveal delay={200}>
            <CountdownBoard />
          </Reveal>
        </div>
      </section>

      {/* ====== نوار اطلاع‌رسانی (از CMS) ====== */}
      <HomeBannerStrip />

      {/* ====== نوار متحرک رشته‌ها ====== */}
      <section className="border-y border-slate-800 bg-ink2/70 py-4" dir="ltr">
        <div className="ticker-track flex w-max items-center gap-8">
          {[...TICKER_MAJORS, ...TICKER_MAJORS].map((m, i) => (
            <span key={i} className="flex items-center gap-8 text-sm font-bold text-slate-400">
              <span dir="rtl" className="whitespace-nowrap transition hover:text-saff">{m}</span>
              <IcSpark className="h-3 w-3 text-turq/60" />
            </span>
          ))}
        </div>
      </section>

      {/* ====== انتخاب مسیر ====== */}
      <section className="relative py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <SectionHead
            overline="سه مسیر، یک مقصد"
            title="رشته‌ات را انتخاب کن، پایه‌ات را ببین"
            desc="برای هر سه رشتهٔ ریاضی، تجربی و انسانی، برنامهٔ مشاورهٔ جداگانه با پایه‌بندی دهم، یازدهم و دوازدهم طراحی کرده‌ایم."
          />
          <div className="grid gap-8 lg:grid-cols-[340px_1fr]">
            {/* انتخاب‌گر — چسبان */}
            <div className="flex flex-col gap-3 lg:sticky lg:top-24 lg:self-start">
              {FIELDS.map((x) => (
                <button
                  key={x.id}
                  onClick={() => setField(x.id)}
                  className={`group cursor-pointer overflow-hidden rounded-xl border text-right transition-all duration-300 ${
                    field === x.id
                      ? "border-turq/60 bg-pine/60 shadow-lg shadow-turq/10"
                      : "border-slate-800 bg-ink2/60 hover:border-slate-600"
                  }`}
                >
                  <div className="flex items-center gap-4 p-4">
                    <img src={FIELD_IMG[x.id]} alt={x.name} className="h-16 w-16 rounded-lg object-cover transition duration-500 group-hover:scale-105" loading="lazy" />
                    <div className="flex-1">
                      <p className="font-display text-2xl text-slate-100">{x.name}</p>
                      <p className="text-xs text-slate-500">{x.en} · {fa(x.majors.length)} رشتهٔ پرطرفدار</p>
                    </div>
                    <IcChev className={`h-5 w-5 text-turq transition-transform duration-300 ${field === x.id ? "-rotate-90" : "rotate-180"}`} />
                  </div>
                </button>
              ))}
              <Link to="/konkur" className="btn-turq mt-2 justify-center">
                مشاهدهٔ کامل بخش کنکور
                <IcArrow className="h-4 w-4" />
              </Link>
            </div>

            {/* جزئیات */}
            <div key={field} className="letter-in">
              <p className="mb-6 leading-8 text-slate-400">{f.desc}</p>
              <div className="mb-6 flex flex-wrap gap-2">
                {f.majors.map((m) => (
                  <span key={m} className="rounded-full border border-slate-700 bg-ink2/70 px-3 py-1 text-xs font-bold text-slate-300 transition hover:border-saff/50 hover:text-saff">
                    {m}
                  </span>
                ))}
              </div>
              <div className="space-y-4">
                {f.grades.map((g, gi) => (
                  <Reveal key={g.id} delay={gi * 90}>
                    <div className="group rounded-xl border border-slate-800 bg-ink2/60 p-5 transition-all duration-300 hover:border-turq/40 hover:bg-ink2 sm:p-6">
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="font-display text-4xl text-turq/25 transition group-hover:text-turq/60">
                          {fa(String(gi + 1).padStart(2, "0"))}
                        </span>
                        <div className="flex-1">
                          <h3 className="font-display text-2xl text-slate-100">{g.title}</h3>
                          <p className="text-xs font-bold text-saff">{g.tag}</p>
                        </div>
                        <div className="flex gap-4 text-center">
                          {g.stat.map((st) => (
                            <div key={st.label} className="rounded-lg bg-ink px-3 py-2">
                              <p className="text-sm font-black text-turq">{st.value}</p>
                              <p className="text-[10px] text-slate-500">{st.label}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                      <p className="mt-3 text-sm leading-7 text-slate-400">{g.desc}</p>
                      <div className="mt-4 grid gap-4 sm:grid-cols-2">
                        <div>
                          <p className="mb-2 text-xs font-black text-slate-300">تمرکز آموزشی</p>
                          <ul className="space-y-1.5">
                            {g.focus.map((x) => (
                              <li key={x} className="flex items-center gap-2 text-sm text-slate-400">
                                <span className="h-1.5 w-1.5 rounded-full bg-turq" />{x}
                              </li>
                            ))}
                          </ul>
                        </div>
                        <div>
                          <p className="mb-2 text-xs font-black text-slate-300">خدمات مشاوره</p>
                          <ul className="space-y-1.5">
                            {g.services.map((x) => (
                              <li key={x} className="flex items-center gap-2 text-sm text-slate-400">
                                <span className="h-1.5 w-1.5 rounded-full bg-saff" />{x}
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    </div>
                  </Reveal>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ====== آمار ====== */}
      <section className="relative overflow-hidden border-y border-slate-800 bg-deep/60 py-16">
        <div className="dotgrid absolute inset-0 opacity-50" />
        <div className="relative mx-auto grid max-w-6xl grid-cols-2 gap-8 px-4 sm:px-6 lg:grid-cols-4">
          {HOME_STATS.map((st, i) => (
            <Reveal key={st.label} delay={i * 100} className="text-center">
              <p className="font-display text-4xl text-saff sm:text-5xl">
                <CountUp to={st.value} suffix={st.suffix} />
              </p>
              <p className="mt-2 text-sm font-bold text-slate-400">{st.label}</p>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ====== سمینارها ====== */}
      <section className="py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <SectionHead
              overline="رشته‌ات را بشناس"
              title="سمینارهای معرفی رشته"
              desc="در هر سمینار، یک متخصص شاغل، رشته را از محیط کار تا درآمد و آیندهٔ شغلی بی‌پرده روایت می‌کند."
            />
            <Reveal delay={150}>
              <Link to="/seminars" className="btn-ghost mb-10">
                همهٔ سمینارها
                <IcArrow className="h-4 w-4" />
              </Link>
            </Reveal>
          </div>
          <div className="-mx-4 flex snap-x gap-5 overflow-x-auto px-4 pb-4 sm:-mx-6 sm:px-6">
            {state.seminars.slice(0, 6).map((s, i) => {
              const st = seminarStatus(s);
              const fld = FIELDS.find((x) => x.id === s.field)!;
              return (
                <Reveal key={s.id} delay={i * 80} className="w-[300px] shrink-0 snap-start sm:w-[340px]">
                  <Link to={`/seminars/${s.id}`} className="card-hover group block h-full overflow-hidden rounded-xl border border-slate-800 bg-ink2/70">
                    <div className="relative h-36 overflow-hidden">
                      <img src={FIELD_IMG[s.field]} alt={s.title} className="h-full w-full object-cover transition duration-700 group-hover:scale-108" loading="lazy" />
                      <div className="absolute inset-0 bg-gradient-to-t from-ink2 to-transparent" />
                      <div className="absolute right-3 top-3"><StatusBadge status={st} /></div>
                      <div className="absolute bottom-3 right-3 left-3 flex items-center justify-between">
                        <h3 className="font-display text-2xl text-slate-50">سمینار {s.title}</h3>
                        <FieldTag f={s.field} name={fld.name} />
                      </div>
                    </div>
                    <div className="p-4">
                      <div className="flex items-center gap-2 text-sm text-slate-400">
                        <Avatar name={s.teacher} className="h-8 w-8 text-[10px]" />
                        <span className="font-bold text-slate-300">{s.teacher}</span>
                      </div>
                      <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
                        <span className="flex items-center gap-1.5"><IcCalendar className="h-4 w-4 text-turq" />{jDate(s.start)}</span>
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
        </div>
      </section>

      {/* ====== دوره‌ها ====== */}
      <section className="relative overflow-hidden bg-ink2/40 py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <SectionHead
            overline="یادگیری عمیق"
            title="دوره‌های تخصصی رَدِ راه"
            desc="هر دوره تمام درس‌های تخصصی رشته را پوشش می‌دهد؛ ویدیوهای آموزشی، کلاس آنلاین هفتگی و تحلیل آزمون."
          />
          <div className="grid gap-6 lg:grid-cols-3">
            {coursesState.loading && (
              <div className="h-96 animate-pulse rounded-2xl border border-slate-800 bg-ink2/60" />
            )}
            {coursesState.error && (
              <div className="rounded-2xl border border-coral/40 bg-coral/10 p-8 text-sm font-bold text-coral lg:col-span-3">
                بارگذاری دوره‌ها ناموفق بود. {coursesState.error}
              </div>
            )}
            {featuredCourse && (() => {
              const c = featuredCourse;
              const fld = FIELDS.find((x) => x.id === c.field)!;
              return (
                <Reveal key={c.id} className="lg:row-span-2">
                  <Link to={`/courses/${c.slug}`} className="card-hover group flex h-full flex-col overflow-hidden rounded-2xl border border-saff/30 bg-ink2">
                    <div className="relative h-52 overflow-hidden">
                      <img src={c.coverImageUrl || FIELD_IMG[c.field]} alt={c.title} className="h-full w-full object-cover transition duration-700 group-hover:scale-105" loading="lazy" />
                      <div className="absolute inset-0 bg-gradient-to-t from-ink2 via-ink2/30 to-transparent" />
                      <span className="absolute right-4 top-4 rounded-full bg-saff px-3 py-1 text-xs font-black text-ink">
                        پیشنهاد ویژه
                      </span>
                      <div className="absolute bottom-4 right-4 left-4">
                        <FieldTag f={c.field} name={fld.name} className="mb-2" />
                        <h3 className="font-display text-3xl leading-tight text-slate-50">{c.title}</h3>
                      </div>
                    </div>
                    <div className="flex flex-1 flex-col p-5">
                      <p className="text-sm leading-7 text-slate-400">{c.subtitle ?? c.teacherName}</p>
                      <div className="mt-4 flex items-center gap-3 text-xs text-slate-500">
                        <Stars value={c.rating.avg} />
                        <span className="font-bold text-slate-300">{c.rating.count > 0 ? fa(c.rating.avg.toFixed(1)) : "جدید"}</span>
                        {c.rating.count > 0 && <span>({fa(c.rating.count)} نظر)</span>}
                      </div>
                      <div className="mt-auto pt-5">
                        <div className="flex items-end justify-between">
                          <div>
                            {c.compareAtPrice && c.compareAtPrice > c.price && (
                              <p className="text-xs text-slate-500 line-through">{money(c.compareAtPrice)}</p>
                            )}
                            <p className="font-display text-3xl text-saff">{c.price === 0 ? "رایگان" : money(c.price)}</p>
                          </div>
                          {c.compareAtPrice && c.compareAtPrice > c.price && (
                            <span className="rounded-lg bg-coral/15 px-2.5 py-1 text-sm font-black text-coral">
                              {fa(Math.round((1 - c.price / c.compareAtPrice) * 100))}٪ تخفیف
                            </span>
                          )}
                        </div>
                        <div className="btn-saff mt-4 justify-center">مشاهدهٔ دوره و خرید</div>
                      </div>
                    </div>
                  </Link>
                </Reveal>
              );
            })()}
            {otherCourses.map((c, i) => {
              const fld = FIELDS.find((x) => x.id === c.field)!;
              return (
                <Reveal key={c.id} delay={i * 90}>
                  <Link to={`/courses/${c.slug}`} className="card-hover group block h-full overflow-hidden rounded-xl border border-slate-800 bg-ink2/70">
                    <div className="relative h-32 overflow-hidden">
                      <img src={c.coverImageUrl || FIELD_IMG[c.field]} alt={c.title} className="h-full w-full object-cover transition duration-700 group-hover:scale-108" loading="lazy" />
                      <div className="absolute inset-0 bg-gradient-to-t from-ink2 to-transparent" />
                      <FieldTag f={c.field} name={fld.name} className="absolute right-3 top-3" />
                    </div>
                    <div className="p-4">
                      <h3 className="font-display text-xl leading-snug text-slate-100 transition group-hover:text-turq">{c.title}</h3>
                      <p className="mt-1 text-xs font-bold text-slate-500">{c.teacherName}</p>
                      <div className="mt-3 flex items-center justify-between">
                        <span className="flex items-center gap-1.5 text-xs text-slate-500">
                          <Stars value={c.rating.avg} size="w-3.5 h-3.5" />
                          {c.rating.count > 0 ? fa(c.rating.avg.toFixed(1)) : "جدید"}
                        </span>
                        <p className="font-display text-lg text-saff">{c.price === 0 ? "رایگان" : money(c.price)}</p>
                      </div>
                    </div>
                  </Link>
                </Reveal>
              );
            })}
          </div>
        </div>
      </section>

      {/* ====== مشاورها ====== */}
      <section className="py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <SectionHead
            overline="تیم مشاوره"
            title="مشاورهایی که خودشان این راه را رفته‌اند"
            desc="همهٔ مشاورهای رَدِ راه، رتبه‌برتر کنکورند؛ کسی که مسیر را رفته، بهتر از هرکس راه را بلد است."
          />
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {COUNSELORS.slice(0, 3).map((c, i) => {
              const fld = FIELDS.find((x) => x.id === c.field)!;
              return (
                <Reveal key={c.id} delay={i * 100}>
                  <div className="card-hover group h-full rounded-xl border border-slate-800 bg-ink2/70 p-6">
                    <div className="flex items-center gap-4">
                      <Avatar name={c.name} className="h-14 w-14 text-lg" />
                      <div className="flex-1">
                        <h3 className="font-display text-xl text-slate-100">{c.name}</h3>
                        <p className="text-xs font-bold text-saff">{c.rank}</p>
                      </div>
                      <FieldTag f={c.field} name={fld.name} />
                    </div>
                    <p className="mt-4 text-sm leading-7 text-slate-400">{c.bio}</p>
                    <div className="mt-4 flex flex-wrap gap-1.5">
                      {c.tags.map((t) => (
                        <span key={t} className="rounded-full bg-ink px-2.5 py-1 text-[11px] font-bold text-slate-400">{t}</span>
                      ))}
                    </div>
                    <div className="mt-5 flex items-center justify-between border-t border-slate-800 pt-4 text-sm">
                      <span className="flex items-center gap-1.5 text-slate-400">
                        <Stars value={c.rating} size="w-3.5 h-3.5" /> {fa(c.rating)}
                      </span>
                      <span className="text-xs text-slate-500">{fa(c.sessions)}+ جلسه</span>
                      <Link to="/konkur" className="font-black text-turq transition hover:text-teal-300">
                        رزرو جلسه ←
                      </Link>
                    </div>
                  </div>
                </Reveal>
              );
            })}
          </div>
        </div>
      </section>

      {/* ====== نقل‌قول‌ها ====== */}
      <section className="relative overflow-hidden border-y border-slate-800 bg-deep/40 py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <SectionHead overline="حرف بچه‌های رَدِ راه" title="نتیجه، بهترین تبلیغ است" />
          <div className="columns-1 gap-5 sm:columns-2 lg:columns-3">
            {TESTIMONIALS.map((t, i) => (
              <Reveal key={t.name} delay={i * 90} className="mb-5 break-inside-avoid">
                <figure className="rounded-xl border border-slate-800 bg-ink2/80 p-6 transition hover:border-turq/40">
                  <blockquote className="text-sm leading-8 text-slate-300">«{t.text}»</blockquote>
                  <figcaption className="mt-4 flex items-center gap-3 border-t border-slate-800 pt-4">
                    <Avatar name={t.name} />
                    <div>
                      <p className="text-sm font-black text-slate-100">{t.name}</p>
                      <p className="text-xs font-bold text-saff">{t.rank}</p>
                    </div>
                  </figcaption>
                </figure>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ====== دعوت نهایی ====== */}
      <section className="relative overflow-hidden py-24">
        <div className="absolute inset-0 bg-gradient-to-b from-ink via-pine/40 to-ink" />
        <div className="relative mx-auto max-w-3xl px-4 text-center sm:px-6">
          <Reveal>
            <h2 className="font-display text-4xl leading-tight text-slate-50 sm:text-5xl">
              امسال، سالِ <span className="text-saff">توست</span>.
            </h2>
            <p className="mx-auto mt-4 max-w-xl leading-8 text-slate-400">
              ثبت‌نام رایگان است؛ ۵۰ هزار تومان هدیهٔ خوش‌آمدگویی هم می‌گیری. از همین امروز رَدِ راهت را شروع کن.
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-4">
              <Link to="/signup" className="btn-saff px-8 py-3.5 text-base">ساخت حساب رایگان</Link>
              <Link to="/courses" className="btn-ghost px-8 py-3.5 text-base">دیدن دوره‌ها</Link>
            </div>
          </Reveal>
        </div>
      </section>
    </>
  );
}
