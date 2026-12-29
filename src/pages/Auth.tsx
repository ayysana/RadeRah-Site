import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, ApiError, type PublicUser } from "../lib/api";
import { useStore } from "../lib/store";
import { IcArrow, IcCheck, IcLogo, IcShield, IcSpark } from "../lib/ui";
import { useMeta } from "../lib/seo";

/* شِل مشترک ورود/ثبت‌نام — بدون تغییر طراحی */
function AuthShell({ children, title, sub }: { children: ReactNode; title: string; sub: ReactNode }) {
  return (
    <section className="dotgrid relative flex min-h-screen items-center overflow-hidden px-4 py-28">
      <div className="pointer-events-none absolute -left-32 top-20 h-96 w-96 rounded-full bg-turq/8 blur-3xl" />
      <div className="pointer-events-none absolute -right-24 bottom-10 h-80 w-80 rounded-full bg-saff/8 blur-3xl" />
      <svg className="pointer-events-none absolute inset-0 h-full w-full opacity-30" aria-hidden="true">
        <path className="dash-anim" d="M-40,200 C260,260 520,120 820,160 C1120,200 1280,90 1500,120" stroke="#2CC9BC" strokeWidth="2" fill="none" />
      </svg>
      <div className="relative mx-auto w-full max-w-md">
        <div className="mb-6 text-center">
          <Link to="/" className="inline-flex items-center gap-3">
            <IcLogo className="h-12 w-12" />
            <span className="font-display text-3xl text-slate-50">رَدِ راه</span>
          </Link>
        </div>
        <div className="rounded-2xl border border-slate-700 bg-ink2/90 p-7 shadow-2xl shadow-black/50 backdrop-blur-sm sm:p-8">
          <h1 className="font-display text-3xl text-slate-50">{title}</h1>
          <p className="mt-2 text-sm leading-7 text-slate-400">{sub}</p>
          {children}
        </div>
      </div>
    </section>
  );
}

function ErrBanner({ err }: { err: string }) {
  if (!err) return null;
  return <p className="rounded-lg border border-coral/40 bg-coral/10 p-3 text-sm font-bold text-coral">{err}</p>;
}

function SubmitBtn({ busy, children }: { busy: boolean; children: ReactNode }) {
  return (
    <button type="submit" disabled={busy} className="btn-saff w-full justify-center py-3 text-base disabled:cursor-not-allowed disabled:opacity-60">
      {busy ? (
        <span className="inline-block h-5 w-5 animate-spin rounded-full border-2 border-slate-900/40 border-t-slate-900" />
      ) : (
        children
      )}
    </button>
  );
}

/* تایمر شمارش معکوس */
function useCountdown(seconds: number) {
  const [left, setLeft] = useState(seconds);
  const startRef = useRef(Date.now());
  useEffect(() => {
    const t = setInterval(() => {
      setLeft(Math.max(0, seconds - Math.floor((Date.now() - startRef.current) / 1000)));
    }, 500);
    return () => clearInterval(t);
  }, [seconds]);
  return { left, restart: () => (startRef.current = Date.now()) };
}

const fa = (v: string | number): string => String(v).replace(/[0-9]/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[+d]);

/* ================= ورود ================= */

export function Login() {
  useMeta({
    title: "ورود به رَدِ راه | رَدِ راه",
    description: "ورود داوطلبان با شمارهٔ موبایل و کد یک‌بارمصرف.",
    noIndex: true,
  });

  const nav = useNavigate();
  const { requestOtp, verifyOtp, adminLogin, mfaRecover, refreshMe, toast } = useStore();
  const [tab, setTab] = useState<"student" | "staff">("student");

  /* --- دانشجو: ورود با کد یک‌بارمصرف --- */
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"phone" | "code">("phone");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const cd = useCountdown(120);

  const afterAuth = (au: PublicUser) => {
    nav(au.role === "STUDENT" ? "/dashboard" : "/admin");
  };

  const sendCode = async (e?: FormEvent) => {
    e?.preventDefault();
    setErr("");
    if (phone.replace(/\D/g, "").length < 10) return setErr("شمارهٔ موبایل را کامل وارد کن.");
    setBusy(true);
    try {
      const resendAfterMs = await requestOtp(phone);
      setStep("code");
      cd.restart();
      toast("کد تأیید برایت پیامک شد.", "info");
      void resendAfterMs;
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : "ارسال کد ناموفق بود.");
    } finally {
      setBusy(false);
    }
  };

  const checkCode = async (e: FormEvent) => {
    e.preventDefault();
    setErr("");
    if (code.replace(/\D/g, "").length !== 6) return setErr("کد ۶ رقمی پیامک‌شده را وارد کن.");
    setBusy(true);
    try {
      const au = await verifyOtp(phone, code);
      afterAuth(au);
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : "تأیید کد ناموفق بود.");
    } finally {
      setBusy(false);
    }
  };

  /* --- کارکنان: ایمیل + رمز + کد دومرحله‌ای --- */
  const [email, setEmail] = useState("");
  const [pass, setPass] = useState("");
  const [totp, setTotp] = useState("");
  const [mfaStep, setMfaStep] = useState(false);
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [recoveryCode, setRecoveryCode] = useState("");
  const [enrollmentSecret, setEnrollmentSecret] = useState("");
  const [newRecoveryCodes, setNewRecoveryCodes] = useState<string[]>([]);

  const staffLogin = async (e: FormEvent) => {
    e.preventDefault();
    setErr("");
    setBusy(true);
    try {
      if (recoveryMode) {
        if (enrollmentSecret) {
          const result = await api.mfaEnable(totp.trim());
          setNewRecoveryCodes(result.recoveryCodes);
          setEnrollmentSecret("");
          await refreshMe();
          return;
        }
        await mfaRecover(email.trim(), pass, recoveryCode.trim().toUpperCase());
        const setup = await api.mfaSetup();
        setEnrollmentSecret(setup.secret);
        setTotp("");
        return;
      }
      const au = await adminLogin(email.trim(), pass, totp.trim() || undefined);
      afterAuth(au);
    } catch (e2) {
      if (e2 instanceof ApiError) {
        const mfaRequired = (e2.details as { mfaRequired?: boolean } | undefined)?.mfaRequired;
        if (mfaRequired) {
          setMfaStep(true);
          setErr("کد تأیید دومرحله‌ای را وارد کن.");
        } else {
          setErr(e2.message);
        }
      } else {
        setErr("ورود ناموفق بود.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell
      title="ورود به حساب"
      sub={
        <>خوش برگشتی! ادامهٔ مسیر منتظرته. <span className="font-bold text-turq">داشبورد، دوره‌ها و کیف پولت</span> همین‌جاست.</>
      }
    >
      {/* تب دانشجو / کارکنان */}
      <div className="mt-6 grid grid-cols-2 gap-2 rounded-xl border border-slate-800 bg-ink p-1">
        <button
          type="button"
          onClick={() => { setTab("student"); setErr(""); }}
          className={`cursor-pointer rounded-lg px-3 py-2 text-sm font-bold transition ${tab === "student" ? "bg-slate-800 text-saff" : "text-slate-400 hover:text-slate-200"}`}
        >
          دانشجو
        </button>
        <button
          type="button"
          onClick={() => { setTab("staff"); setErr(""); }}
          className={`cursor-pointer rounded-lg px-3 py-2 text-sm font-bold transition ${tab === "staff" ? "bg-slate-800 text-turq" : "text-slate-400 hover:text-slate-200"}`}
        >
          کارکنان
        </button>
      </div>

      {tab === "student" ? (
        step === "phone" ? (
          <form onSubmit={sendCode} className="mt-6 space-y-4">
            <ErrBanner err={err} />
            <label className="block">
              <span className="mb-1.5 block text-xs font-bold text-slate-400">شمارهٔ موبایل</span>
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="inp"
                dir="ltr"
                inputMode="tel"
                placeholder="09123456789"
                autoFocus
                required
              />
            </label>
            <SubmitBtn busy={busy}>
              دریافت کد تأیید
              <IcArrow className="h-5 w-5" />
            </SubmitBtn>
            <p className="text-center text-xs leading-6 text-slate-500">
              <IcShield className="ml-1 inline h-3.5 w-3.5 text-turq" />
              ورود دانشجو با پیامک کد یک‌بارمصرف انجام می‌شود؛ رمز عبوری وجود ندارد.
            </p>
          </form>
        ) : (
          <form onSubmit={checkCode} className="mt-6 space-y-4">
            <ErrBanner err={err} />
            <p className="rounded-lg border border-turq/30 bg-turq/10 p-3 text-sm font-bold text-turq">
              کد ۶ رقمی ارسال‌شده به {phone} را وارد کن.
            </p>
            <label className="block">
              <span className="mb-1.5 block text-xs font-bold text-slate-400">کد تأیید</span>
              <input
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="inp text-center text-2xl font-bold tracking-[0.4em]"
                dir="ltr"
                inputMode="numeric"
                maxLength={6}
                placeholder="—— —"
                autoFocus
                required
              />
            </label>
            <SubmitBtn busy={busy}>
              تأیید و ورود
              <IcArrow className="h-5 w-5" />
            </SubmitBtn>
            <div className="flex items-center justify-between text-xs text-slate-500">
              <button type="button" onClick={() => { setStep("phone"); setCode(""); setErr(""); }} className="cursor-pointer font-bold text-slate-400 transition hover:text-turq">
                تغییر شماره
              </button>
              {cd.left > 0 ? (
                <span>ارسال مجدد کد تا {fa(String(cd.left))} ثانیه</span>
              ) : (
                <button type="button" onClick={() => void sendCode()} disabled={busy} className="cursor-pointer font-bold text-turq transition hover:text-teal-300 disabled:opacity-50">
                  ارسال مجدد کد
                </button>
              )}
            </div>
          </form>
        )
      ) : (
        <form onSubmit={staffLogin} className="mt-6 space-y-4">
          <ErrBanner err={err} />
          {newRecoveryCodes.length > 0 ? (
            <div className="space-y-3 text-sm text-slate-200">
              <p>کدهای بازیابی جدید را اکنون در مکانی امن ذخیره کن؛ دوباره نمایش داده نمی‌شوند.</p>
              <p dir="ltr">{newRecoveryCodes.join(" · ")}</p>
              <button type="button" className="btn-saff w-full" onClick={() => nav("/admin")}>ادامه</button>
            </div>
          ) : enrollmentSecret ? (
            <>
              <p className="text-sm text-slate-200">این کلید را در برنامه احراز هویت وارد کن:</p>
              <p dir="ltr" className="break-all text-turq">{enrollmentSecret}</p>
              <input value={totp} onChange={(e) => setTotp(e.target.value)} className="inp" dir="ltr" inputMode="numeric" maxLength={6} placeholder="کد شش رقمی" required />
              <SubmitBtn busy={busy}>تأیید و فعال‌سازی</SubmitBtn>
            </>
          ) : (<>
          <label className="block">
            <span className="mb-1.5 block text-xs font-bold text-slate-400">ایمیل سازمانی</span>
            <input value={email} onChange={(e) => setEmail(e.target.value)} className="inp" dir="ltr" placeholder="you@raderah.ir" required />
          </label>
          {recoveryMode ? (
            <><label className="block"><span className="mb-1.5 block text-xs font-bold text-slate-400">رمز عبور</span><input type="password" value={pass} onChange={(e) => setPass(e.target.value)} className="inp" required /></label><label className="block">
              <span className="mb-1.5 block text-xs font-bold text-slate-400">کد بازیابی</span>
              <input value={recoveryCode} onChange={(e) => setRecoveryCode(e.target.value)} className="inp" dir="ltr" placeholder="XXXX-XXXX" required />
            </label></>
          ) : (
            <>
              <label className="block">
                <span className="mb-1.5 block text-xs font-bold text-slate-400">رمز عبور</span>
                <input type="password" value={pass} onChange={(e) => setPass(e.target.value)} className="inp" dir="ltr" placeholder="••••••••" required />
              </label>
              {(mfaStep || totp) && (
                <label className="block">
                  <span className="mb-1.5 block text-xs font-bold text-slate-400">کد دومرحله‌ای (TOTP)</span>
                  <input value={totp} onChange={(e) => setTotp(e.target.value)} className="inp text-center text-xl font-bold tracking-[0.3em]" dir="ltr" inputMode="numeric" maxLength={6} placeholder="——————" autoFocus />
                </label>
              )}
            </>
          )}
          <SubmitBtn busy={busy}>
            ورود کارکنان
            <IcArrow className="h-5 w-5" />
          </SubmitBtn>
          <div className="text-center">
            <button
              type="button"
              onClick={() => { setRecoveryMode((r) => !r); setErr(""); setMfaStep(false); }}
              className="cursor-pointer text-xs font-bold text-slate-500 transition hover:text-turq"
            >
              {recoveryMode ? "بازگشت به ورود با رمز" : "دسترسی به اپلیکیشن دومرحله‌ای نداری؟ با کد بازیابی وارد شو"}
            </button>
          </div>
          </>)}
        </form>
      )}

      <p className="mt-5 text-center text-sm text-slate-500">
        حساب نداری؟ <Link to="/signup" className="font-black text-turq transition hover:text-teal-300">رایگان بساز</Link>
      </p>
    </AuthShell>
  );
}

/* ================= ثبت‌نام ================= */

export function Signup() {
  const nav = useNavigate();
  const { requestOtp, verifyOtp, toast } = useStore();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"form" | "code">("form");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const cd = useCountdown(120);

  const sendCode = async (e?: FormEvent) => {
    e?.preventDefault();
    setErr("");
    if (name.trim().length < 3) return setErr("اسمت را کامل بنویس (حداقل ۳ حرف).");
    if (phone.replace(/\D/g, "").length < 10) return setErr("شمارهٔ موبایل را کامل وارد کن.");
    setBusy(true);
    try {
      await requestOtp(phone);
      setStep("code");
      cd.restart();
      toast("کد تأیید برایت پیامک شد.", "info");
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : "ارسال کد ناموفق بود.");
    } finally {
      setBusy(false);
    }
  };

  const checkCode = async (e: FormEvent) => {
    e.preventDefault();
    setErr("");
    if (code.replace(/\D/g, "").length !== 6) return setErr("کد ۶ رقمی پیامک‌شده را وارد کن.");
    setBusy(true);
    try {
      const au = await verifyOtp(phone, code, name.trim());
      nav("/dashboard");
      void au;
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : "تأیید کد ناموفق بود.");
    } finally {
      setBusy(false);
    }
  };

  if (step === "code") {
    return (
      <AuthShell
        title="تأیید شمارهٔ موبایل"
        sub={<>کد ۶ رقمی ارسال‌شده به <span className="font-bold text-turq" dir="ltr">{phone}</span> را وارد کن تا حسابت فعال شود.</>}
      >
        <form onSubmit={checkCode} className="mt-6 space-y-4">
          <ErrBanner err={err} />
          <label className="block">
            <span className="mb-1.5 block text-xs font-bold text-slate-400">کد تأیید</span>
            <input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="inp text-center text-2xl font-bold tracking-[0.4em]"
              dir="ltr"
              inputMode="numeric"
              maxLength={6}
              placeholder="—— —"
              autoFocus
              required
            />
          </label>
          <SubmitBtn busy={busy}>
            تأیید و ساخت حساب
            <IcSpark className="h-5 w-5" />
          </SubmitBtn>
          <div className="flex items-center justify-between text-xs text-slate-500">
            <button type="button" onClick={() => { setStep("form"); setCode(""); setErr(""); }} className="cursor-pointer font-bold text-slate-400 transition hover:text-turq">
              اصلاح اطلاعات
            </button>
            {cd.left > 0 ? (
              <span>ارسال مجدد کد تا {fa(String(cd.left))} ثانیه</span>
            ) : (
              <button type="button" onClick={() => void sendCode()} disabled={busy} className="cursor-pointer font-bold text-turq transition hover:text-teal-300 disabled:opacity-50">
                ارسال مجدد کد
              </button>
            )}
          </div>
        </form>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="ساخت حساب رایگان"
      sub={
        <>همین حالا شروع کن و <span className="font-bold text-saff">۵۰ هزار تومان هدیهٔ خوش‌آمدگویی</span> بگیر.</>
      }
    >
      <form onSubmit={sendCode} className="mt-6 space-y-4">
        <ErrBanner err={err} />
        <label className="block">
          <span className="mb-1.5 block text-xs font-bold text-slate-400">نام و نام خانوادگی</span>
          <input value={name} onChange={(e) => setName(e.target.value)} className="inp" placeholder="مثلاً نگار موسوی" required />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-bold text-slate-400">شمارهٔ موبایل</span>
          <input value={phone} onChange={(e) => setPhone(e.target.value)} className="inp" dir="ltr" inputMode="tel" placeholder="09123456789" required />
        </label>
        <SubmitBtn busy={busy}>
          دریافت کد و ساخت حساب
          <IcSpark className="h-5 w-5" />
        </SubmitBtn>
      </form>
      <ul className="mt-5 space-y-1.5 border-t border-slate-800 pt-4 text-xs text-slate-400">
        <li className="flex items-center gap-2"><IcCheck className="h-3.5 w-3.5 text-turq" /> دسترسی به سمینارهای رایگان</li>
        <li className="flex items-center gap-2"><IcCheck className="h-3.5 w-3.5 text-turq" /> ۵۰ هزار تومان اعتبار هدیه در کیف پول</li>
        <li className="flex items-center gap-2"><IcShield className="h-3.5 w-3.5 text-turq" /> ورود امن با پیامک کد یک‌بارمصرف</li>
      </ul>
      <p className="mt-5 text-center text-sm text-slate-500">
        قبلاً ثبت‌نام کردی؟ <Link to="/login" className="font-black text-turq transition hover:text-teal-300">وارد شو</Link>
      </p>
    </AuthShell>
  );
}
