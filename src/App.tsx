import { lazy, Suspense, type ReactNode } from "react";
import { HashRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import Layout from "./components/Layout";
import { StoreProvider, useStore } from "./lib/store";

/* صفحات با تقسیم کد (lazy) بارگذاری می‌شوند تا بستهٔ اولیهٔ سایت کوچک بماند */
const Home = lazy(() => import("./pages/Home"));
const Konkur = lazy(() => import("./pages/Konkur"));
const Seminars = lazy(() => import("./pages/Seminars").then((m) => ({ default: m.Seminars })));
const SeminarDetail = lazy(() => import("./pages/Seminars").then((m) => ({ default: m.SeminarDetail })));
const Courses = lazy(() => import("./pages/Courses").then((m) => ({ default: m.Courses })));
const CourseDetail = lazy(() => import("./pages/Courses").then((m) => ({ default: m.CourseDetail })));
const Learn = lazy(() => import("./pages/Learn"));
const Files = lazy(() => import("./pages/Files"));
const Articles = lazy(() => import("./pages/Articles"));
const ArticleDetail = lazy(() => import("./pages/ArticleDetail"));
const Contact = lazy(() => import("./pages/Contact"));
const CmsPageView = lazy(() => import("./pages/CmsPageView"));
const NotFound = lazy(() => import("./pages/NotFound"));
const Login = lazy(() => import("./pages/Auth").then((m) => ({ default: m.Login })));
const Signup = lazy(() => import("./pages/Auth").then((m) => ({ default: m.Signup })));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Checkout = lazy(() => import("./pages/Checkout"));
const PaymentResult = lazy(() => import("./pages/PaymentResult"));
const AdminShell = lazy(() => import("./pages/admin/AdminShell").then((m) => ({ default: m.default })));
const AdminIndex = lazy(() => import("./pages/admin/AdminShell").then((m) => ({ default: m.AdminIndex })));
const AdminOverview = lazy(() => import("./pages/admin/Overview"));
const AdminStudents = lazy(() => import("./pages/admin/Students"));
const AdminStaff = lazy(() => import("./pages/admin/Staff"));
const AdminCourses = lazy(() => import("./pages/admin/Courses"));
const AdminEnrollments = lazy(() => import("./pages/admin/Enrollments"));
const AdminConsultations = lazy(() => import("./pages/admin/Consultations"));
const AdminSeminars = lazy(() => import("./pages/admin/Seminars"));
const AdminContent = lazy(() => import("./pages/admin/Content"));
const AdminCms = lazy(() => import("./pages/admin/Cms"));
const AdminDiscounts = lazy(() => import("./pages/admin/Discounts"));
const AdminReports = lazy(() => import("./pages/admin/Reports"));
const AdminPayments = lazy(() => import("./pages/admin/Payments"));
const AdminLicenses = lazy(() => import("./pages/admin/Licenses"));
const AdminAuditLogs = lazy(() => import("./pages/admin/AuditLogs"));
const AdminSettings = lazy(() => import("./pages/admin/Settings"));
const AdminNotifications = lazy(() => import("./pages/admin/Notifications"));
const AdminRequests = lazy(() => import("./pages/admin/Requests"));

/** حالت بارگذاری مسیرها */
function RouteFallback() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4">
      <span className="inline-block h-10 w-10 animate-spin rounded-full border-4 border-slate-700 border-t-turq" />
      <p className="text-sm font-bold text-slate-400">در حال بارگذاری…</p>
    </div>
  );
}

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
          <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/konkur" element={<Konkur />} />
            <Route path="/seminars" element={<Seminars />} />
            <Route path="/seminars/:id" element={<SeminarDetail />} />
            <Route path="/courses" element={<Courses />} />
            <Route path="/courses/:slug" element={<CourseDetail />} />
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
            <Route path="/p/:slug" element={<CmsPageView />} />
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
              <Route path="consultations" element={<AdminConsultations />} />
              <Route path="seminars" element={<AdminSeminars />} />
              <Route path="enrollments" element={<AdminEnrollments />} />
              <Route path="content" element={<AdminContent />} />
              <Route path="cms" element={<AdminCms />} />
              <Route path="discounts" element={<AdminDiscounts />} />
              <Route path="reports" element={<AdminReports />} />
              <Route path="payments" element={<AdminPayments />} />
              <Route path="licenses" element={<AdminLicenses />} />
              <Route path="audit" element={<AdminAuditLogs />} />
              <Route path="notifications" element={<AdminNotifications />} />
              <Route path="requests" element={<AdminRequests />} />
              <Route path="settings" element={<AdminSettings />} />
            </Route>
            <Route path="*" element={<NotFound />} />
          </Routes>
          </Suspense>
        </Layout>
      </HashRouter>
    </StoreProvider>
  );
}
