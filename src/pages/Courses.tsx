import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { FIELDS, FIELD_IMG, fa, money, type FieldId } from "../lib/data";
import { useMeta } from "../lib/seo";
import { useAsync } from "../lib/hooks";
import { platform, type ApiCourseSummary } from "../lib/platform";
import { useStore } from "../lib/store";
import {
  Avatar, FieldTag, IcArrow, IcBook, IcCheck, IcChev, IcClock, IcFilm, IcLock,
  IcPlay, IcShield, IcSpark, IcUsers, Progress, Reveal, Stars,
} from "../lib/ui";

const fieldName = (field: FieldId) => FIELDS.find((item) => item.id === field)?.name ?? "";
const coverOf = (course: ApiCourseSummary) => course.coverImageUrl || FIELD_IMG[course.field];

function DiscountBadge({ course }: { course: ApiCourseSummary }) {
  if (!course.compareAtPrice || course.compareAtPrice <= course.price) return null;
  const percent = Math.round((1 - course.price / course.compareAtPrice) * 100);
  return (
    <span className="rounded-lg bg-coral/15 px-2 py-1 text-xs font-black text-coral">
      {fa(percent)}٪−
    </span>
  );
}

function RatingLine({ course }: { course: ApiCourseSummary }) {
  return (
    <div className="flex items-center gap-2 text-xs">
      <Stars value={course.rating.avg} size="w-3.5 h-3.5" />
      {course.rating.count > 0 ? (
        <>
          <span className="font-black text-slate-300">{fa(course.rating.avg.toFixed(1))}</span>
          <span className="text-slate-600">({fa(course.rating.count)} نظر)</span>
        </>
      ) : (
        <span className="text-slate-600">تازه منتشر شده</span>
      )}
    </div>
  );
}

/* ---------- لیست دوره‌ها ---------- */
export function Courses() {
  useMeta({
    title: "دوره‌های تخصصی کنکور | رَدِ راه",
    description: "دوره‌های جامع ریاضی، تجربی و انسانی با پخش محافظت‌شدهٔ SpotPlayer، کلاس‌های زنده و آزمون‌های شبیه‌ساز کنکور.",
    path: "/courses",
  });
  const [field, setField] = useState<FieldId | "all">("all");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(search.trim()), 350);
    return () => window.clearTimeout(timer);
  }, [search]);

  const { data, loading, error, reload } = useAsync(
    () => platform.courses({ field, search: query, limit: 50 }),
    [field, query],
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
            <div className="mt-8 flex flex-wrap items-center gap-3">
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
              <div className="relative mr-auto w-full sm:w-72">
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="جستجو در دوره‌ها…"
                  className="inp !py-2 text-sm"
                  aria-label="جستجو در دوره‌ها"
                />
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      <section className="pb-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          {loading && (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {[0, 1, 2, 3, 4, 5].map((item) => (
                <div key={item} className="h-80 animate-pulse rounded-xl border border-slate-800 bg-ink2/60" />
              ))}
            </div>
          )}
          {!loading && error && (
            <div className="rounded-xl border border-coral/40 bg-coral/10 p-10 text-center">
              <p className="font-bold text-coral">{error}</p>
              <button onClick={reload} className="btn-ghost mt-4">تلاش دوباره</button>
            </div>
          )}
          {!loading && !error && data && data.items.length === 0 && (
            <div className="rounded-xl border border-dashed border-slate-700 p-16 text-center">
              <p className="font-display text-2xl text-slate-300">دوره‌ای پیدا نشد</p>
              <p className="mt-2 text-sm text-slate-500">فیلترها را عوض کن یا عبارت دیگری جستجو کن.</p>
            </div>
          )}
          {!loading && !error && data && data.items.length > 0 && (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {data.items.map((c, i) => (
                <Reveal key={c.id} delay={(i % 3) * 90}>
                  <Link to={`/courses/${c.slug}`} className="card-hover group flex h-full flex-col overflow-hidden rounded-xl border border-slate-800 bg-ink2/70">
                    <div className="relative h-40 overflow-hidden">
                      <img src={coverOf(c)} alt={c.title} className="h-full w-full object-cover transition duration-700 group-hover:scale-108" loading="lazy" />
                      <div className="absolute inset-0 bg-gradient-to-t from-ink2 via-ink2/20 to-transparent" />
                      <FieldTag f={c.field} name={fieldName(c.field)} className="absolute right-3 top-3" />
                      {c.featured && (
                        <span className="absolute left-3 top-3 rounded-full bg-saff px-2.5 py-0.5 text-[10px] font-black text-ink">پیشنهاد ویژه</span>
                      )}
                      <h3 className="absolute bottom-3 right-4 left-4 font-display text-2xl leading-tight text-slate-50">{c.title}</h3>
                    </div>
                    <div className="flex flex-1 flex-col p-5">
                      <p className="text-xs font-bold text-slate-500">{c.teacherName}</p>
                      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-500">
                        <span className="flex items-center gap-1.5"><IcBook className="h-4 w-4 text-turq" />{fa(c.sectionCount)} سرفصل</span>
                        <span className="flex items-center gap-1.5"><IcFilm className="h-4 w-4 text-turq" />{fa(c.lessonCount)} ویدیو</span>
                        <span className="flex items-center gap-1.5"><IcClock className="h-4 w-4 text-turq" />{fa(c.durationHours)} ساعت</span>
                        <span className="flex items-center gap-1.5"><IcUsers className="h-4 w-4 text-turq" />{fa(c.studentCount)} دانشجو</span>
                      </div>
                      <div className="mt-3"><RatingLine course={c} /></div>
                      <div className="mt-auto flex items-end justify-between pt-4">
                        <div>
                          {c.compareAtPrice && c.compareAtPrice > c.price && (
                            <p className="text-[11px] text-slate-600 line-through">{money(c.compareAtPrice)}</p>
                          )}
                          <p className="font-display text-2xl text-saff">{c.price === 0 ? "رایگان" : money(c.price)}</p>
                        </div>
                        <DiscountBadge course={c} />
                      </div>
                    </div>
                  </Link>
                </Reveal>
              ))}
            </div>
          )}
        </div>
      </section>
    </>
  );
}

/* ---------- صفحهٔ دوره ---------- */
export function CourseDetail() {
  const { slug } = useParams();
  useMeta({
    title: "دورهٔ تخصصی کنکور | رَدِ راه",
    description: "سرفصل‌ها، مدرس، قیمت و شرایط ثبت‌نام دورهٔ تخصصی کنکور در رَدِ راه.",
    path: `/courses/${slug}`,
  });
  const nav = useNavigate();
  const { user, toast } = useStore();
  const [open, setOpen] = useState<string | null>(null);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);

  const { data: c, loading, error, reload } = useAsync(
    () => platform.course(slug ?? ""),
    [slug],
  );

  useEffect(() => {
    if (c && open === null && c.sections[0]) setOpen(c.sections[0].id);
  }, [c, open]);

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 pb-24 pt-28 sm:px-6">
        <div className="h-10 w-2/3 animate-pulse rounded-lg bg-ink2" />
        <div className="mt-6 h-48 animate-pulse rounded-2xl bg-ink2/70" />
      </div>
    );
  }

  if (error || !c) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 pt-16 text-center">
        <p className="font-display text-3xl text-slate-200">دوره‌ای با این نشانی پیدا نشد!</p>
        <p className="text-sm text-slate-500">{error ?? ""}</p>
        <Link to="/courses" className="btn-turq">بازگشت به دوره‌ها</Link>
      </div>
    );
  }

  const enrolled = c.enrolled;
  const progress = c.progress.percent;
  const myReview = c.reviews.find((review) => review.userName === user?.name);

  const onBuy = async () => {
    if (!user) {
      toast("برای ثبت‌نام اول وارد حساب شو.", "info");
      nav("/login");
      return;
    }
    if (enrolled) return;
    if (c.price > 0) {
      nav(`/checkout/${c.slug}`);
      return;
    }
    setBusy(true);
    try {
      await platform.enroll(c.id);
      toast(`«${c.title}» به دوره‌هایت اضافه شد. موفق باشی! 🎓`);
      reload();
    } catch (err) {
      toast(err instanceof Error ? err.message : "ثبت‌نام انجام نشد.", "err");
    } finally {
      setBusy(false);
    }
  };

  const onReview = async () => {
    if (rating === 0) { toast("اول امتیاز ستاره‌ای بده.", "err"); return; }
    if (comment.trim().length < 5) { toast("نظرت را کمی کامل‌تر بنویس.", "err"); return; }
    try {
      await platform.review(c.slug, { rating, comment: comment.trim() });
      toast("نظرت ثبت شد و پس از تأیید مدیریت نمایش داده می‌شود. 🙏");
      setRating(0);
      setComment("");
      reload();
    } catch (err) {
      toast(err instanceof Error ? err.message : "ثبت نظر انجام نشد.", "err");
    }
  };

  return (
    <>
      <section className="dotgrid relative overflow-hidden pb-12 pt-28">
        <div className="relative mx-auto max-w-7xl px-4 sm:px-6">
          <Link to="/courses" className="mb-6 inline-flex items-center gap-2 text-sm font-bold text-slate-400 transition hover:text-turq">
            <IcArrow className="h-4 w-4 rotate-180" /> همهٔ دوره‌ها
          </Link>
          <div className="grid gap-8 lg:grid-cols-[1fr_380px]">
            <Reveal>
              <div className="flex flex-wrap items-center gap-3">
                <FieldTag f={c.field} name={`رشتهٔ ${fieldName(c.field)}`} />
                {c.featured && <span className="rounded-full bg-saff px-3 py-0.5 text-[11px] font-black text-ink">پیشنهاد ویژه</span>}
                {enrolled && (
                  <span className="flex items-center gap-1.5 rounded-full border border-turq/50 bg-turq/10 px-3 py-0.5 text-[11px] font-black text-turq">
                    <IcCheck className="h-3.5 w-3.5" /> ثبت‌نام شده — {fa(progress)}٪ پیشرفت
                  </span>
                )}
              </div>
              <h1 className="mt-4 font-display text-4xl leading-tight text-slate-50 sm:text-5xl">{c.title}</h1>
              {c.subtitle && <p className="mt-2 text-lg font-bold text-saff">{c.subtitle}</p>}
              <p className="mt-4 max-w-2xl leading-8 text-slate-400">{c.description}</p>
              <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-400">
                <span className="flex items-center gap-2"><Stars value={c.rating.avg} /> <b className="text-slate-200">{c.rating.count > 0 ? fa(c.rating.avg.toFixed(1)) : "جدید"}</b> {c.rating.count > 0 && <>({fa(c.rating.count)} نظر)</>}</span>
                <span className="flex items-center gap-2"><IcUsers className="h-4 w-4 text-turq" />{fa(c.studentCount)} دانشجو</span>
                <span className="flex items-center gap-2"><IcClock className="h-4 w-4 text-turq" />{fa(c.durationHours)} ساعت آموزش</span>
                <span className="flex items-center gap-2"><IcFilm className="h-4 w-4 text-turq" />{fa(c.lessonCount)} ویدیو</span>
              </div>
              <div className="mt-5 flex max-w-lg items-center gap-3 rounded-xl border border-slate-800 bg-ink2/60 p-4">
                <Avatar name={c.teacherName} className="h-12 w-12 text-sm" />
                <div>
                  <p className="text-sm font-black text-slate-100">{c.teacherName}</p>
                  <p className="text-[11px] text-slate-500">مدرس اصلی دوره</p>
                </div>
              </div>
            </Reveal>
            <Reveal delay={120}>
              <img src={coverOf(c)} alt={c.title} className="h-56 w-full rounded-2xl border border-slate-700 object-cover shadow-2xl lg:h-64" loading="lazy" />
            </Reveal>
          </div>
        </div>
      </section>

      <section className="pb-24">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 sm:px-6 lg:grid-cols-[1fr_380px]">
          <div className="space-y-8">
            <Reveal>
              <div>
                <h2 className="font-display text-2xl text-slate-100">سرفصل‌های دوره ({fa(c.sections.length)} سرفصل)</h2>
                <div className="mt-4 space-y-3">
                  {c.sections.map((section, si) => {
                    const isOpen = open === section.id;
                    return (
                      <div key={section.id} className="overflow-hidden rounded-xl border border-slate-800 bg-ink2/70">
                        <button
                          onClick={() => setOpen(isOpen ? null : section.id)}
                          className="flex w-full cursor-pointer items-center gap-4 p-5 text-right transition hover:bg-ink2"
                        >
                          <span className="font-display text-3xl text-turq/30">{fa(String(si + 1).padStart(2, "0"))}</span>
                          <div className="flex-1">
                            <p className="font-display text-xl text-slate-100">{section.title}</p>
                            <p className="mt-0.5 text-xs text-slate-500">{fa(section.lessons.length)} ویدیو</p>
                          </div>
                          <IcChev className={`h-5 w-5 text-turq transition-transform duration-300 ${isOpen ? "rotate-180" : ""}`} />
                        </button>
                        <div className={`grid transition-all duration-300 ${isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
                          <div className="overflow-hidden">
                            <div className="space-y-4 border-t border-slate-800 p-5">
                              {section.description && (
                                <p className="rounded-lg bg-ink p-4 text-xs leading-6 text-slate-400">{section.description}</p>
                              )}
                              <div className="space-y-2">
                                {section.lessons.map((lesson) => (
                                  <div key={lesson.id} className={`flex items-center gap-3 rounded-lg border px-4 py-3 transition ${lesson.completed ? "border-turq/40 bg-turq/6" : "border-slate-800 bg-ink hover:border-slate-600"}`}>
                                    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${lesson.isFreePreview ? "bg-saff text-ink" : "bg-pine text-turq"}`}>
                                      {lesson.completed ? <IcCheck className="h-4 w-4" /> : <IcPlay className="h-4 w-4" />}
                                    </span>
                                    <div className="flex-1">
                                      <p className="text-sm font-bold text-slate-200">{lesson.title}</p>
                                      <p className="text-[11px] text-slate-500">
                                        {fa(lesson.durationMinutes)} دقیقه
                                        {lesson.isFreePreview && <span className="mr-2 rounded bg-saff/15 px-1.5 py-0.5 font-black text-saff">پیش‌نمایش رایگان</span>}
                                      </p>
                                    </div>
                                    {lesson.locked ? (
                                      <IcLock className="h-4 w-4 text-slate-600" />
                                    ) : (
                                      <Link
                                        to={`/learn/${c.slug}/${lesson.id}`}
                                        className="rounded-lg border border-slate-600 px-3 py-1.5 text-[11px] font-black text-slate-300 transition hover:border-turq hover:text-turq"
                                      >
                                        {lesson.completed ? "مرور" : "تماشا"}
                                      </Link>
                                    )}
                                  </div>
                                ))}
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
                      onChange={(event) => setComment(event.target.value)}
                      rows={4}
                      placeholder="کیفیت تدریس، محتوا و پشتیبانی را چطور دیدی؟"
                      className="inp resize-none"
                    />
                    <button onClick={onReview} className="btn-turq">ثبت نظر و امتیاز</button>
                  </div>
                )}
                {enrolled && myReview && (
                  <p className="mt-3 flex items-center gap-2 text-sm font-bold text-turq">
                    <IcCheck className="h-5 w-5" /> نظر تو ثبت شد.
                  </p>
                )}
                {c.reviews.length > 0 && (
                  <div className="mt-6 space-y-4 border-t border-slate-800 pt-5">
                    <p className="text-sm font-black text-slate-300">نظر دانشجویان ({fa(c.reviews.length)})</p>
                    {c.reviews.map((rv) => (
                      <div key={rv.id} className="rounded-lg bg-ink p-4">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2.5">
                            <Avatar name={rv.userName} className="h-8 w-8 text-[10px]" />
                            <div>
                              <p className="text-sm font-black text-slate-200">{rv.userName}</p>
                              <p className="text-[10px] text-slate-600">{new Date(rv.createdAt).toLocaleDateString("fa-IR")}</p>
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

          <div className="lg:sticky lg:top-24 lg:self-start">
            <Reveal delay={100}>
              <div className="rounded-2xl border border-saff/30 bg-ink2 p-6 shadow-xl shadow-black/30">
                <div className="flex items-end gap-3">
                  <p className="font-display text-4xl text-saff">{c.price === 0 ? "رایگان" : money(c.price)}</p>
                  {c.compareAtPrice && c.compareAtPrice > c.price && (
                    <p className="pb-1 text-sm text-slate-500 line-through">{money(c.compareAtPrice)}</p>
                  )}
                  <span className="mr-auto"><DiscountBadge course={c} /></span>
                </div>
                {c.compareAtPrice && c.compareAtPrice > c.price && (
                  <p className="mt-1 flex items-center gap-1.5 text-[11px] font-bold text-coral">
                    <IcSpark className="h-3.5 w-3.5" /> تخفیف ثبت‌نام زودهنگام
                  </p>
                )}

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
                    { ic: <IcFilm className="h-4 w-4" />, t: `${fa(c.lessonCount)} ویدیوی آموزشی` },
                    { ic: <IcBook className="h-4 w-4" />, t: `${fa(c.sectionCount)} سرفصل تخصصی` },
                    { ic: <IcUsers className="h-4 w-4" />, t: "دسترسی به کلاس‌ها و پشتیبانی" },
                    { ic: <IcShield className="h-4 w-4" />, t: "ضمانت بازگشت وجه ۷ روزه" },
                  ].map((item) => (
                    <li key={item.t} className="flex items-center gap-2.5">
                      <span className="text-turq">{item.ic}</span>{item.t}
                    </li>
                  ))}
                </ul>

                {enrolled ? (
                  <Link to={`/learn/${c.slug}`} className="btn-turq mt-5 w-full justify-center py-3 text-base">
                    ادامهٔ یادگیری
                    <IcArrow className="h-5 w-5" />
                  </Link>
                ) : (
                  <button onClick={onBuy} disabled={busy} className="btn-saff mt-5 w-full justify-center py-3 text-base disabled:opacity-60">
                    {busy ? "در حال ثبت‌نام…" : c.price === 0 ? "ثبت‌نام رایگان" : "خرید و شروع دوره"}
                    <IcArrow className="h-5 w-5" />
                  </button>
                )}
                {!user && <p className="mt-3 text-center text-xs text-slate-500">برای ثبت‌نام، ابتدا وارد حساب شو.</p>}
              </div>
            </Reveal>
          </div>
        </div>
      </section>
    </>
  );
}
