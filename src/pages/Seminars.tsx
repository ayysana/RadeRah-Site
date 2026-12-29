import { useMemo, useState } from "react";
import { useMeta } from "../lib/seo";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  FIELDS, FIELD_IMG, SEMINARS, fa, jDate, jTime, money, weekDay,
  type FieldId,
} from "../lib/data";
import {
  bookingsApi, REGISTRATION_STATUS_FA,
  type ApiSeminar, type ApiSeminarRegistration,
} from "../lib/bookings";
import { newIdempotencyKey, paymentsApi } from "../lib/payments";
import { useAsync } from "../lib/hooks";
import { useStore } from "../lib/store";
import {
  Avatar, FieldTag, IcArrow, IcCalendar, IcClock, IcMail, IcMic,
  IcUsers, Reveal, StatusBadge,
} from "../lib/ui";

/** نسخهٔ نمایشی از دادهٔ ایستا برای وقتی سرور در دسترس نیست (پیش‌نمایش). */
type SeminarLike =
  | (ApiSeminar & { fallback?: false })
  | {
      fallback: true;
      id: string;
      slug: string;
      title: string;
      field: "EXP" | "MATH" | "HUM";
      teacherName: string;
      teacherBio: string | null;
      intro: string | null;
      agenda: Array<{ t: string; d: string }> | null;
      startsAt: string;
      endsAt: string;
      durationMinutes: number;
      capacity: number;
      price: number;
      coverImageUrl: string | null;
      status: "PUBLISHED";
      registered: number;
      remaining: number;
    };

const statusOf = (startsAt: string, endsAt: string): "ended" | "live" | "upcoming" => {
  const now = Date.now();
  const s = new Date(startsAt).getTime();
  const e = new Date(endsAt).getTime();
  return now > e ? "ended" : now >= s ? "live" : "upcoming";
};

/* ---------- لیست سمینارها ---------- */
export function Seminars() {
  useMeta({
    title: "سمینارهای معرفی رشته | رَدِ راه",
    description: "سمینارهای زندهٔ معرفی رشته‌ها با متخصصان شاغل: پزشکی، مهندسی، حقوق و… ظرفیت‌محور و با ثبت‌نام آنلاین.",
    path: "/seminars",
  });
  const [field, setField] = useState<FieldId | "all">("all");
  const [ended, setEnded] = useState(false);
  const { toast } = useStore();
  const nav = useNavigate();

  const state = useAsync(
    () => bookingsApi.seminars({ includeEnded: ended }),
    [ended],
  );

  // دادهٔ ایستا فقط پیش‌نمایش است؛ تا وقتی سرور جواب بدهد، دادهٔ واقعی نمایش می‌شود.
  const list: SeminarLike[] = useMemo(() => {
    const fallback: SeminarLike[] = SEMINARS.map((s) => ({
      fallback: true as const,
      id: s.id,
      slug: s.id,
      title: s.title,
      field: s.field === "exp" ? "EXP" : s.field === "math" ? "MATH" : "HUM",
      teacherName: s.teacher,
      teacherBio: s.teacherBio,
      intro: s.intro,
      agenda: s.agenda,
      startsAt: new Date(s.start).toISOString(),
      endsAt: new Date(s.end).toISOString(),
      durationMinutes: s.duration,
      capacity: s.capacity,
      price: s.price,
      coverImageUrl: null,
      status: "PUBLISHED" as const,
      registered: s.registered,
      remaining: s.capacity - s.registered,
    }));
    return state.data?.items ?? fallback;
  }, [state.data]);

  const filtered = list
    .filter((s) => field === "all" || s.field.toLowerCase() === field.toUpperCase())
    .sort((a, b) => {
      const order = { live: 0, upcoming: 1, ended: 2 };
      return (
        order[statusOf(a.startsAt, a.endsAt)] - order[statusOf(b.startsAt, b.endsAt)] ||
        new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime()
      );
    });

  const openSeminar = (s: SeminarLike) => {
    if (s.fallback) {
      toast("برای ثبت‌نام واقعی، سرور باید در دسترس باشد؛ پیش‌نمایش است.", "info");
      return;
    }
    nav(`/seminars/${s.slug}`);
  };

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
              <span className="mx-2 h-5 w-px bg-slate-700" />
              <button
                onClick={() => setEnded((v) => !v)}
                className={`cursor-pointer rounded-full border px-4 py-1.5 text-xs font-black transition ${
                  ended ? "border-turq bg-turq/12 text-turq" : "border-slate-700 text-slate-400 hover:border-slate-500"
                }`}
              >
                نمایش سمینارهای گذشته
              </button>
            </div>
          </Reveal>
          {state.error && !state.data && (
            <p className="mt-4 rounded-lg border border-saff/30 bg-saff/5 px-4 py-3 text-xs leading-6 text-slate-400">
              در حال نمایش برنامهٔ پیش‌نمایش است؛ برنامهٔ زندهٔ سمینارها از سرور خوانده می‌شود و ثبت‌نام فقط با سرورِ در دسترس ممکن است.
            </p>
          )}
        </div>
      </section>

      <section className="pb-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          {filtered.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-700 py-20 text-center text-slate-500">
              سمیناری با این فیلتر پیدا نشد؛ فیلترها را عوض کن.
            </div>
          ) : (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {filtered.map((s, i) => {
                const st = statusOf(s.startsAt, s.endsAt);
                const fld = FIELDS.find((x) => x.id === (s.field === "EXP" ? "exp" : s.field === "MATH" ? "math" : "hum"))!;
                return (
                  <Reveal key={s.id} delay={(i % 3) * 90}>
                    <button
                      onClick={() => openSeminar(s)}
                      className="card-hover group block h-full w-full cursor-pointer overflow-hidden rounded-xl border border-slate-800 bg-ink2/70 text-right"
                    >
                      <div className="relative h-40 overflow-hidden">
                        <img src={FIELD_IMG[fld.id]} alt={s.title} className="h-full w-full object-cover transition duration-700 group-hover:scale-108" loading="lazy" width={480} height={180} />
                        <div className="absolute inset-0 bg-gradient-to-t from-ink2 via-ink2/20 to-transparent" />
                        <div className="absolute right-3 top-3"><StatusBadge status={st} /></div>
                        <div className="absolute bottom-3 right-4 left-4 flex items-end justify-between">
                          <h3 className="font-display text-2xl text-slate-50">سمینار {s.title}</h3>
                          <FieldTag f={fld.id} name={fld.name} />
                        </div>
                      </div>
                      <div className="p-5">
                        <div className="flex items-center gap-2.5">
                          <Avatar name={s.teacherName} className="h-9 w-9 text-xs" />
                          <div>
                            <p className="text-sm font-black text-slate-200">{s.teacherName}</p>
                            <p className="text-[11px] text-slate-500">مدرس سمینار</p>
                          </div>
                        </div>
                        <p className="mt-3 line-clamp-2 text-sm leading-7 text-slate-400">{s.intro}</p>
                        <div className="mt-4 flex items-center justify-between border-t border-slate-800 pt-4 text-xs text-slate-500">
                          <span className="flex items-center gap-1.5"><IcCalendar className="h-4 w-4 text-turq" />{weekDay(new Date(s.startsAt).getTime())}، {jDate(new Date(s.startsAt).getTime())}</span>
                          <span className="flex items-center gap-1.5"><IcClock className="h-4 w-4 text-turq" />{fa(s.durationMinutes)} دقیقه</span>
                          <span className={s.price === 0 ? "font-black text-turq" : "font-black text-saff"}>
                            {s.price === 0 ? "رایگان" : money(s.price)}
                          </span>
                        </div>
                        <p className={`mt-2 flex items-center gap-1.5 text-[11px] ${s.remaining > 0 ? "text-turq" : "text-coral"}`}>
                          <IcUsers className="h-3.5 w-3.5" />
                          {s.remaining > 0 ? `${fa(s.remaining)} جای خالی از ${fa(s.capacity)}` : "ظرفیت تکمیل"}
                        </p>
                      </div>
                    </button>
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
  // Route is /seminars/:id — read the id under the name the page uses.
  const { id: slug = "" } = useParams();
  useMeta({
    title: "سمینار معرفی رشته | رَدِ راه",
    description: "جزئیات سمینار زندهٔ معرفی رشته، مدرس، زمان، ظرفیت و ثبت‌نام آنلاین در رَدِ راه.",
    path: `/seminars/${slug}`,
  });
  const { user, toast } = useStore();
  const nav = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const state = useAsync(() => bookingsApi.seminar(slug), [slug]);
  const s = state.data;
  const myReg: ApiSeminarRegistration | null = s?.myRegistration ?? null;

  if (state.loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 pb-24 pt-32 sm:px-6">
        <div className="h-10 w-1/2 animate-pulse rounded-lg bg-ink2" />
        <div className="mt-6 h-64 animate-pulse rounded-2xl bg-ink2/70" />
      </div>
    );
  }

  if (state.error || !s) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 pt-16 text-center">
        <p className="font-display text-3xl text-slate-200">سمیناری با این نشانی پیدا نشد!</p>
        <p className="max-w-md text-sm leading-7 text-slate-500">
          ممکن است سمینار حذف یا آرشیو شده باشد. برنامهٔ تازه را در صفحهٔ سمینارها ببین.
        </p>
        <Link to="/seminars" className="btn-turq">بازگشت به سمینارها</Link>
      </div>
    );
  }

  const st = statusOf(s.startsAt, s.endsAt);
  const fld = FIELDS.find((x) => x.id === (s.field === "EXP" ? "exp" : s.field === "MATH" ? "math" : "hum"))!;
  const full = s.remaining <= 0;

  // ثبت‌نام واقعی: سفارش سمت سرور ساخته می‌شود؛ سمینار رایگان همین‌جا
  // تأیید و سمینار پولی به درگاه بانکی می‌رود. ظرفیت هرگز در مرورگر چک نمی‌شود.
  const register = async () => {
    if (!user) {
      toast("برای ثبت‌نام اول وارد حساب شو.", "info");
      nav("/login");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const result = await bookingsApi.register(s.id, newIdempotencyKey("sem"));
      if (result.order.total > 0) {
        const init = await paymentsApi.payOrder(result.order.id, newIdempotencyKey("pay"));
        window.location.href = init.redirectUrl;
        return;
      }
      toast("ثبت‌نامت نهایی شد! جزئیات در داشبورد است.");
      state.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "ثبت‌نام ممکن نشد؛ دوباره تلاش کن.");
      state.reload();
    } finally {
      setBusy(false);
    }
  };

  // ادامهٔ پرداخت ثبت‌نام در انتظار: همان سفارش قبلی به درگاه می‌رود.
  const resumePayment = async () => {
    if (!myReg?.orderId) return;
    setBusy(true);
    try {
      const init = await paymentsApi.payOrder(myReg.orderId, newIdempotencyKey("pay"));
      window.location.href = init.redirectUrl;
    } catch (e) {
      setError(e instanceof Error ? e.message : "اتصال به درگاه ناموفق بود.");
      setBusy(false);
    }
  };

  const cancel = async () => {
    if (!myReg) return;
    setBusy(true);
    try {
      await bookingsApi.cancelRegistration(myReg.id);
      toast("ثبت‌نامت لغو شد.", "info");
      state.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "لغو ممکن نشد.");
    } finally {
      setBusy(false);
    }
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
                <FieldTag f={fld.id} name={`رشتهٔ ${fld.name}`} />
                {st === "live" && <span className="text-xs font-bold text-coral">همین حالا در حال برگزاری است</span>}
                {full && st !== "ended" && <span className="rounded-full bg-coral/12 px-2.5 py-1 text-[11px] font-black text-coral">ظرفیت تکمیل</span>}
              </div>
              <h1 className="mt-4 font-display text-4xl leading-tight text-slate-50 sm:text-6xl">سمینار معرفی رشتهٔ {s.title}</h1>
              <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-400">
                <span className="flex items-center gap-2"><IcCalendar className="h-4 w-4 text-turq" />{weekDay(new Date(s.startsAt).getTime())}، {jDate(new Date(s.startsAt).getTime())} — ساعت {jTime(new Date(s.startsAt).getTime())}</span>
                <span className="flex items-center gap-2"><IcClock className="h-4 w-4 text-turq" />{fa(s.durationMinutes)} دقیقه</span>
                <span className="flex items-center gap-2"><IcMic className="h-4 w-4 text-turq" />{s.teacherName}</span>
              </div>
            </Reveal>
            <Reveal delay={150}>
              <img src={s.coverImageUrl || FIELD_IMG[fld.id]} alt={s.title} className="h-52 w-full rounded-2xl border border-slate-700 object-cover shadow-2xl" loading="lazy" width={720} height={208} />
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
                  <Avatar name={s.teacherName} className="h-16 w-16 text-xl" />
                  <div>
                    <p className="text-lg font-black text-slate-100">{s.teacherName}</p>
                    <p className="mt-1.5 text-sm leading-7 text-slate-400">{s.teacherBio}</p>
                  </div>
                </div>
              </div>
            </Reveal>

            {s.intro && (
              <Reveal delay={80}>
                <div className="rounded-xl border border-slate-800 bg-ink2/70 p-6">
                  <h2 className="font-display text-2xl text-slate-100">دربارهٔ رشتهٔ {s.title}</h2>
                  <p className="mt-3 leading-8 text-slate-300">{s.intro}</p>
                </div>
              </Reveal>
            )}

            {s.agenda && s.agenda.length > 0 && (
              <Reveal delay={140}>
                <div className="rounded-xl border border-slate-800 bg-ink2/70 p-6">
                  <h2 className="font-display text-2xl text-slate-100">در این سمینار چه می‌گذرد؟</h2>
                  <ol className="mt-5 space-y-0">
                    {s.agenda.map((a, i) => (
                      <li key={a.t} className="relative flex gap-4 pb-6 last:pb-0">
                        {i < s.agenda!.length - 1 && <span className="absolute right-[15px] top-9 h-[calc(100%-2.25rem)] w-px bg-slate-700" />}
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
            )}

            <Reveal delay={180}>
              <div className="rounded-xl border border-slate-800 bg-ink2/70 p-6 text-sm leading-7 text-slate-400">
                <h2 className="font-display text-2xl text-slate-100">چطور شرکت کنم؟</h2>
                <ol className="mt-4 space-y-3">
                  <li className="flex gap-3"><span className="font-black text-turq">۱.</span> با یک کلیک ثبت‌نام کن (برای سمینار پولی، به درگاه بانکی می‌روی).</li>
                  <li className="flex gap-3"><span className="font-black text-turq">۲.</span> تأیید بلافاصله انجام می‌شود و لینک ورود به سمینار در داشبوردت قرار می‌گیرد.</li>
                  <li className="flex gap-3"><span className="font-black text-turq">۳.</span> سرِ ساعت سمینار، از لینک ورود وارد شو و در پرسش و پاسخ زنده شرکت کن.</li>
                </ol>
              </div>
            </Reveal>
          </div>

          {/* سایدبار ثبت‌نام */}
          <div className="lg:sticky lg:top-24 lg:self-start">
            <Reveal delay={100}>
              <div className="rounded-2xl border border-slate-700 bg-ink2 p-6 shadow-xl shadow-black/30">
                <div>
                  <p className="text-xs text-slate-500">هزینهٔ شرکت</p>
                  <p className={`font-display text-3xl ${s.price === 0 ? "text-turq" : "text-saff"}`}>{s.price === 0 ? "رایگان" : money(s.price)}</p>
                </div>
                <div className="mt-5 space-y-2.5 text-sm">
                  <p className="flex items-center justify-between"><span className="text-slate-500">زمان شروع</span><span className="font-black text-slate-200">{jDate(new Date(s.startsAt).getTime())} · {jTime(new Date(s.startsAt).getTime())}</span></p>
                  <p className="flex items-center justify-between"><span className="text-slate-500">مدت سمینار</span><span className="font-black text-slate-200">{fa(s.durationMinutes)} دقیقه</span></p>
                  <p className="flex items-center justify-between"><span className="text-slate-500">نحوهٔ برگزاری</span><span className="font-black text-slate-200">آنلاین و زنده</span></p>
                  <p className="flex items-center justify-between"><span className="text-slate-500">ظرفیت باقی‌مانده</span><span className={`font-black ${full ? "text-coral" : "text-turq"}`}>{full ? "تکمیل است" : `${fa(s.remaining)} جای خالی`}</span></p>
                </div>

                {error && (
                  <p className="mt-4 rounded-lg border border-coral/40 bg-coral/10 px-3 py-2 text-xs leading-6 text-coral">{error}</p>
                )}

                {st === "ended" ? (
                  <div className="mt-5 rounded-lg bg-ink p-4 text-center text-sm text-slate-500">این سمینار پایان یافته است. برای اعلام برنامهٔ سمینارهای بعدی از فرم تماس خبر بگیر.</div>
                ) : myReg ? (
                  <div className="mt-5 space-y-3">
                    <div className="rounded-lg border border-turq/30 bg-turq/5 p-3 text-center text-sm font-black text-turq">
                      {REGISTRATION_STATUS_FA[myReg.status]}
                    </div>
                    {myReg.status === "PENDING" && (
                      <button onClick={resumePayment} disabled={busy || !myReg.orderId} className="btn-saff w-full justify-center py-3 disabled:cursor-not-allowed disabled:opacity-50">
                        {busy ? "در حال اتصال…" : "ادامهٔ پرداخت"}
                      </button>
                    )}
                    {(myReg.status === "PENDING" || myReg.status === "CONFIRMED") && (
                      <button onClick={cancel} disabled={busy} className="btn-ghost w-full justify-center !border-coral/40 !text-coral text-xs">
                        لغو ثبت‌نام
                      </button>
                    )}
                    {myReg.seminar.joinUrl && (
                      <a href={myReg.seminar.joinUrl} target="_blank" rel="noreferrer" className="btn-turq w-full justify-center py-3">
                        ورود به سمینار <IcArrow className="h-5 w-5" />
                      </a>
                    )}
                  </div>
                ) : full ? (
                  <div className="mt-5 rounded-lg bg-ink p-4 text-center text-sm text-coral">ظرفیت این سمینار تکمیل شده است؛ برای اعلام سمینار بعدی خبر بگیر.</div>
                ) : (
                  <button onClick={register} disabled={busy} className="btn-saff mt-5 w-full justify-center py-3 text-base disabled:cursor-not-allowed disabled:opacity-50">
                    {busy ? "در حال ثبت‌نام…" : s.price === 0 ? "ثبت‌نام رایگان" : "ثبت‌نام و پرداخت"}
                    <IcArrow className="h-5 w-5" />
                  </button>
                )}
                <p className="mt-3 flex items-start gap-1.5 text-xs leading-6 text-slate-500">
                  <IcMail className="mt-1 h-3.5 w-3.5 shrink-0" /> ثبت‌نام ظرفیت‌محور است؛ سمت سرور کنترل می‌شود و پس از تأیید، جای شما قطعی می‌شود.
                </p>
              </div>
            </Reveal>
            <Reveal delay={200}>
              <div className="mt-5 rounded-xl border border-slate-800 bg-ink2/70 p-5 text-sm leading-7 text-slate-400">
                <p className="font-black text-slate-200">🎁 تضمین رَدِ راه</p>
                اگر از کیفیت سمینار راضی نبودی، تا ۲۴ ساعت بعد کل هزینه بازگردانده می‌شود.
              </div>
            </Reveal>
          </div>
        </div>
      </section>
    </>
  );
}
