import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  COUNSELORS, FIELDS, FIELD_IMG, TIME_SLOTS, fa, jDate, money,
  type FieldId,
} from "../lib/data";
import { useStore } from "../lib/store";
import {
  Avatar, FieldTag, IcArrow, IcCalendar, IcCheck, IcChev, IcClock, IcHeadset,
  IcTarget, IcUsers, Reveal, SectionHead, Stars,
} from "../lib/ui";

const NEXT_DAYS = Array.from({ length: 7 }, (_, i) => jDate(Date.now() + (i + 1) * 86_400_000));

export default function Konkur() {
  const { user, addBooking, toast } = useStore();
  const nav = useNavigate();
  const [field, setField] = useState<FieldId>("exp");
  const [counselorId, setCounselorId] = useState("c1");
  const [grade, setGrade] = useState("دوازدهم");
  const [format, setFormat] = useState("آنلاین");
  const [date, setDate] = useState(NEXT_DAYS[1]);
  const [time, setTime] = useState(TIME_SLOTS[4]);

  const f = FIELDS.find((x) => x.id === field)!;
  const counselors = useMemo(
    () => [...COUNSELORS.filter((c) => c.field === field), ...COUNSELORS.filter((c) => c.field !== field)],
    [field],
  );
  const counselor = COUNSELORS.find((c) => c.id === counselorId) ?? COUNSELORS[0];

  const changeField = (id: FieldId) => {
    setField(id);
    const first = COUNSELORS.find((c) => c.field === id);
    if (first) setCounselorId(first.id);
  };

  const submit = () => {
    if (!user) {
      toast("برای رزرو مشاوره اول وارد حساب شو.", "info");
      nav("/login");
      return;
    }
    if (user.balance < counselor.price) {
      toast("موجودی کیف پول کافی نیست؛ از داشبورد کیف پول را شارژ کن.", "err");
      nav("/dashboard");
      return;
    }
    const ok = addBooking({
      userId: user.id, userName: user.name, counselorId: counselor.id, fieldId: field,
      grade, date, time, format, price: counselor.price,
    });
    if (!ok) toast("رزرو انجام نشد؛ موجودی کافی نیست.", "err");
  };

  return (
    <>
      {/* سربرگ */}
      <section className="dotgrid relative overflow-hidden pb-16 pt-28">
        <div className="pointer-events-none absolute -left-20 top-0 h-80 w-80 rounded-full bg-turq/8 blur-3xl" />
        <div className="relative mx-auto max-w-7xl px-4 sm:px-6">
          <Reveal>
            <p className="mb-2 flex items-center gap-2 text-sm font-bold text-turq">
              <span className="inline-block h-px w-8 bg-turq" /> بخش کنکور
            </p>
            <h1 className="max-w-2xl font-display text-4xl leading-tight text-slate-50 sm:text-5xl">
              مشاورهٔ کنکور؛ از <span className="text-saff">برنامه</span> تا <span className="text-turq">رتبه</span>
            </h1>
            <p className="mt-4 max-w-2xl leading-8 text-slate-400">
              تمرکز این بخش روی مشاورهٔ تخصصی است؛ برای هر سه رشته و هر سه پایه، مشاور رتبه‌برتر، برنامهٔ شخصی و پایش هفتگی داری.
            </p>
          </Reveal>
        </div>
      </section>

      {/* انتخاب رشته و پایه */}
      <section className="py-10">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="grid gap-4 sm:grid-cols-3">
            {FIELDS.map((x, i) => (
              <Reveal key={x.id} delay={i * 90}>
                <button
                  onClick={() => changeField(x.id)}
                  className={`group w-full cursor-pointer overflow-hidden rounded-xl border text-right transition-all duration-300 ${
                    field === x.id ? "border-saff/60 bg-pine/50 shadow-lg shadow-saff/5" : "border-slate-800 bg-ink2/60 hover:border-slate-600"
                  }`}
                >
                  <div className="relative h-28 overflow-hidden">
                    <img src={FIELD_IMG[x.id]} alt={x.name} className="h-full w-full object-cover transition duration-700 group-hover:scale-105" loading="lazy" />
                    <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/40 to-transparent" />
                    <div className="absolute bottom-3 right-4 flex items-center gap-2">
                      <h3 className="font-display text-3xl text-slate-50">{x.name}</h3>
                      {field === x.id && <span className="rounded-full bg-saff px-2 py-0.5 text-[10px] font-black text-ink">انتخاب‌شده</span>}
                    </div>
                  </div>
                  <p className="px-4 py-3 text-xs leading-6 text-slate-400">{x.desc.slice(0, 90)}…</p>
                </button>
              </Reveal>
            ))}
          </div>

          {/* پایه‌ها */}
          <div key={field} className="mt-10 grid gap-5 lg:grid-cols-3">
            {f.grades.map((g, gi) => (
              <Reveal key={g.id} delay={gi * 100}>
                <div className="group h-full rounded-xl border border-slate-800 bg-ink2/70 p-6 transition-all duration-300 hover:-translate-y-1 hover:border-turq/50">
                  <div className="flex items-center justify-between">
                    <span className="font-display text-5xl text-turq/20 transition group-hover:text-turq/50">{fa(String(gi + 1).padStart(2, "0"))}</span>
                    <span className="rounded-full border border-saff/40 bg-saff/10 px-3 py-1 text-[11px] font-black text-saff">{g.tag}</span>
                  </div>
                  <h3 className="mt-2 font-display text-2xl text-slate-100">{g.title}</h3>
                  <p className="mt-2 text-sm leading-7 text-slate-400">{g.desc}</p>
                  <div className="mt-4 space-y-1.5 border-t border-slate-800 pt-4">
                    {g.services.map((s) => (
                      <p key={s} className="flex items-center gap-2 text-sm text-slate-300">
                        <IcCheck className="h-4 w-4 shrink-0 text-turq" /> {s}
                      </p>
                    ))}
                  </div>
                  <div className="mt-4 grid grid-cols-2 gap-2">
                    {g.stat.map((st) => (
                      <div key={st.label} className="rounded-lg bg-ink px-3 py-2.5 text-center">
                        <p className="text-sm font-black text-saff">{st.value}</p>
                        <p className="mt-0.5 text-[10px] text-slate-500">{st.label}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* مراحل مشاوره */}
      <section className="border-y border-slate-800 bg-ink2/40 py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <SectionHead overline="چطور کار می‌کند؟" title="مسیر مشاوره در چهار قدم" />
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { t: "انتخاب مشاور", d: "مشاور هم‌رشته‌ات را بر اساس رتبه و تخصص انتخاب می‌کنی.", ic: <IcUsers className="h-6 w-6" /> },
              { t: "جلسهٔ اول", d: "تحلیل وضعیت فعلی، ترازها و عادت‌های مطالعاتی‌ات.", ic: <IcHeadset className="h-6 w-6" /> },
              { t: "برنامهٔ شخصی", d: "برنامهٔ هفتگی دقیق، متناسب با مدرسه و توانت دریافت می‌کنی.", ic: <IcTarget className="h-6 w-6" /> },
              { t: "پایش هفتگی", d: "هر هفته اجرا بررسی می‌شود و برنامه به‌روز می‌شود.", ic: <IcChev className="h-6 w-6 rotate-180" /> },
            ].map((s, i) => (
              <Reveal key={s.t} delay={i * 90}>
                <div className="relative h-full rounded-xl border border-slate-800 bg-ink p-6 transition hover:border-saff/40">
                  <span className="absolute left-4 top-4 font-display text-4xl text-slate-800">{fa(i + 1)}</span>
                  <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-turq/12 text-turq">{s.ic}</span>
                  <h3 className="mt-4 font-display text-xl text-slate-100">{s.t}</h3>
                  <p className="mt-2 text-sm leading-7 text-slate-400">{s.d}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* رزرو مشاوره */}
      <section className="py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <SectionHead
            overline="رزرو جلسه"
            title="مشاورت را انتخاب کن و همین امروز رزرو کن"
            desc="هزینهٔ جلسه از کیف پول کسر می‌شود؛ در صورت لغو تا ۲۴ ساعت قبل، تمام مبلغ برمی‌گردد."
          />
          <div className="grid gap-8 lg:grid-cols-[1fr_380px]">
            <div>
              <p className="mb-3 text-sm font-black text-slate-300">۱. انتخاب مشاور <span className="mr-2 font-normal text-slate-500">(مشاورهای {f.name} اولویت‌بندی شده‌اند)</span></p>
              <div className="grid gap-3 sm:grid-cols-2">
                {counselors.map((c) => {
                  const fld = FIELDS.find((x) => x.id === c.field)!;
                  const sel = c.id === counselorId;
                  return (
                    <button
                      key={c.id}
                      onClick={() => setCounselorId(c.id)}
                      className={`cursor-pointer rounded-xl border p-4 text-right transition-all duration-200 ${
                        sel ? "border-turq bg-turq/8 shadow-lg shadow-turq/10" : "border-slate-800 bg-ink2/60 hover:border-slate-600"
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <Avatar name={c.name} className="h-11 w-11" />
                        <div className="flex-1">
                          <p className="text-sm font-black text-slate-100">{c.name}</p>
                          <p className="text-[11px] font-bold text-saff">{c.rank}</p>
                        </div>
                        {sel && <span className="flex h-6 w-6 items-center justify-center rounded-full bg-turq text-ink"><IcCheck className="h-4 w-4" /></span>}
                      </div>
                      <div className="mt-3 flex items-center justify-between text-[11px] text-slate-500">
                        <FieldTag f={c.field} name={fld.name} />
                        <span className="flex items-center gap-1"><Stars value={c.rating} size="w-3 h-3" /> {fa(c.rating)}</span>
                        <span className="font-black text-turq">{money(c.price)}</span>
                      </div>
                    </button>
                  );
                })}
              </div>

              <p className="mb-3 mt-8 text-sm font-black text-slate-300">۲. جزئیات جلسه</p>
              <div className="grid gap-4 rounded-xl border border-slate-800 bg-ink2/60 p-5 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1.5 block text-xs font-bold text-slate-400">پایهٔ تحصیلی</span>
                  <select value={grade} onChange={(e) => setGrade(e.target.value)} className="inp cursor-pointer">
                    {["دهم", "یازدهم", "دوازدهم", "پشت کنکور"].map((g) => <option key={g} value={g}>{g}</option>)}
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-bold text-slate-400">نوع جلسه</span>
                  <select value={format} onChange={(e) => setFormat(e.target.value)} className="inp cursor-pointer">
                    <option value="آنلاین">آنلاین (ویدئویی)</option>
                    <option value="حضوری">حضوری — تهران، مجتمع رَدِ راه</option>
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-bold text-slate-400">تاریخ</span>
                  <select value={date} onChange={(e) => setDate(e.target.value)} className="inp cursor-pointer">
                    {NEXT_DAYS.map((d) => <option key={d} value={d}>{d}</option>)}
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-bold text-slate-400">ساعت</span>
                  <select value={time} onChange={(e) => setTime(e.target.value)} className="inp cursor-pointer">
                    {TIME_SLOTS.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </label>
              </div>
            </div>

            {/* خلاصه */}
            <div className="lg:sticky lg:top-24 lg:self-start">
              <div className="rounded-2xl border border-saff/30 bg-ink2 p-6 shadow-xl shadow-black/30">
                <p className="font-display text-2xl text-slate-100">خلاصهٔ رزرو</p>
                <div className="mt-4 space-y-3 text-sm">
                  <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                    <span className="text-slate-500">مشاور</span>
                    <span className="font-black text-slate-200">{counselor.name}</span>
                  </div>
                  <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                    <span className="text-slate-500">رشته / پایه</span>
                    <span className="font-black text-slate-200">{f.name} · {grade}</span>
                  </div>
                  <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                    <span className="flex items-center gap-1.5 text-slate-500"><IcCalendar className="h-4 w-4" /> تاریخ</span>
                    <span className="font-black text-slate-200">{date} · {time}</span>
                  </div>
                  <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                    <span className="flex items-center gap-1.5 text-slate-500"><IcClock className="h-4 w-4" /> مدت جلسه</span>
                    <span className="font-black text-slate-200">۶۰ دقیقه · {format}</span>
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-slate-400">هزینهٔ جلسه</span>
                    <span className="font-display text-2xl text-saff">{money(counselor.price)}</span>
                  </div>
                </div>
                <button onClick={submit} className="btn-saff mt-5 w-full justify-center py-3 text-base">
                  تأیید و رزرو جلسه
                  <IcArrow className="h-5 w-5" />
                </button>
                {user ? (
                  <p className="mt-3 text-center text-xs text-slate-500">
                    موجودی کیف پول تو: <span className="font-black text-turq">{money(user.balance)}</span>
                  </p>
                ) : (
                  <p className="mt-3 text-center text-xs text-slate-500">برای رزرو، ابتدا وارد حساب شو.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
