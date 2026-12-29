import { useEffect, useState } from "react";
import { admin, type ApiUserDetail, type ApiUserRow } from "../../lib/admin";
import { useStore } from "../../lib/store";
import { Avatar, IcLock, Modal } from "../../lib/ui";
import {
  Card, EmptyState, ErrorState, Loading, PageHead, Pagination, Pill, ROLE_FA, SearchInput, Select, Table, Td,
  fmtDate, fmtMoney, useAdminAction, useAdminQuery,
} from "./shared";

export default function Students() {
  const { user: me } = useStore();
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState<ApiUserDetail | null>(null);
  const [edit, setEdit] = useState<ApiUserRow | null>(null);
  const { busy, run } = useAdminAction();

  useEffect(() => {
    const t = setTimeout(() => { setDebounced(search); setPage(1); }, 350);
    return () => clearTimeout(t);
  }, [search]);

  const q = useAdminQuery(() => admin.users({ role: "STUDENT", search: debounced, status, page, limit: 20 }), [debounced, status, page]);

  const openDetail = async (id: string) => {
    const result = await run(() => admin.user(id));
    if (result) setDetail(result);
  };
  const toggleStatus = async (row: ApiUserRow) => {
    const next = row.status === "ACTIVE" ? "DISABLED" : "ACTIVE";
    const updated = await run(() => admin.updateUser(row.id, { status: next }), next === "ACTIVE" ? "حساب فعال شد." : "حساب مسدود شد و نشست‌هایش بسته شد.");
    if (updated) q.setData((prev) => prev && { ...prev, items: prev.items.map((item) => (item.id === row.id ? { ...item, ...updated } : item)) });
  };
  const revoke = async (row: ApiUserRow) => {
    const result = await run(() => admin.revokeSessions(row.id));
    if (result) {
      q.setData((prev) => prev && { ...prev, items: prev.items.map((item) => (item.id === row.id ? { ...item, activeSessions: 0 } : item)) });
    }
  };
  const saveEdit = async () => {
    if (!edit) return;
    const updated = await run(() => admin.updateUser(edit.id, { firstName: edit.firstName ?? "", lastName: edit.lastName ?? "" }), "اطلاعات دانشجو ذخیره شد.");
    if (updated) {
      q.setData((prev) => prev && { ...prev, items: prev.items.map((item) => (item.id === edit.id ? { ...item, ...updated } : item)) });
      setEdit(null);
    }
  };

  return (
    <div>
      <PageHead title="دانشجوها" desc="جستجو، بررسی فعالیت و مدیریت دسترسی حساب‌های دانشجویی" />

      <Card>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <SearchInput value={search} onChange={setSearch} placeholder="جستجو بر اساس نام، موبایل یا ایمیل…" />
          <Select
            label="وضعیت"
            value={status}
            onChange={(v) => { setStatus(v); setPage(1); }}
            options={[{ value: "", label: "همهٔ وضعیت‌ها" }, { value: "ACTIVE", label: "فعال" }, { value: "DISABLED", label: "مسدود" }]}
          />
        </div>

        {q.loading ? <Loading /> : q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : q.data && q.data.items.length === 0 ? (
          <EmptyState title="دانشجویی پیدا نشد" hint={debounced ? "عبارت جستجو را تغییر بده." : "هنوز دانشجویی ثبت‌نام نکرده است."} />
        ) : q.data ? (
          <>
            <Table head={["دانشجو", "تماس", "وضعیت", "ثبت‌نام / سفارش", "عضویت", "آخرین ورود", "عملیات"]}>
              {q.data.items.map((row) => (
                <tr key={row.id} className="transition hover:bg-slate-800/30">
                  <Td>
                    <button onClick={() => openDetail(row.id)} className="flex items-center gap-3 text-right hover:text-turq">
                      <Avatar name={row.name ?? "دانشجو"} className="h-9 w-9 text-xs" />
                      <span>
                        <span className="block font-bold text-slate-100">{row.name ?? "بدون نام"}</span>
                        <span className="block text-[11px] text-slate-500">{ROLE_FA[row.role]}</span>
                      </span>
                    </button>
                  </Td>
                  <Td>
                    <span className="block text-slate-200" dir="ltr">{row.phone ?? "—"}</span>
                    <span className="block text-[11px] text-slate-500" dir="ltr">{row.email ?? ""}</span>
                  </Td>
                  <Td><Pill status={row.status} /></Td>
                  <Td>{row.enrollmentCount ?? 0} / {row.orderCount ?? 0}</Td>
                  <Td className="text-xs text-slate-400">{fmtDate(row.createdAt)}</Td>
                  <Td className="text-xs text-slate-400">{fmtDate(row.lastLoginAt)}</Td>
                  <Td>
                    <div className="flex flex-wrap gap-1.5">
                      <button onClick={() => openDetail(row.id)} className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs hover:border-turq hover:text-turq">مشاهده</button>
                      <button disabled={busy} onClick={() => setEdit(row)} className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs hover:border-turq hover:text-turq">ویرایش</button>
                      <button disabled={busy} onClick={() => revoke(row)} title="بستن همهٔ نشست‌ها" className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs hover:border-saff hover:text-saff">خروج اجباری</button>
                      <button
                        disabled={busy || row.id === me?.id}
                        onClick={() => toggleStatus(row)}
                        className={`rounded-lg border px-2.5 py-1 text-xs ${row.status === "ACTIVE" ? "border-coral/40 text-coral hover:bg-coral/10" : "border-turq/40 text-turq hover:bg-turq/10"}`}
                      >
                        {row.status === "ACTIVE" ? "مسدود کردن" : "رفع مسدودی"}
                      </button>
                    </div>
                  </Td>
                </tr>
              ))}
            </Table>
            <div className="mt-4"><Pagination page={q.data} onChange={setPage} /></div>
          </>
        ) : null}
      </Card>

      <Modal open={detail !== null} onClose={() => setDetail(null)} title="پروفایل دانشجو" wide>
        {detail && (
          <div className="space-y-5 text-sm">
            <div className="flex items-center gap-4">
              <Avatar name={detail.name ?? "دانشجو"} className="h-14 w-14 text-lg" />
              <div>
                <p className="font-display text-xl text-slate-100">{detail.name ?? "بدون نام"}</p>
                <p className="text-xs text-slate-500" dir="ltr">{detail.phone ?? "—"} {detail.email ? `· ${detail.email}` : ""}</p>
                <div className="mt-1"><Pill status={detail.status} /></div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat label="ثبت‌نام" value={detail.counts.enrollments} />
              <Stat label="سفارش" value={detail.counts.orders} />
              <Stat label="نشست فعال" value={detail.activeSessions ?? 0} />
              <Stat label="نظر" value={detail.counts.reviews} />
            </div>
            <div>
              <h4 className="mb-2 text-xs font-bold text-slate-400">ثبت‌نام‌ها</h4>
              {detail.enrollments.length === 0 ? <p className="text-xs text-slate-500">ثبت‌نامی ندارد.</p> : (
                <ul className="divide-y divide-slate-800">
                  {detail.enrollments.map((e) => (
                    <li key={e.id} className="flex items-center justify-between py-2">
                      <span className="text-slate-200">{e.course.title}</span>
                      <span className="flex items-center gap-2 text-xs text-slate-500"><Pill status={e.status} /> {e.expiresAt ? `تا ${fmtDate(e.expiresAt)}` : "بدون انقضا"}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <h4 className="mb-2 text-xs font-bold text-slate-400">سفارش‌های اخیر</h4>
              {detail.orders.length === 0 ? <p className="text-xs text-slate-500">سفارشی ندارد.</p> : (
                <ul className="divide-y divide-slate-800">
                  {detail.orders.map((o) => (
                    <li key={o.id} className="flex items-center justify-between py-2 text-xs">
                      <span className="font-mono text-slate-300" dir="ltr">{o.orderNumber}</span>
                      <span className="flex items-center gap-2"><Pill status={o.status} /> <span className="text-slate-300">{fmtMoney(o.total)}</span></span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {detail.licenses.length > 0 && (
              <div>
                <h4 className="mb-2 text-xs font-bold text-slate-400">لایسنس‌های ویدیو</h4>
                <ul className="divide-y divide-slate-800">
                  {detail.licenses.map((l) => (
                    <li key={l.id} className="flex items-center justify-between py-2 text-xs">
                      <span className="text-slate-200">{l.course.title}</span>
                      <Pill status={l.status} />
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="flex justify-end gap-2 border-t border-slate-800 pt-4">
              <button
                disabled={busy}
                onClick={async () => {
                  const result = await run(() => admin.revokeSessions(detail.id), "همهٔ نشست‌های این دانشجو بسته شد.");
                  if (result) setDetail({ ...detail, activeSessions: 0 });
                }}
                className="btn-ghost !py-2 text-sm"
              ><IcLock className="h-4 w-4" /> بستن همهٔ نشست‌ها</button>
              <button onClick={() => { setEdit(detail); setDetail(null); }} className="btn-turq !py-2 text-sm">ویرایش اطلاعات</button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={edit !== null} onClose={() => setEdit(null)} title="ویرایش اطلاعات دانشجو">
        {edit && (
          <div className="space-y-4">
            <label className="block">
              <span className="mb-1.5 block text-xs font-bold text-slate-400">نام</span>
              <input className="inp" value={edit.firstName ?? ""} onChange={(e) => setEdit({ ...edit, firstName: e.target.value })} />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-bold text-slate-400">نام خانوادگی</span>
              <input className="inp" value={edit.lastName ?? ""} onChange={(e) => setEdit({ ...edit, lastName: e.target.value })} />
            </label>
            <div className="flex justify-end gap-2">
              <button onClick={() => setEdit(null)} className="btn-ghost !py-2 text-sm">انصراف</button>
              <button disabled={busy} onClick={saveEdit} className="btn-turq !py-2 text-sm">ذخیره</button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

const Stat = ({ label, value }: { label: string; value: number }) => (
  <div className="rounded-xl bg-slate-800/50 p-3 text-center">
    <p className="font-display text-2xl text-slate-100">{value.toLocaleString("fa-IR")}</p>
    <p className="text-[11px] text-slate-500">{label}</p>
  </div>
);
