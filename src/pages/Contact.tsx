import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, type PublicSettings } from "../lib/api";
import { CONTACT_INFO, FAQS } from "../lib/data";
import { useMeta } from "../lib/seo";
import { useAsync } from "../lib/hooks";
import { useStore } from "../lib/store";
import {
  IcCheck, IcChev, IcClock, IcMail, IcPhone, IcPin, IcSend, Reveal, SectionHead,
} from "../lib/ui";

/** Formats the canonical 98XXXXXXXXXX number for display. */
const prettyPhone = (value: string) => (value ? `0${value.slice(2)}` : "");

export default function Contact() {
  useMeta({
    title: "تماس با ما | رَدِ راه",
    description: "راه‌های تماس با تیم رَدِ راه: فرم پیام، تلفن پشتیبانی و نشانی دفتر تهران.",
    path: "/contact",
  });
  const { user } = useStore();
  const [params] = useSearchParams();
  const seminar = params.get("seminar");
  const [name, setName] = useState(user?.name ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [phone, setPhone] = useState(user?.phone ?? "");
  const [subject, setSubject] = useState(seminar ? `درخواست شرکت در سمینار: ${seminar}` : "");
  const [body, setBody] = useState("");
  const [company, setCompany] = useState(""); // honeypot — stays empty for humans
  const [err, setErr] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  // Support contacts come from system settings; the static values are the
  // fallback until an administrator fills them in.
  const settings = useAsync<PublicSettings>(async () => (await api.publicSettings()).settings, []);

  const submit = async () => {
    if (name.trim().length < 3) return setErr("اسمت را کامل بنویس.");
    if (email.trim() && !/^\S+@\S+\.\S+$/.test(email.trim())) return setErr("ایمیل معتبر نیست.");
    if (!email.trim() && !phone.trim()) return setErr("ایمیل یا شماره موبایل را بنویس تا بتوانیم پاسخ بدهیم.");
    if (subject.trim().length < 3) return setErr("موضوع پیام را بنویس.");
    if (body.trim().length < 10) return setErr("پیام کمی کوتاه است؛ بیشتر توضیح بده.");
    setErr("");
    setSending(true);
    try {
      await api.sendContact({
        name: name.trim(), email: email.trim() || undefined, phone: phone.trim() || undefined,
        subject: subject.trim(), body: body.trim(), company,
        ...(seminar ? { seminarTitle: seminar } : {}),
      });
      setSent(true);
      setBody("");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "ارسال پیام ممکن نشد؛ دوباره تلاش کن.");
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <section className="dotgrid relative overflow-hidden pb-12 pt-28">
        <div className="pointer-events-none absolute -right-24 top-10 h-80 w-80 rounded-full bg-turq/8 blur-3xl" />
        <div className="relative mx-auto max-w-7xl px-4 sm:px-6">
          <Reveal>
            <p className="mb-2 flex items-center gap-2 text-sm font-bold text-turq">
              <span className="inline-block h-px w-8 bg-turq" /> ارتباط با ما
            </p>
            <h1 className="max-w-2xl font-display text-4xl leading-tight text-slate-50 sm:text-5xl">
              هر سوالی داری، <span className="text-saff">اینجاییم</span>
            </h1>
            <p className="mt-4 max-w-2xl leading-8 text-slate-400">
              دربارهٔ دوره‌ها، مشاوره یا سمینارها سوالی داری؟ پیام بده؛ تیم پشتیبانی رَدِ راه در کمتر از ۲۴ ساعت جواب می‌دهد.
            </p>
          </Reveal>
        </div>
      </section>

      <section className="pb-20">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 sm:px-6 lg:grid-cols-[1fr_380px]">
          {/* فرم */}
          <Reveal>
            <div className="rounded-2xl border border-slate-800 bg-ink2/70 p-6 sm:p-8">
              <h2 className="font-display text-2xl text-slate-100">پیامت را بفرست</h2>
              {seminar && (
                <p className="mt-3 rounded-lg border border-saff/40 bg-saff/10 p-3 text-sm font-bold text-saff">
                  درخواست شرکت در «{seminar}» — همین فرم را پر کن؛ ظرفیت و هزینه را از طرف پشتیبانی پیامک یا ایمیل می‌کنیم.
                </p>
              )}
              {sent && (
                <div className="mt-4 flex items-center gap-3 rounded-lg border border-turq/40 bg-turq/10 p-4 text-sm font-bold text-turq">
                  <IcCheck className="h-5 w-5" /> پیام رسید! جوابش را در ایمیل یا پیامک می‌گیری.
                </div>
              )}
              {err && (
                <div className="mt-4 rounded-lg border border-coral/40 bg-coral/10 p-4 text-sm font-bold text-coral">{err}</div>
              )}
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <label className="block">
                  <span className="mb-1.5 block text-xs font-bold text-slate-400">نام و نام خانوادگی</span>
                  <input value={name} onChange={(e) => setName(e.target.value)} className="inp" placeholder="مثلاً نگار موسوی" />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-bold text-slate-400">ایمیل</span>
                  <input value={email} onChange={(e) => setEmail(e.target.value)} className="inp" dir="ltr" placeholder="you@email.com" />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-xs font-bold text-slate-400">شماره موبایل</span>
                  <input value={phone} onChange={(e) => setPhone(e.target.value)} className="inp" dir="ltr" placeholder="0912…" />
                </label>
                {/* تلهٔ هرزنگار: برای انسان پنهان است؛ ربات‌ها آن را پر می‌کنند و پیام دور ریخته می‌شود */}
                <input value={company} onChange={(e) => setCompany(e.target.value)} className="hidden" tabIndex={-1} autoComplete="off" name="company" aria-hidden="true" />
                <label className="block sm:col-span-2">
                  <span className="mb-1.5 block text-xs font-bold text-slate-400">موضوع</span>
                  <input value={subject} onChange={(e) => setSubject(e.target.value)} className="inp" placeholder="مثلاً سوال دربارهٔ دورهٔ جامع پزشکی" />
                </label>
                <label className="block sm:col-span-2">
                  <span className="mb-1.5 block text-xs font-bold text-slate-400">پیام</span>
                  <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={6} className="inp resize-none" placeholder="هرچه می‌خواهی بگو…" />
                </label>
              </div>
              <button onClick={submit} disabled={sending} className="btn-saff mt-6 px-8 py-3 disabled:cursor-not-allowed disabled:opacity-60">
                {sending ? "در حال ارسال…" : "ارسال پیام"}
                <IcSend className="h-5 w-5 -scale-x-100" />
              </button>
            </div>
          </Reveal>

          {/* اطلاعات تماس */}
          <div className="space-y-4">
            {[
              { ic: <IcPhone className="h-5 w-5" />, t: "تلفن پشتیبانی", v: settings.data?.["site.supportPhone"] ? prettyPhone(settings.data["site.supportPhone"]) : CONTACT_INFO.phone, d: "پاسخ‌گویی فوری در ساعات کاری" },
              { ic: <IcMail className="h-5 w-5" />, t: "ایمیل", v: settings.data?.["site.supportEmail"] || CONTACT_INFO.email, d: "برای مکاتبات رسمی و همکاری" },
              { ic: <IcPin className="h-5 w-5" />, t: "نشانی", v: settings.data?.["site.address"] || CONTACT_INFO.address, d: "مشاوره‌های حضوری اینجا برگزار می‌شود" },
              { ic: <IcClock className="h-5 w-5" />, t: "ساعات کاری", v: settings.data?.["site.supportHours"] || CONTACT_INFO.hours, d: "کلاس‌های آنلاین تا ۱۱ شب" },
            ].map((x, i) => (
              <Reveal key={x.t} delay={i * 80}>
                <div className="flex items-start gap-4 rounded-xl border border-slate-800 bg-ink2/70 p-5 transition hover:border-turq/40">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-turq/12 text-turq">{x.ic}</span>
                  <div>
                    <p className="text-xs font-bold text-slate-500">{x.t}</p>
                    <p className="mt-0.5 font-black text-slate-100">{x.v}</p>
                    <p className="mt-1 text-xs text-slate-500">{x.d}</p>
                  </div>
                </div>
              </Reveal>
            ))}
            <Reveal delay={350}>
              <div className="relative overflow-hidden rounded-xl border border-slate-700">
                <svg viewBox="0 0 400 220" className="w-full bg-pine/40">
                  <defs>
                    <pattern id="g" width="24" height="24" patternUnits="userSpaceOnUse">
                      <circle cx="2" cy="2" r="1" fill="rgba(44,201,188,0.25)" />
                    </pattern>
                  </defs>
                  <rect width="400" height="220" fill="url(#g)" />
                  <path d="M0,150 C80,140 120,90 200,95 C280,100 320,60 400,55" stroke="#2CC9BC" strokeWidth="3" fill="none" strokeDasharray="6 8" opacity="0.7" />
                  <path d="M0,60 C100,70 160,130 260,130 C330,130 360,160 400,170" stroke="#F2A93B" strokeWidth="2.5" fill="none" strokeDasharray="5 9" opacity="0.5" />
                  <g transform="translate(196,80)">
                    <circle r="26" fill="rgba(242,169,59,0.15)" />
                    <path d="M0,-18 C9,-18 15,-11 15,-3 C15,8 0,22 0,22 C0,22 -15,8 -15,-3 C-15,-11 -9,-18 0,-18 Z" fill="#F2A93B" />
                    <circle cy="-3" r="5.5" fill="#0B1826" />
                  </g>
                </svg>
                <p className="absolute bottom-3 right-4 text-xs font-black text-slate-300">📍 مجتمع آموزشی رَدِ راه — تقاطع انقلاب و فلسطین</p>
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* سوالات پرتکرار */}
      <section className="border-t border-slate-800 bg-ink2/40 py-20">
        <div className="mx-auto max-w-3xl px-4 sm:px-6">
          <SectionHead overline="قبل از ارسال پیام" title="شاید جواب همین‌جا باشد" />
          <div className="space-y-3">
            {FAQS.map((f, i) => (
              <Reveal key={f.q} delay={i * 60}>
                <div className="overflow-hidden rounded-xl border border-slate-800 bg-ink2/70">
                  <button
                    onClick={() => setOpenFaq(openFaq === i ? null : i)}
                    className="flex w-full cursor-pointer items-center justify-between gap-4 p-5 text-right transition hover:bg-ink2"
                  >
                    <span className="font-black text-slate-100">{f.q}</span>
                    <IcChev className={`h-5 w-5 shrink-0 text-turq transition-transform duration-300 ${openFaq === i ? "rotate-180" : ""}`} />
                  </button>
                  <div className={`grid transition-all duration-300 ${openFaq === i ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
                    <div className="overflow-hidden">
                      <p className="border-t border-slate-800 p-5 text-sm leading-8 text-slate-400">{f.a}</p>
                    </div>
                  </div>
                </div>
              </Reveal>
            ))}
          </div>
          <Reveal delay={200}>
            <p className="mt-8 text-center text-sm text-slate-500">
              هنوز جوابت را نگرفتی؟ <span className="font-black text-saff">{settings.data?.["site.supportPhone"] ? prettyPhone(settings.data["site.supportPhone"]) : CONTACT_INFO.phone}</span> — تلفن را بردار، خودمان جواب می‌دهیم.
            </p>
          </Reveal>
        </div>
      </section>
    </>
  );
}
