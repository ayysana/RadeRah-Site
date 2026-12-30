import { Link } from "react-router-dom";
import { useMeta } from "../lib/seo";

export default function Home() {
  useMeta({ title: "رَدِ راه | آموزش تخصصی مهندسی", description: "دوره‌های تخصصی مهندسی، فایل‌ها و محتوای آموزشی رَدِ راه.", path: "/" });
  return (
    <>
      <section className="dotgrid relative overflow-hidden pb-20 pt-32">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <p className="mb-4 text-sm font-bold text-turq">آموزش تخصصی · مهندسی · صنعت خودرو</p>
          <h1 className="max-w-3xl font-display text-5xl leading-tight text-slate-50 sm:text-7xl">مسیر یادگیری تا <span className="text-turq">دنیای صنعت</span></h1>
          <p className="mt-6 max-w-2xl text-lg leading-9 text-slate-300">دوره‌های تخصصی رشته‌های مهندسی، با تمرکز بر کاربردهای صنعتی و آموزش در کنار متخصصان صنعت خودرو.</p>
          <div className="mt-8 flex flex-wrap gap-3"><Link to="/courses" className="btn-saff">مشاهدهٔ دوره‌های تخصصی</Link><Link to="/seminars" className="btn-ghost">معرفی رشته‌ها · به‌زودی</Link></div>
        </div>
      </section>
      <section className="mx-auto grid max-w-7xl gap-5 px-4 pb-24 sm:px-6 md:grid-cols-3">
        {[
          { to: "/courses", title: "دوره‌های تخصصی", text: "رشته‌های مهندسی را بررسی کنید و با دوره‌های آمادهٔ برگزاری آشنا شوید." },
          { to: "/files", title: "فایل‌های آموزشی", text: "جزوه‌ها و منابع آموزشی منتشرشده را در یک جا ببینید." },
          { to: "/articles", title: "مجلهٔ آموزشی", text: "مقاله‌ها، راهنماها و محتوای آموزشی دربارهٔ مهندسی و فناوری." },
        ].map((item) => <Link key={item.to} to={item.to} className="card-hover rounded-2xl border border-slate-800 bg-ink2/70 p-6"><h2 className="font-display text-2xl text-slate-100">{item.title}</h2><p className="mt-3 text-sm leading-7 text-slate-400">{item.text}</p><span className="mt-5 inline-block text-sm font-bold text-turq">مشاهده ←</span></Link>)}
      </section>
    </>
  );
}
