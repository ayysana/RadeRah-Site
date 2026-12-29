import { Navigate, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useStore, type User } from "../../lib/store";
import { IcBook, IcCard, IcChart, IcEdit, IcFilm, IcHeadset, IcLock, IcMail, IcMic, IcOut, IcSend, IcShield, IcUsers, IcWallet } from "../../lib/ui";
import { ROLE_FA } from "./shared";

type Tab = {
  to: string;
  label: string;
  icon: React.ReactNode;
  min: User["apiRole"];
  match: string;
};

const ORDER: Record<User["apiRole"], number> = { STUDENT: 0, EDITOR: 1, ADMIN: 2, SUPERADMIN: 3 };

/** تب‌های پنل؛ حداقل نقش هر تب با همان قاعدهٔ سمت سرور (RolesGuard) هم‌راستاست. */
const TABS: Tab[] = [
  { to: "/admin/overview", label: "نمای کلی", icon: <IcChart className="h-4.5 w-4.5" />, min: "ADMIN", match: "overview" },
  { to: "/admin/students", label: "دانشجوها", icon: <IcUsers className="h-4.5 w-4.5" />, min: "ADMIN", match: "students" },
  { to: "/admin/staff", label: "کارکنان و نقش‌ها", icon: <IcShield className="h-4.5 w-4.5" />, min: "SUPERADMIN", match: "staff" },
  { to: "/admin/courses", label: "دوره‌ها و دسته‌ها", icon: <IcBook className="h-4.5 w-4.5" />, min: "EDITOR", match: "courses" },
  { to: "/admin/consultations", label: "مشاوره‌ها", icon: <IcHeadset className="h-4.5 w-4.5" />, min: "ADMIN", match: "consultations" },
  { to: "/admin/seminars", label: "سمینارها", icon: <IcMic className="h-4.5 w-4.5" />, min: "ADMIN", match: "seminars" },
  { to: "/admin/enrollments", label: "ثبت‌نام‌ها", icon: <IcUsers className="h-4.5 w-4.5" />, min: "ADMIN", match: "enrollments" },
  { to: "/admin/content", label: "مقالات و فایل‌ها", icon: <IcMail className="h-4.5 w-4.5" />, min: "EDITOR", match: "content" },
  { to: "/admin/cms", label: "محتوای سایت", icon: <IcEdit className="h-4.5 w-4.5" />, min: "ADMIN", match: "cms" },
  { to: "/admin/discounts", label: "تخفیف‌ها", icon: <IcCard className="h-4.5 w-4.5" />, min: "ADMIN", match: "discounts" },
  { to: "/admin/reports", label: "گزارش‌ها", icon: <IcChart className="h-4.5 w-4.5" />, min: "ADMIN", match: "reports" },
  { to: "/admin/payments", label: "سفارش‌ها و پرداخت‌ها", icon: <IcWallet className="h-4.5 w-4.5" />, min: "ADMIN", match: "payments" },
  { to: "/admin/licenses", label: "لایسنس‌های ویدیو", icon: <IcFilm className="h-4.5 w-4.5" />, min: "ADMIN", match: "licenses" },
  { to: "/admin/requests", label: "پیام‌ها و درخواست‌ها", icon: <IcMail className="h-4.5 w-4.5" />, min: "ADMIN", match: "requests" },
  { to: "/admin/notifications", label: "اعلان‌ها و پیامک", icon: <IcSend className="h-4.5 w-4.5" />, min: "ADMIN", match: "notifications" },
  { to: "/admin/audit", label: "گزارش فعالیت", icon: <IcLock className="h-4.5 w-4.5" />, min: "ADMIN", match: "audit" },
  { to: "/admin/settings", label: "تنظیمات سیستم", icon: <IcChart className="h-4.5 w-4.5" />, min: "ADMIN", match: "settings" },
];

export default function AdminShell() {
  const { user, authStatus, logout, toast } = useStore();
  const nav = useNavigate();
  const { pathname } = useLocation();

  // Wait for the server-side session check before deciding anything —
  // redirecting on the transient "loading" state would bounce a signed-in
  // administrator back to the login page.
  if (authStatus === "loading") {
    return (
      <div className="flex min-h-[70vh] flex-col items-center justify-center gap-4">
        <span className="inline-block h-10 w-10 animate-spin rounded-full border-4 border-slate-700 border-t-turq" />
        <p className="text-sm font-bold text-slate-400">در حال بررسی نشست…</p>
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (user.apiRole === "STUDENT") return <Navigate to="/dashboard" replace />;

  const tabs = TABS.filter((tab) => ORDER[user.apiRole] >= ORDER[tab.min]);
  const current = pathname.split("/")[2] ?? "";
  const allowed = tabs.some((tab) => tab.match === current);

  const doLogout = async () => {
    await logout();
    toast("از حساب خارج شدی.", "ok");
    nav("/");
  };

  return (
    <section className="mx-auto min-h-screen max-w-[1400px] px-4 pb-24 pt-24 sm:px-6">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="flex flex-wrap items-center gap-3 font-display text-3xl text-slate-50 sm:text-4xl">
            پنل مدیریت
            <span className="rounded-full bg-coral/12 px-3 py-1 text-xs font-black text-coral">{ROLE_FA[user.apiRole]}</span>
          </h1>
          <p className="mt-1 text-sm text-slate-500">مدیریت دوره‌ها، دانشجوها، محتوا، پرداخت‌ها و تنظیمات رَدِ راه</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="hidden text-left sm:block">
            <p className="text-sm font-bold text-slate-200">{user.name}</p>
            <p className="text-xs text-slate-500">{user.email || user.phone}</p>
          </div>
          <button onClick={doLogout} className="btn-ghost !py-2 text-sm"><IcOut className="h-4 w-4" /> خروج</button>
        </div>
      </div>

      <div className="grid gap-8 lg:grid-cols-[240px_1fr]">
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <nav className="flex gap-1.5 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible" aria-label="بخش‌های پنل">
            {tabs.map((tab) => (
              <NavLink
                key={tab.to}
                to={tab.to}
                className={({ isActive }) =>
                  `flex shrink-0 items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-bold transition ${isActive || tab.match === current ? "bg-turq/15 text-turq" : "text-slate-400 hover:bg-slate-800/60 hover:text-slate-100"}`
                }
              >
                {tab.icon}
                {tab.label}
              </NavLink>
            ))}
          </nav>
        </aside>
        <main className="min-w-0">
          {!allowed && current !== "" ? (
            <div className="flex flex-col items-center gap-3 rounded-2xl border border-slate-800 bg-ink2/70 py-16 text-center">
              <IcLock className="h-8 w-8 text-coral" />
              <p className="text-sm text-slate-300">به این بخش دسترسی نداری.</p>
            </div>
          ) : (
            <Outlet />
          )}
        </main>
      </div>
    </section>
  );
}

/** /admin → اولین تبِ مجاز برای نقش کاربر */
export function AdminIndex() {
  const { user, authStatus } = useStore();
  if (authStatus === "loading") return null;
  if (!user || user.apiRole === "STUDENT") return <Navigate to="/" replace />;
  const first = TABS.find((tab) => ORDER[user.apiRole] >= ORDER[tab.min]);
  return <Navigate to={first?.to ?? "/"} replace />;
}
