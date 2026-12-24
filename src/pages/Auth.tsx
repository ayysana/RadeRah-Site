import { useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useStore } from "../lib/store";
import { IcArrow, IcCheck, IcLogo, IcShield, IcSpark } from "../lib/ui";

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

function DemoBtn({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="cursor-pointer rounded-lg border border-dashed border-slate-600 px-3 py-1.5 text-[11px] font-bold text-slate-400 transition hover:border-saff hover:text-saff">
      {label}
    </button>
  );
}

export function Login() {
  const { login } = useStore();
  const nav = useNavigate();
  const [email, setEmail] = useState("");
  const [pass, setPass] = useState("");
  const [err, setErr] = useState("");

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const r = login(email, pass);
    if (r) return setErr(r);
    nav(email.trim().toLowerCase() === "admin@raderah.ir" ? "/admin" : "/dashboard");
  };

  return (
    <AuthShell
      title="ورود به حساب"
      sub={
        <>خوش برگشتی! ادامهٔ مسیر منتظرته. <span className="font-bold text-turq">داشبورد، دوره‌ها و کیف پولت</span> همین‌جاست.</>
      }
    >
      <form onSubmit={submit} className="mt-6 space-y-4">
        {err && <p className="rounded-lg border border-coral/40 bg-coral/10 p-3 text-sm font-bold text-coral">{err}</p>}
        <label className="block">
          <span className="mb-1.5 block text-xs font-bold text-slate-400">ایمیل</span>
          <input value={email} onChange={(e) => setEmail(e.target.value)} className="inp" dir="ltr" placeholder="you@email.com" required />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-bold text-slate-400">رمز عبور</span>
          <input type="password" value={pass} onChange={(e) => setPass(e.target.value)} className="inp" dir="ltr" placeholder="••••••••" required />
        </label>
        <button type="submit" className="btn-saff w-full justify-center py-3 text-base">
          ورود
          <IcArrow className="h-5 w-5" />
        </button>
      </form>
      <div className="mt-5 border-t border-slate-800 pt-4">
        <p className="mb-2 text-[11px] font-bold text-slate-500">برای تست سریع، با حساب‌های دمو وارد شو:</p>
        <div className="flex flex-wrap gap-2">
          <DemoBtn label="👤 کاربر دمو (demo@raderah.ir / demo1234)" onClick={() => { setEmail("demo@raderah.ir"); setPass("demo1234"); setErr(""); }} />
          <DemoBtn label="🛡️ مدیر دمو (admin@raderah.ir / admin123)" onClick={() => { setEmail("admin@raderah.ir"); setPass("admin123"); setErr(""); }} />
        </div>
      </div>
      <p className="mt-5 text-center text-sm text-slate-500">
        حساب نداری؟ <Link to="/signup" className="font-black text-turq transition hover:text-teal-300">رایگان بساز</Link>
      </p>
    </AuthShell>
  );
}

export function Signup() {
  const { signup } = useStore();
  const nav = useNavigate();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [pass, setPass] = useState("");
  const [pass2, setPass2] = useState("");
  const [err, setErr] = useState("");

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 3) return setErr("اسمت را کامل بنویس (حداقل ۳ حرف).");
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setErr("ایمیل معتبر نیست.");
    if (pass.length < 6) return setErr("رمز عبور باید حداقل ۶ حرف باشد.");
    if (pass !== pass2) return setErr("تکرار رمز عبور یکسان نیست.");
    const r = signup(name, email, pass);
    if (r) return setErr(r);
    nav("/dashboard");
  };

  return (
    <AuthShell
      title="ساخت حساب رایگان"
      sub={
        <>همین حالا شروع کن و <span className="font-bold text-saff">۵۰ هزار تومان هدیهٔ خوش‌آمدگویی</span> بگیر.</>
      }
    >
      <form onSubmit={submit} className="mt-6 space-y-4">
        {err && <p className="rounded-lg border border-coral/40 bg-coral/10 p-3 text-sm font-bold text-coral">{err}</p>}
        <label className="block">
          <span className="mb-1.5 block text-xs font-bold text-slate-400">نام و نام خانوادگی</span>
          <input value={name} onChange={(e) => setName(e.target.value)} className="inp" placeholder="مثلاً نگار موسوی" required />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-bold text-slate-400">ایمیل</span>
          <input value={email} onChange={(e) => setEmail(e.target.value)} className="inp" dir="ltr" placeholder="you@email.com" required />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="mb-1.5 block text-xs font-bold text-slate-400">رمز عبور</span>
            <input type="password" value={pass} onChange={(e) => setPass(e.target.value)} className="inp" dir="ltr" required />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-bold text-slate-400">تکرار رمز</span>
            <input type="password" value={pass2} onChange={(e) => setPass2(e.target.value)} className="inp" dir="ltr" required />
          </label>
        </div>
        <button type="submit" className="btn-saff w-full justify-center py-3 text-base">
          ساخت حساب و دریافت هدیه
          <IcSpark className="h-5 w-5" />
        </button>
      </form>
      <ul className="mt-5 space-y-1.5 border-t border-slate-800 pt-4 text-xs text-slate-400">
        <li className="flex items-center gap-2"><IcCheck className="h-3.5 w-3.5 text-turq" /> دسترسی به سمینارهای رایگان</li>
        <li className="flex items-center gap-2"><IcCheck className="h-3.5 w-3.5 text-turq" /> ۵۰ هزار تومان اعتبار هدیه در کیف پول</li>
        <li className="flex items-center gap-2"><IcShield className="h-3.5 w-3.5 text-turq" /> اطلاعاتت نزد ما امن می‌ماند</li>
      </ul>
      <p className="mt-5 text-center text-sm text-slate-500">
        قبلاً ثبت‌نام کردی؟ <Link to="/login" className="font-black text-turq transition hover:text-teal-300">وارد شو</Link>
      </p>
    </AuthShell>
  );
}
