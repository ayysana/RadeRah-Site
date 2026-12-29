import { useState, type ReactNode } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { ROLE_LABELS, roleAtLeast, type AdminRole } from "../lib/admin";
import { fa } from "../lib/data";
import { useStore } from "../lib/store";
import {
  IcBook, IcCard, IcChart, IcFilm, IcHeadset, IcMail, IcMsg, IcOut, IcShield,
  IcSend, IcTarget, IcUsers, IcWallet,
} from "../lib/ui";
import OverviewTab from "./admin/OverviewTab";
import UsersTab from "./admin/UsersTab";
import StaffTab from "./admin/StaffTab";
import CoursesTab from "./admin/CoursesTab";
import { CategoriesTab, InstructorsTab } from "./admin/CatalogTabs";
import EnrollmentsTab from "./admin/EnrollmentsTab";
import ArticlesTab from "./admin/ArticlesTab";
import FilesTab from "./admin/FilesTab";
import ContentCategoriesTab from "./admin/ContentCategoriesTab";
import PaymentsTab from "./admin/PaymentsTab";
import LicensesTab from "./admin/LicensesTab";
import ReviewsTab from "./admin/ReviewsTab";
import AuditTab from "./admin/AuditTab";
import SettingsTab from "./admin/SettingsTab";
import NotificationsTab from "./admin/NotificationsTab";

type TabId =
  | "overview" | "users" | "staff" | "courses" | "categories" | "instructors"
  | "enrollments" | "articles" | "files" | "content-categories"
  | "payments" | "licenses" | "reviews" | "notifications" | "audit" | "settings";

interface TabDef {
  id: TabId;
  label: string;
  ic: ReactNode;
  min: AdminRole;
}

const TABS: TabDef[] = [
  { id: "overview", label: "آمار کلی", ic: <IcChart className="h-5 w-5" />, min: "ADMIN" },
  { id: "users", label: "دانش‌آموزان", ic: <IcUsers className="h-5 w-5" />, min: "ADMIN" },
  { id: "staff", label: "کارکنان و نقش‌ها", ic: <IcShield className="h-5 w-5" />, min: "ADMIN" },
  { id: "courses", label: "دوره‌ها", ic: <IcBook className="h-5 w-5" />, min: "EDITOR" },
  { id: "categories", label: "دسته‌بندی دوره‌ها", ic: <IcTarget className="h-5 w-5" />, min: "ADMIN" },
  { id: "instructors", label: "مدرسان", ic: <IcHeadset className="h-5 w-5" />, min: "EDITOR" },
  { id: "enrollments", label: "ثبت‌نام‌ها", ic: <IcBook className="h-5 w-5" />, min: "ADMIN" },
  { id: "articles", label: "مقالات", ic: <IcMail className="h-5 w-5" />, min: "EDITOR" },
  { id: "files", label: "فایل‌های آموزشی", ic: <IcWallet className="h-5 w-5" />, min: "EDITOR" },
  { id: "content-categories", label: "دسته‌بندی محتوا", ic: <IcTarget className="h-5 w-5" />, min: "EDITOR" },
  { id: "payments", label: "سفارش‌ها و پرداخت‌ها", ic: <IcCard className="h-5 w-5" />, min: "ADMIN" },
  { id: "licenses", label: "لایسنس‌های ویدیو", ic: <IcFilm className="h-5 w-5" />, min: "ADMIN" },
  { id: "reviews", label: "نظرات", ic: <IcMsg className="h-5 w-5" />, min: "EDITOR" },
  { id: "notifications", label: "اعلان‌ها و پیام‌ها", ic: <IcSend className="h-5 w-5" />, min: "ADMIN" },
  { id: "audit", label: "رویدادها", ic: <IcShield className="h-5 w-5" />, min: "ADMIN" },
  { id: "settings", label: "تنظیمات سیستم", ic: <IcTarget className="h-5 w-5" />, min: "ADMIN" },
];

export default function Admin() {
  const { user, apiRole, logout } = useStore();
  const nav = useNavigate();
  const [tab, setTab] = useState<TabId>("overview");

  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== "admin") return <Navigate to="/dashboard" replace />;

  const actorRole: AdminRole = apiRole ?? "EDITOR";
  const visibleTabs = TABS.filter((t) => roleAtLeast(actorRole, t.min));
  const activeTab = visibleTabs.some((t) => t.id === tab) ? tab : visibleTabs[0]?.id ?? "overview";

  return (
    <section className="mx-auto min-h-screen max-w-7xl px-4 pb-24 pt-24 sm:px-6">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-3 font-display text-3xl text-slate-50 sm:text-4xl">
            پنل مدیریت
            <span className="rounded-full bg-coral/12 px-3 py-1 text-xs font-black text-coral">
              {ROLE_LABELS[actorRole]}
            </span>
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            مدیریت دوره‌ها، دانش‌آموزان، محتوا، سفارش‌ها و تنظیمات رَدِ راه
          </p>
        </div>
        <button onClick={() => { void logout(); nav("/"); }} className="btn-ghost">
          <IcOut className="h-4 w-4" /> خروج
        </button>
      </div>

      <div className="grid gap-8 lg:grid-cols-[240px_1fr]">
        <aside className="flex gap-2 overflow-x-auto pb-2 lg:flex-col lg:overflow-visible lg:pb-0">
          {visibleTabs.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex shrink-0 cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-sm font-bold transition ${
                activeTab === t.id
                  ? "border-coral/50 bg-coral/10 text-coral"
                  : "border-slate-800 bg-ink2/60 text-slate-400 hover:border-slate-600 hover:text-slate-200"
              }`}
            >
              {t.ic}
              {t.label}
            </button>
          ))}
        </aside>

        <div className="min-w-0">
          {activeTab === "overview" && <OverviewTab />}
          {activeTab === "users" && <UsersTab actorRole={actorRole} />}
          {activeTab === "staff" && <StaffTab actorRole={actorRole} />}
          {activeTab === "courses" && <CoursesTab actorRole={actorRole} />}
          {activeTab === "categories" && <CategoriesTab />}
          {activeTab === "instructors" && <InstructorsTab />}
          {activeTab === "enrollments" && <EnrollmentsTab />}
          {activeTab === "articles" && <ArticlesTab />}
          {activeTab === "files" && <FilesTab />}
          {activeTab === "content-categories" && <ContentCategoriesTab />}
          {activeTab === "payments" && <PaymentsTab />}
          {activeTab === "licenses" && <LicensesTab />}
          {activeTab === "reviews" && <ReviewsTab />}
          {activeTab === "notifications" && <NotificationsTab />}
          {activeTab === "audit" && <AuditTab />}
          {activeTab === "settings" && <SettingsTab />}
        </div>
      </div>

      <div className="mt-10 text-center text-xs text-slate-600">
        <Link to="/" className="transition hover:text-turq">بازگشت به سایت ←</Link>
      </div>
    </section>
  );
}
