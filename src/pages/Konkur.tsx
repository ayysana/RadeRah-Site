import { useEffect, useMemo, useState } from "react";
import { useMeta } from "../lib/seo";
import { Link, useNavigate } from "react-router-dom";
import {
  FIELDS, FIELD_IMG, fa, jDate, jTime, money, weekDay,
  type FieldId,
} from "../lib/data";
import { bookingsApi, type ApiConsultant, type ApiSlot } from "../lib/bookings";
import { newIdempotencyKey, paymentsApi } from "../lib/payments";
import { useAsync } from "../lib/hooks";
import { useStore } from "../lib/store";
import {
  Avatar, FieldTag, IcArrow, IcCalendar, IcCheck, IcChev, IcClock, IcHeadset,
  IcTarget, IcUsers, Reveal, SectionHead, Stars,
} from "../lib/ui";

/** وضعیت یک رزرو در جریان */
type FlowState =
  | { step: "idle" }
  | { step: "booked"; slotId: string; orderTotal: number; orderId: string }
  | { step: "error"; message: string };

const GRADES = ["دهم", "یازدهم", "دوازدهم", "پشت کنکور"];

/** یک زمانِ قابل رزرو: تاریخ شمسی + ساعت + ظرفیت باقی‌مانده */
function SlotButton({
  slot, active, onClick,
}: { slot: ApiSlot; active: boolean; onClick: () => void }) {
  const full = slot.remaining <= 0;
  const start = new Date(slot.startsAt);
  return (
    <button
      onClick={onClick}
      disabled={full}
      className={`group flex cursor-pointer flex-col gap-1.5 rounded-xl border p-3 text-right transition-all duration-200 disabled:cursor-not-allowed disabled:opacity-40 ${
        active ? "border-turq bg-turq/10 shadow-lg shadow-turq/10" : "border-slate-800 bg-ink hover:border-slate-600"
      }`}
    >
      <p className="text-xs font-black text-slate-200">{weekDay(start.getTime())}، {jDate(start.getTime())}</p>
      <p className="flex items-center gap-1.5 text-sm font-bold text-slate-300">
        <IcClock className="h-3.5 w-3.5 text-turq" />{jTime(start.getTime())}
        <span className="text-[10px] font-bold text-slate-500">({fa(slot.durationMinutes)} دقیقه)</span>
      </p>
      <p className="flex items-center justify-between text-[11px]">
        <span className="text-slate-500">{slot.format === "ONLINE" ? "آنلاین" : "حضوری"}</span>
        <span className={`font-black ${full ? "text-coral" : "text-turq"}`}>
          {full ? "تکمیل" : `${fa(slot.remaining)} جای خالی`}
        </span>
      </p>
      <p className="text-xs font-black text-saff">{slot.price === 0 ? "رایگان" : money(slot.price)}</p>
    </button>
  );
}

export default function Konkur() {
  const { user, toast } = useStore();
  useMeta({
    title: "مشاورهٔ کنکور با رتبه‌برترها | رَدِ راه",
    description: "رزرو جلسهٔ مشاورهٔ آنلاین یا حضوری با مشاورهای رتبه‌برتر تجربی، ریاضی و انسانی؛ زمان آزاد را ببین و همین حالا رزرو کن.",
    path: "/konkur",
  });
  const nav = useNavigate();
  const [field, setField] = useState<FieldId>("exp");
  const [consultantId, setConsultantId] = useState<string | null>(null);
  const [grade, setGrade] = useState("دوازدهم");
  const [note, setNote] = useState("");
  const [slotId, setSlotId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [flow, setFlow] = useState<FlowState>({ step: "idle" });

  const f = FIELDS.find((x) => x.id === field)!;
  const apiField = field === "exp" ? "EXP" : field === "math" ? "MATH" : "HUM";

  /* مشاورها از سرور می‌آیند؛ تا زمان پاسخ، پیام بارگذاری نشان بده. */
  const consultantsState = useAsync(() => bookingsApi.consultants(apiField), [apiField]);
  const consultants = consultantsState.data?.items ?? [];
  const consultant: ApiConsultant | null =
    consultants.find((c) => c.id === consultantId) ??
    consultants.find((c) => c.openSlots > 0) ??
    consultants[0] ??
    null;

  useEffect(() => {
    // انتخاب خودکار اولین مشاورِ هم‌رشته با زمان آزاد پس از بارگذاری
    if (!consultantId && consultants.length > 0) {
      const pick = consultants.find((c) => c.openSlots > 0) ?? consultants[0];
      setConsultantId(pick.id);
    }
  }, [consultants, consultantId]);

  const slotsState = useAsync(
    () => (consultant ? bookingsApi.slots(consultant.id, 14) : Promise.resolve({ items: [] as ApiSlot[] })),
    [consultant?.id],
  );
  const slots = slotsState.data?.items ?? [];

  // گروه‌بندی زمان‌ها بر اساس روز
  const days = useMemo(() => {
    const map = new Map<string, ApiSlot[]>();
    for (const slot of slots) {
      const key = slot.startsAt.slice(0, 10);
      map.set(key, [...(map.get(key) ?? []), slot]);
    }
    return [...map.entries()];
  }, [slots]);

  const selectedSlot = slots.find((s) => s.id === slotId) ?? null;

  const changeField = (id: FieldId) => {
    setField(id);
    setConsultantId(null);
    setSlotId(null);
  };

  // رزرو نهایی: سفارش در سرور ساخته می‌شود (قیمت و ظرفیت سمت سرور چک می‌شود)؛
  // جلسهٔ رایگان همین‌جا تأیید می‌شود و جلسهٔ پولی به درگاه بانکی می‌رود.
  const submit = async () => {
    if (!user) {
      toast("برای رزرو جلسه اول وارد حساب شو.", "info");
      nav("/login");
      return;
    }
    if (!consultant || !selectedSlot) {
      setFlow({ step: "error", message: "ابتدا مشاور و زمان جلسه را انتخاب کن." });
      return;
    }
    setError("");
    setBusy(true);
    try {
      const result = await bookingsApi.book(
        selectedSlot.id,
        { grade, note: note.trim() || undefined },
        newIdempotencyKey("book"),
      );
      if (result.order.total > 0) {
        const init = await paymentsApi.payOrder(result.order.id, newIdempotencyKey("pay"));
        window.location.href = init.redirectUrl; // درگاه واقعی؛ بازگشت به صفحهٔ نتیجه
        return;
      }
      setFlow({ step: "booked", slotId: selectedSlot.id, orderTotal: 0, orderId: result.order.id });
      toast("جلسه‌ات رزرو شد! جزئیات در داشبورد است.");
      setNote("");
      slotsState.reload();
    } catch (e) {
      const message = e instanceof Error ? e.message : "رزرو ممکن نشد؛ دوباره تلاش کن.";
      setFlow({ step: "error", message });
      slotsState.reload();
    } finally {
      setBusy(false);
    }
  };

  const setError = (message: string) => setFlow({ step: "error", message });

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
              برای هر سه رشته و هر سه پایه، مشاور رتبه‌برتر، برنامهٔ شخصی و پایش هفتگی. زمان آزاد را همین‌جا رزرو کن؛ جلسهٔ رایگان بلافاصله تأیید می‌شود.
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
                    <img src={FIELD_IMG[x.id]} alt={x.name} className="h-full w-full object-cover transition duration-700 group-hover:scale-105" loading="lazy" width={480} height={180} />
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
              { t: "رزرو زمان", d: "از زمان‌های آزاد مشاور، زمان مناسب خودت را انتخاب می‌کنی.", ic: <IcCalendar className="h-6 w-6" /> },
              { t: "جلسهٔ اول", d: "تحلیل وضعیت فعلی، ترازها و عادت‌های مطالعاتی‌ات.", ic: <IcHeadset className="h-6 w-6" /> },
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

      {/* رزرو جلسه */}
      <section className="py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <SectionHead
            overline="رزرو جلسه"
            title="مشاورت را انتخاب کن و زمان آزاد را رزرو کن"
            desc="زمان‌ها از برنامهٔ واقعی مشاورها می‌آید؛ ظرفیت هر زمان سمت سرور کنترل می‌شود و پس از رزرو قطعی است."
          />
          <div className="grid gap-8 lg:grid-cols-[1fr_380px]">
            <div>
              {/* ۱. انتخاب مشاور */}
              <p className="mb-3 text-sm font-black text-slate-300">۱. انتخاب مشاور <span className="mr-2 font-normal text-slate-500">(مشاورهای {f.name} اولویت‌بندی شده‌اند)</span></p>
              {consultantsState.loading ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  {[0, 1, 2, 3].map((i) => <div key={i} className="h-24 animate-pulse rounded-xl bg-ink2" />)}
                </div>
              ) : consultantsState.error ? (
                <div className="rounded-xl border border-coral/40 bg-coral/5 p-5 text-sm leading-7 text-coral">
                  بارگذاری مشاورها از سرور ممکن نشد. اتصال را بررسی کن و صفحه را تازه‌سازی کن.
                </div>
              ) : consultants.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-700 p-8 text-center text-sm text-slate-500">
                  فعلاً مشاوری برای رشتهٔ {f.name} در دسترس نیست؛ از <Link to="/contact" className="font-black text-saff">فرم تماس</Link> باخبر شو.
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {consultants.map((c) => {
                    const sel = c.id === consultant?.id;
                    const fld = FIELDS.find((x) => x.id === field)!;
                    return (
                      <button
                        key={c.id}
                        onClick={() => { setConsultantId(c.id); setSlotId(null); }}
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
                          <FieldTag f={field} name={fld.name} />
                          <span className="flex items-center gap-1"><Stars value={c.rating} size="w-3 h-3" /> {fa(c.rating)}</span>
                          <span className={`font-black ${c.openSlots > 0 ? "text-turq" : "text-slate-600"}`}>
                            {c.openSlots > 0 ? `${fa(c.openSlots)} زمان آزاد` : "بدون زمان آزاد"}
                          </span>
                        </div>
                        <p className="mt-2 text-xs font-black text-saff">{c.price === 0 ? "رایگان" : `${money(c.price)} / جلسه`}</p>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* ۲. انتخاب زمان */}
              <p className="mb-3 mt-8 text-sm font-black text-slate-300">۲. انتخاب زمان جلسه</p>
              {consultant && (
                slotsState.loading ? (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <div key={i} className="h-28 animate-pulse rounded-xl bg-ink2" />)}
                  </div>
                ) : slotsState.error ? (
                  <div className="rounded-xl border border-coral/40 bg-coral/5 p-5 text-sm text-coral">بارگذاری زمان‌ها ممکن نشد؛ دوباره تلاش کن.</div>
                ) : days.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-700 p-8 text-center text-sm leading-7 text-slate-500">
                    {consultant.name} در دو هفتهٔ آینده زمان آزادی ندارد. از طریق <Link to="/contact" className="font-black text-saff">فرم تماس</Link> زمان پیشنهاد بده یا مشاور دیگری را انتخاب کن.
                  </div>
                ) : (
                  <div className="space-y-6 rounded-xl border border-slate-800 bg-ink2/60 p-5">
                    {days.map(([dayKey, daySlots]) => (
                      <div key={dayKey}>
                        <p className="mb-2 flex items-center gap-2 text-xs font-black text-slate-400">
                          <IcCalendar className="h-4 w-4 text-turq" />
                          {weekDay(new Date(daySlots[0].startsAt).getTime())}، {jDate(new Date(daySlots[0].startsAt).getTime())}
                        </p>
                        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                          {daySlots.map((slot) => (
                            <SlotButton
                              key={slot.id}
                              slot={slot}
                              active={slot.id === slotId}
                              onClick={() => setSlotId(slot.id)}
                            />
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )
              )}

              {/* ۳. جزئیات جلسه */}
              {consultant && (
                <div className="mt-6 grid gap-4 rounded-xl border border-slate-800 bg-ink2/60 p-5 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-bold text-slate-400">پایهٔ تحصیلی</span>
                    <select value={grade} onChange={(e) => setGrade(e.target.value)} className="inp cursor-pointer">
                      {GRADES.map((g) => <option key={g} value={g}>{g}</option>)}
                    </select>
                  </label>
                  <label className="block sm:col-span-2">
                    <span className="mb-1.5 block text-xs font-bold text-slate-400">توضیح برای مشاور (اختیاری)</span>
                    <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} className="inp resize-none" placeholder="مثلاً: نمرات ریاضی‌ام افت کرده؛ می‌خواهم برنامهٔ هفتگی دقیق‌تری داشته باشم." />
                  </label>
                </div>
              )}
              {flow.step === "error" && (
                <div className="mt-4 rounded-lg border border-coral/40 bg-coral/10 p-3 text-sm font-bold text-coral">{flow.message}</div>
              )}
            </div>

            {/* خلاصه و پرداخت */}
            <div className="lg:sticky lg:top-24 lg:self-start">
              <div className="rounded-2xl border border-saff/30 bg-ink2 p-6 shadow-xl shadow-black/30">
                {flow.step === "booked" ? (
                  <div className="text-center">
                    <p className="flex items-center justify-center gap-2 font-black text-turq"><IcCheck className="h-5 w-5" /> جلسه‌ات رزرو شد</p>
                    <p className="mt-3 text-sm leading-7 text-slate-400">
                      یادآور جلسه از طریق پیامک می‌رسد و جزئیات کامل در داشبوردت است.
                    </p>
                    <Link to="/dashboard?tab=consultation" className="btn-turq mt-4 w-full justify-center">مشاهده در داشبورد</Link>
                    <button
                      onClick={() => { setFlow({ step: "idle" }); slotsState.reload(); }}
                      className="btn-ghost mt-2 w-full justify-center text-xs"
                    >
                      رزرو جلسهٔ دیگر
                    </button>
                  </div>
                ) : (
                  <>
                    <p className="font-display text-2xl text-slate-100">خلاصهٔ رزرو</p>
                    <div className="mt-4 space-y-3 text-sm">
                      <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                        <span className="text-slate-500">مشاور</span>
                        <span className="font-black text-slate-200">{consultant?.name ?? "—"}</span>
                      </div>
                      <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                        <span className="text-slate-500">رشته / پایه</span>
                        <span className="font-black text-slate-200">{f.name} · {grade}</span>
                      </div>
                      <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                        <span className="flex items-center gap-1.5 text-slate-500"><IcCalendar className="h-4 w-4" /> زمان</span>
                        <span className="font-black text-slate-200">
                          {selectedSlot
                            ? `${weekDay(new Date(selectedSlot.startsAt).getTime())} ${jDate(new Date(selectedSlot.startsAt).getTime())} · ${jTime(new Date(selectedSlot.startsAt).getTime())}`
                            : "زمانی انتخاب نشده"}
                        </span>
                      </div>
                      <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                        <span className="flex items-center gap-1.5 text-slate-500"><IcClock className="h-4 w-4" /> مدت جلسه</span>
                        <span className="font-black text-slate-200">
                          {selectedSlot ? `${fa(selectedSlot.durationMinutes)} دقیقه · ${selectedSlot.format === "ONLINE" ? "آنلاین" : "حضوری"}` : "—"}
                        </span>
                      </div>
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-slate-400">هزینهٔ جلسه</span>
                        <span className="font-display text-2xl text-saff">
                          {selectedSlot ? (selectedSlot.price === 0 ? "رایگان" : money(selectedSlot.price)) : "—"}
                        </span>
                      </div>
                    </div>
                    <button
                      onClick={submit}
                      disabled={busy || !selectedSlot}
                      className="btn-saff mt-5 w-full justify-center py-3 text-base disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {busy ? "در حال رزرو…" : selectedSlot?.price ? "رزرو و پرداخت" : "رزرو جلسه"}
                      <IcArrow className="h-5 w-5" />
                    </button>
                    <p className="mt-3 text-center text-xs leading-6 text-slate-500">
                      {user
                        ? "جلسهٔ رایگان بلافاصله تأیید می‌شود؛ جلسهٔ پولی بعد از پرداخت درگاه بانکی."
                        : "برای رزرو، ابتدا وارد حساب شو."}
                    </p>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* یادآوری مشاوره */}
      <section className="pb-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <Reveal>
            <div className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-turq/30 bg-pine/40 p-8 sm:flex-row sm:items-center">
              <div className="flex items-start gap-4">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-turq/15 text-turq"><IcTarget className="h-6 w-6" /></span>
                <div>
                  <p className="font-display text-xl text-slate-100">برنامهٔ مشاورهٔ خودت را داشته باش</p>
                  <p className="mt-1 max-w-xl text-sm leading-7 text-slate-400">جلسهٔ اول، تحلیل کامل وضعیت مطالعاتی است؛ پس از آن برنامهٔ هفتگی شخصی‌سازی‌شده و پایش مداوم داری.</p>
                </div>
              </div>
              <button onClick={submit} disabled={busy || !selectedSlot} className="btn-turq shrink-0 justify-center disabled:cursor-not-allowed disabled:opacity-50">
                همین حالا رزرو کن <IcArrow className="h-5 w-5" />
              </button>
            </div>
          </Reveal>
        </div>
      </section>
    </>
  );
}
