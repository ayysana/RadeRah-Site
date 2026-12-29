import type { ReactNode } from "react";
import { HashRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import Layout from "./components/Layout";
import { StoreProvider, useStore } from "./lib/store";
import Home from "./pages/Home";
import Konkur from "./pages/Konkur";
import { SeminarDetail, Seminars } from "./pages/Seminars";
import { CourseDetail, Courses } from "./pages/Courses";
import Learn from "./pages/Learn";
import Files from "./pages/Files";
import Articles from "./pages/Articles";
import ArticleDetail from "./pages/ArticleDetail";
import Contact from "./pages/Contact";
import { Login, Signup } from "./pages/Auth";
import Dashboard from "./pages/Dashboard";
import AdminShell, { AdminIndex } from "./pages/admin/AdminShell";
import AdminOverview from "./pages/admin/Overview";
import AdminStudents from "./pages/admin/Students";
import AdminStaff from "./pages/admin/Staff";
import AdminCourses from "./pages/admin/Courses";
import AdminEnrollments from "./pages/admin/Enrollments";
import AdminContent from "./pages/admin/Content";
import AdminPayments from "./pages/admin/Payments";
import AdminLicenses from "./pages/admin/Licenses";
import AdminAuditLogs from "./pages/admin/AuditLogs";
import AdminSettings from "./pages/admin/Settings";
import AdminNotifications from "./pages/admin/Notifications";
import Checkout from "./pages/Checkout";
import PaymentResult from "./pages/PaymentResult";

/** صفحهٔ محافظت‌شده: تا روشن‌شدن نشست صبر کن، مهمان را به ورود بفرست. */
function RequireAuth({ children, adminOnly = false }: { children: ReactNode; adminOnly?: boolean }) {
  const { authStatus, user } = useStore();
  const { pathname } = useLocation();

  if (authStatus === "loading") {
    return (
      <div className="flex min-h-[70vh] flex-col items-center justify-center gap-4">
        <span className="inline-block h-10 w-10 animate-spin rounded-full border-4 border-slate-700 border-t-turq" />
        <p className="text-sm font-bold text-slate-400">در حال بررسی نشست…</p>
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace state={{ from: pathname }} />;
  if (adminOnly && user.role !== "admin") return <Navigate to="/dashboard" replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <StoreProvider>
      <HashRouter>
        <Layout>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/konkur" element={<Konkur />} />
            <Route path="/seminars" element={<Seminars />} />
            <Route path="/seminars/:id" element={<SeminarDetail />} />
            <Route path="/courses" element={<Courses />} />
            <Route path="/courses/:id" element={<CourseDetail />} />
            <Route
              path="/checkout/:slug"
              element={
                <RequireAuth>
                  <Checkout />
                </RequireAuth>
              }
            />
            <Route path="/payment/result" element={<PaymentResult />} />
            <Route path="/files" element={<Files />} />
            <Route path="/articles" element={<Articles />} />
            <Route path="/articles/:slug" element={<ArticleDetail />} />
            <Route
              path="/learn/:slug"
              element={
                <RequireAuth>
                  <Learn />
                </RequireAuth>
              }
            />
            <Route
              path="/learn/:slug/:lessonId"
              element={
                <RequireAuth>
                  <Learn />
                </RequireAuth>
              }
            />
            <Route path="/contact" element={<Contact />} />
            <Route path="/login" element={<Login />} />
            <Route path="/signup" element={<Signup />} />
            <Route
              path="/dashboard"
              element={
                <RequireAuth>
                  <Dashboard />
                </RequireAuth>
              }
            />
            <Route
              path="/admin"
              element={
                <RequireAuth adminOnly>
                  <AdminShell />
                </RequireAuth>
              }
            >
              <Route index element={<AdminIndex />} />
              <Route path="overview" element={<AdminOverview />} />
              <Route path="students" element={<AdminStudents />} />
              <Route path="staff" element={<AdminStaff />} />
              <Route path="courses" element={<AdminCourses />} />
              <Route path="enrollments" element={<AdminEnrollments />} />
              <Route path="content" element={<AdminContent />} />
              <Route path="payments" element={<AdminPayments />} />
              <Route path="licenses" element={<AdminLicenses />} />
              <Route path="audit" element={<AdminAuditLogs />} />
              <Route path="notifications" element={<AdminNotifications />} />
              <Route path="settings" element={<AdminSettings />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Layout>
      </HashRouter>
    </StoreProvider>
  );
}
