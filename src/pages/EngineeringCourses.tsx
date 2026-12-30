import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMeta } from "../lib/seo";

const courses = [
  { slug: "automotive-electrical-fundamentals", branch: "برق", title: "آشنایی با مبانی سیستم‌های الکتریکی خودرو", instructor: "مهندس رمضانی", role: "کارشناس ارشد طراحی در ایران‌خودرو" },
  { slug: "automotive-propulsion-fundamentals", branch: "مکانیک", title: "آشنایی با مبانی سیستم‌های قوای محرکه خودرو", instructor: "مهندس رشیدپور", role: "کارشناس ارشد موتورهای هیبریدی در ایران‌خودرو" },
];

const branches = ["کامپیوتر", "برق", "مکانیک", "عمران", "معماری", "صنایع", "شیمی", "مواد و متالورژی", "نفت", "هوافضا", "معدن", "نقشه‌برداری", "پزشکی", "نساجی", "کشاورزی", "دریا", "راه‌آهن", "انرژی", "علوم کامپیوتر", "ریاضی", "فیزیک", "سایر رشته‌ها"];
const upcoming: Record<string, string[]> = {
  مکانیک: ["مکانیک خودرو", "کاربردهای مهندسی مکانیک در صنایع نفت و پتروشیمی", "آشنایی با موتورهای هیبریدی"],
  برق: ["الکترونیک خودرو", "آشنایی با خودروهای برقی"],
  کامپیوتر: ["نرم‌افزار و سامانه‌های هوشمند خودرو"],
};

export function EngineeringCourses() {
  const [branch, setBranch] = useState("برق");
  useMeta({ title: "دوره‌های تخصصی مهندسی | رَدِ راه", description: "دوره‌های تخصصی رشته‌های مهندسی و صنعت خودرو.", path: "/courses" });
  const available = courses.filter((course) => course.branch === branch);
  return <main className="mx-auto max-w-7xl px-4 pb-24 pt-28 sm:px-6">
    <p className="text-sm font-bold text-turq">دوره‌های تخصصی · مسیر ریاضی</p>
    <h1 className="mt-3 font-display text-4xl text-slate-50 sm:text-5xl">رشتهٔ مهندسی خود را انتخاب کنید</h1>
    <p className="mt-4 max-w-3xl leading-8 text-slate-400">دوره‌ها را بر اساس رشته و حوزهٔ کاربردی بررسی کنید. دوره‌های سایر مسیرها به‌زودی معرفی می‌شوند.</p>
    <div className="mt-8 grid gap-8 lg:grid-cols-[260px_1fr]">
      <nav aria-label="رشته‌های مهندسی" className="flex flex-wrap content-start gap-2 lg:flex-col">{branches.map((item) => <button key={item} onClick={() => setBranch(item)} aria-pressed={branch === item} className={`rounded-xl border px-4 py-3 text-right text-sm font-bold transition ${branch === item ? "border-turq bg-turq/10 text-turq" : "border-slate-800 bg-ink2/60 text-slate-300 hover:border-slate-600"}`}>{["علوم کامپیوتر", "ریاضی", "فیزیک", "سایر رشته‌ها"].includes(item) ? item : `مهندسی ${item}`}</button>)}</nav>
      <div><h2 className="font-display text-3xl text-slate-100">{branch === "سایر رشته‌ها" ? branch : `رشتهٔ ${branch}`}</h2>
        {available.length > 0 && <div className="mt-5 grid gap-4">{available.map((course) => <Link key={course.slug} to={`/courses/${course.slug}`} className="card-hover rounded-2xl border border-turq/30 bg-ink2/70 p-6"><span className="text-xs font-bold text-turq">آمادهٔ برگزاری · صنعت خودرو</span><h3 className="mt-3 font-display text-2xl leading-9 text-slate-100">{course.title}</h3><p className="mt-3 text-sm leading-7 text-slate-400">۴۰ ساعت · {course.instructor} · گواهی معتبر ایران‌خودرو</p><span className="mt-4 inline-block text-sm font-bold text-saff">جزئیات دوره ←</span></Link>)}</div>}
        <div className="mt-6 rounded-2xl border border-slate-800 bg-ink2/50 p-6"><h3 className="font-display text-xl text-slate-100">دوره‌های آینده</h3>{upcoming[branch] ? <ul className="mt-4 space-y-3">{upcoming[branch].map((title) => <li key={title} className="flex flex-wrap justify-between gap-2 border-b border-slate-800 pb-3 text-sm text-slate-300"><span>{title}</span><span className="font-bold text-saff">به‌زودی</span></li>)}</ul> : <p className="mt-3 text-sm text-slate-400">دوره‌های این رشته به‌زودی معرفی می‌شوند.</p>}</div>
      </div>
    </div>
  </main>;
}

export function EngineeringCourseDetail() {
  const { slug } = useParams();
  const course = courses.find((item) => item.slug === slug);
  useMeta({ title: course ? `${course.title} | رَدِ راه` : "دوره یافت نشد | رَدِ راه", description: course?.title ?? "دوره یافت نشد", path: `/courses/${slug ?? ""}` });
  if (!course) return <main className="mx-auto max-w-4xl px-4 pb-24 pt-32"><h1 className="font-display text-3xl text-slate-100">دوره یافت نشد</h1><Link to="/courses" className="mt-5 inline-block text-turq">بازگشت به دوره‌ها</Link></main>;
  return <main className="mx-auto max-w-4xl px-4 pb-24 pt-32 sm:px-6"><Link to="/courses" className="text-sm font-bold text-turq">← همهٔ دوره‌ها</Link><p className="mt-8 text-sm font-bold text-saff">مهندسی {course.branch} · صنعت خودرو</p><h1 className="mt-3 font-display text-4xl leading-tight text-slate-50">{course.title}</h1><div className="mt-8 rounded-2xl border border-slate-800 bg-ink2/70 p-6"><dl className="space-y-4 text-sm leading-7 text-slate-300"><div><dt className="text-slate-500">مدت دوره</dt><dd>۴۰ ساعت</dd></div><div><dt className="text-slate-500">مدرس</dt><dd>{course.instructor}، {course.role}؛ از متخصصان ایپکو ایران‌خودرو</dd></div><div><dt className="text-slate-500">گواهی</dt><dd>گواهی معتبر از ایران‌خودرو</dd></div><div><dt className="text-slate-500">بستر برگزاری</dt><dd>RooMeet — لینک برگزاری به‌زودی اعلام می‌شود.</dd></div></dl><p className="mt-6 border-t border-slate-800 pt-5 text-sm leading-7 text-slate-400">زمان برگزاری، هزینه و جزئیات ثبت‌نام به‌زودی اعلام می‌شود.</p></div></main>;
}
