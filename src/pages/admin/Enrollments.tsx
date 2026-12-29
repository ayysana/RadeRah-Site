import { useEffect, useState } from "react";
import { admin, type ApiAdminCourseRow, type ApiAdminEnrollment } from "../../lib/admin";
import { IcPlus, Modal } from "../../lib/ui";
import {
  Card, EmptyState, ErrorState, Field, Loading, PageHead, Pagination, Pill, SearchInput, Select, Table, Td,
  fmtDate, fmtMoney, useAdminAction, useAdminQuery,
} from "./shared";

export default function Enrollments() {
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const { busy, run } = useAdminAction();
  const q = useAdminQuery(() => admin.enrollments({ status, page, limit: 20 }), [status, page]);
  const courses = useAdminQuery(() => admin.courses({ limit: 100 }), []);

  const change = async (row: ApiAdminEnrollment, body: { status?: "ACTIVE" | "EXPIRED" | "REVOKED"; expiresAt?: string | null }) => {
    const updated = await run(() => admin.updateEnrollment(row.id, body), "ثبت‌نام به‌روزرسانی شد.");
    if (updated) q.setData((prev) => prev && { ...prev, items: prev.items.map((i) => (i.id === row.id ? { ...i, ...updated } : i)) });
  };
  const remove = async (row: ApiAdminEnrollment) => {
    if (!window.confirm(`ثبت‌نام «${row.user.firstName ?? ""} ${row.user.lastName ?? ""}» در «${row.course.title}» حذف و دسترسی ویدیوی او لغو می‌شود. مطمئنی؟`)) return;
    const result = await run(() => admin.deleteEnrollment(row.id), "ثبت‌نام حذف شد.");
    if (result) q.reload();
  };

  return (
    <div>
      <PageHead
        title="ثبت‌نام‌ها"
        desc="دسترسی دانشجوها به دوره‌ها. لغو یا حذف ثبت‌نام، لایسنس ویدیوی او را هم لغو می‌کند."
        action={<button onClick={() => setCreating(true)} className="btn-turq !py-2 text-sm"><IcPlus className="h-4 w-4" /> ثبت‌نام دستی</button>}
      />
      <Card>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <Select label="وضعیت" value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={[{ value: "", label: "همهٔ وضعیت‌ها" }, { value: "ACTIVE", label: "فعال" }, { value: "EXPIRED", label: "منقضی" }, { value: "REVOKED", label: "لغوشده" }]} />
        </div>
        {q.loading ? <Loading /> : q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : q.data && q.data.items.length === 0 ? (
          <EmptyState title="ثبت‌نامی وجود ندارد" action={<button onClick={() => setCreating(true)} className="btn-turq !py-2 text-sm">ثبت‌نام اولین دانشجو</button>} />
        ) : q.data ? (
          <>
            <Table head={["دانشجو", "دوره", "منبع", "وضعیت", "اعتبار", "تاریخ", "عملیات"]}>
              {q.data.items.map((row) => (
                <tr key={row.id} className="transition hover:bg-slate-800/30">
                  <Td>
                    <span className="font-bold text-slate-100">{[row.user.firstName, row.user.lastName].filter(Boolean).join(" ") || "بدون نام"}</span>
                    <span className="block text-[11px] text-slate-500" dir="ltr">{row.user.phone ?? row.user.email ?? "—"}</span>
                  </Td>
                  <Td className="text-slate-200">{row.course.title}<span className="block text-[11px] text-slate-500">{row.course.price ? fmtMoney(row.course.price) : "رایگان"}</span></Td>
                  <Td className="text-xs text-slate-400">{{ PURCHASE: "خرید", FREE: "رایگان", ADMIN: "مدیر" }[row.source] ?? row.source}</Td>
                  <Td><Pill status={row.status} /></Td>
                  <Td className="text-xs text-slate-400">{row.expiresAt ? fmtDate(row.expiresAt) : "بدون انقضا"}</Td>
                  <Td className="text-xs text-slate-400">{fmtDate(row.createdAt)}</Td>
                  <Td>
                    <div className="flex flex-wrap gap-1.5">
                      {row.status !== "ACTIVE" && <button disabled={busy} onClick={() => change(row, { status: "ACTIVE" })} className="rounded-lg border border-turq/40 px-2.5 py-1 text-xs text-turq hover:bg-turq/10">فعال‌سازی</button>}
                      {row.status === "ACTIVE" && <button disabled={busy} onClick={() => change(row, { status: "REVOKED" })} className="rounded-lg border border-saff/40 px-2.5 py-1 text-xs text-saff hover:bg-saff/10">لغو دسترسی</button>}
                      {!row.expiresAt && <button disabled={busy} onClick={() => { const d = new Date(Date.now() + 90 * 864e5); change(row, { expiresAt: d.toISOString() }); }} className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs hover:border-turq hover:text-turq">اعتبار ۹۰ روزه</button>}
                      {row.expiresAt && <button disabled={busy} onClick={() => change(row, { expiresAt: null })} className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs hover:border-turq hover:text-turq">حذف انقضا</button>}
                      <button disabled={busy} onClick={() => remove(row)} className="rounded-lg border border-coral/40 px-2.5 py-1 text-xs text-coral hover:bg-coral/10">حذف</button>
                    </div>
                  </Td>
                </tr>
              ))}
            </Table>
            <div className="mt-4"><Pagination page={q.data} onChange={setPage} /></div>
          </>
        ) : null}
      </Card>

      <Modal open={creating} onClose={() => setCreating(false)} title="ثبت‌نام دستی دانشجو">
        <CreateEnrollmentForm
          courses={courses.data?.items ?? []}
          busy={busy}
          onClose={() => setCreating(false)}
          onSubmit={async (body) => {
            const result = await run(() => admin.createEnrollment(body), "دانشجو در دوره ثبت‌نام شد.");
            if (result) { setCreating(false); q.reload(); return true; }
            return false;
          }}
        />
      </Modal>
    </div>
  );
}

function CreateEnrollmentForm({ courses, busy, onClose, onSubmit }: { courses: ApiAdminCourseRow[]; busy: boolean; onClose: () => void; onSubmit: (body: { userId: string; courseId: string; source: string; expiresAt?: string }) => Promise<boolean> }) {
  const [userId, setUserId] = useState("");
  const [courseId, setCourseId] = useState("");
  const [days, setDays] = useState("");
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  useEffect(() => { const t = setTimeout(() => setDebounced(search), 350); return () => clearTimeout(t); }, [search]);
  const students = useAdminQuery(() => admin.users({ role: "STUDENT", search: debounced, limit: 10 }), [debounced]);
  return (
    <div className="space-y-4 text-sm">
      <Field label="دانشجو">
        <SearchInput value={search} onChange={setSearch} placeholder="نام، موبایل یا ایمیل…" />
        <div className="mt-2 max-h-48 space-y-1 overflow-y-auto rounded-xl border border-slate-800 p-2">
          {students.data?.items.length === 0 && <p className="p-2 text-xs text-slate-500">دانشجویی پیدا نشد.</p>}
          {students.data?.items.map((u) => (
            <button key={u.id} onClick={() => setUserId(u.id)} className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-right ${userId === u.id ? "bg-turq/15 text-turq" : "hover:bg-slate-800"}`}>
              <span className="font-bold">{u.name ?? "بدون نام"}</span>
              <span className="text-[11px] opacity-70" dir="ltr">{u.phone ?? u.email}</span>
            </button>
          ))}
        </div>
      </Field>
      <Field label="دوره">
        <select className="inp" value={courseId} onChange={(e) => setCourseId(e.target.value)}>
          <option value="">انتخاب کن…</option>
          {courses.map((c) => <option key={c.id} value={c.id}>{c.title} — {c.status === "PUBLISHED" ? "منتشرشده" : c.status === "DRAFT" ? "پیش‌نویس" : "بایگانی"}</option>)}
        </select>
      </Field>
      <Field label="اعتبار (روز)" hint="خالی = اعتبار پیش‌فرض تنظیمات سیستم">
        <input className="inp" value={days} onChange={(e) => setDays(e.target.value)} inputMode="numeric" />
      </Field>
      <div className="flex justify-end gap-2">
        <button onClick={onClose} className="btn-ghost !py-2 text-sm">انصراف</button>
        <button
          disabled={busy || !userId || !courseId}
          onClick={async () => {
            const d = days.replace(/[^\d]/g, "");
            const expiresAt = d ? new Date(Date.now() + Number(d) * 864e5).toISOString() : undefined;
            if (await onSubmit({ userId, courseId, source: "ADMIN", expiresAt })) onClose();
          }}
          className="btn-turq !py-2 text-sm"
        >ثبت‌نام</button>
      </div>
    </div>
  );
}
