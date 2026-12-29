import { Link, useLocation } from "react-router-dom";
import { useMeta } from "../lib/seo";
import { IcArrow, IcX } from "../lib/ui";

/** صفحهٔ ۴۰۴ واقعی (فاز ۱۵) — به‌جای ریدایرکت بی‌صدا به خانه. */
export default function NotFound() {
  const { pathname } = useLocation();
  useMeta({
    title: "صفحه پیدا نشد | رَدِ راه",
    description: "صفحه‌ای که دنبالش بودی در رَدِ راه پیدا نشد؛ از مسیرهای اصلی ادامه بده.",
    path: pathname,
    noIndex: true,
  });
  return (
    <section className="dotgrid flex min-h-[70vh] items-center justify-center px-4 pb-24 pt-28">
      <div className="max-w-lg text-center">
        <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-coral/40 bg-coral/10 text-coral">
          <IcX className="h-8 w-8" />
        </span>
        <h1 className="mt-6 font-display text-5xl text-slate-50">۴۰۴</h1>
        <p className="mt-3 text-lg font-bold text-slate-200">این مسیر به جایی نمی‌رسد!</p>
        <p className="mt-2 text-sm leading-7 text-slate-500">
          صفحه‌ای که دنبالش بودی حذف شده یا نشانی‌اش عوض شده است. از یکی از مسیرهای زیر ادامه بده.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link to="/" className="btn-turq">صفحهٔ اصلی <IcArrow className="h-5 w-5" /></Link>
          <Link to="/courses" className="btn-ghost">دوره‌ها</Link>
          <Link to="/seminars" className="btn-ghost">سمینارها</Link>
          <Link to="/konkur" className="btn-ghost">مشاوره</Link>
        </div>
      </div>
    </section>
  );
}
