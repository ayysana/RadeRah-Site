import { useState } from "react";
import { admin, type ApiUserRow, type StaffCredentials } from "../../lib/admin";
import { useStore } from "../../lib/store";
import { Avatar, IcLock, IcPlus, Modal } from "../../lib/ui";
import {
  Card, EmptyState, ErrorState, Field, Loading, PageHead, Pagination, Pill, ROLE_FA, SearchInput, Select, Table, Td,
  fmtDate, useAdminAction, useAdminQuery,
} from "./shared";

type Role = "EDITOR" | "ADMIN" | "SUPERADMIN";

/** نمایش یک‌بارهٔ اعتبارنامه‌های تازه — پس از بستن دیگر قابل مشاهده نیست */
function CredentialsReveal({ credentials, onDone }: { credentials: StaffCredentials; onDone: () => void }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    const text = `ایمیل: ${credentials.email}\nرمز عبور: ${credentials.password}\nکلید TOTP: ${credentials.totpSecret}\n${credentials.recoveryCodes.length ? `کدهای بازیابی:\n${credentials.recoveryCodes.join("\n")}` : ""}`;
    await navigator.clipboard?.writeText(text).catch(() => undefined);
    setCopied(true);
  };
  return (
    <Modal open onClose={onDone} title="اعتبارنامه‌های تازه" wide>
      <div className="space-y-4 text-sm">
        <p className="rounded-xl border border-saff/40 bg-saff/10 p-3 leading-7 text-saff">
          این اطلاعات فقط یک بار نمایش داده می‌شوند. اکنون کپی کن و از طریق یک مسیر امن به عضو کارکنان برسان؛ رمز عبور در پایگاه داده فقط به‌صورت هش نگهداری می‌شود.
        </p>
        <Field label="ایمیل"><input readOnly className="inp" dir="ltr" value={credentials.email} /></Field>
        {credentials.password && <Field label="رمز عبور موقت"><input readOnly className="inp font-mono" dir="ltr" value={credentials.password} /></Field>}
        {credentials.totpSecret && (
          <>
            <Field label="کلید تأیید دو مرحله‌ای (برای برنامهٔ احراز هویت)" hint="در برنامه‌ای مثل Google Authenticator یا Aegis «ورود دستی کلید» را انتخاب کن.">
              <input readOnly className="inp font-mono" dir="ltr" value={credentials.totpSecret} />
            </Field>
          </>
        )}
        {credentials.recoveryCodes.length > 0 && (
          <Field label="کدهای بازیابی (هر کدام یک بار)">
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-800/60 p-3 font-mono text-xs text-slate-200" dir="ltr">
              {credentials.recoveryCodes.map((code) => <span key={code}>{code}</span>)}
            </div>
          </Field>
        )}
        <div className="flex justify-end gap-2">
          <button onClick={copy} className="btn-ghost !py-2 text-sm">{copied ? "کپی شد ✓" : "کپی همه"}</button>
          <button onClick={onDone} className="btn-turq !py-2 text-sm">متوجه شدم، ببند</button>
        </div>
      </div>
    </Modal>
  );
}

export default function Staff() {
  const { user: me } = useStore();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [create, setCreate] = useState<{ email: string; firstName: string; lastName: string; role: Role } | null>(null);
  const [credentials, setCredentials] = useState<StaffCredentials | null>(null);
  const [rotate, setRotate] = useState<ApiUserRow | null>(null);
  const { busy, run } = useAdminAction();

  const q = useAdminQuery(() => admin.staff({ search, page, limit: 20 }), [search, page]);

  const submitCreate = async () => {
    if (!create) return;
    const result = await run(() => admin.createStaff(create), "عضو کارکنان ساخته شد.");
    if (result) {
      setCreate(null);
      setCredentials(result.credentials);
      q.reload();
    }
  };
  const changeRole = async (row: ApiUserRow, role: Role) => {
    const updated = await run(() => admin.updateStaff(row.id, { role }), "نقش تغییر کرد.");
    if (updated) q.setData((prev) => prev && { ...prev, items: prev.items.map((i) => (i.id === row.id ? { ...i, ...updated } : i)) });
  };
  const toggleStatus = async (row: ApiUserRow) => {
    const next = row.status === "ACTIVE" ? "DISABLED" : "ACTIVE";
    const updated = await run(() => admin.updateStaff(row.id, { status: next }), next === "ACTIVE" ? "حساب فعال شد." : "حساب مسدود شد.");
    if (updated) q.setData((prev) => prev && { ...prev, items: prev.items.map((i) => (i.id === row.id ? { ...i, ...updated } : i)) });
  };
  const submitRotate = async (rotatePassword: boolean, rotateTotp: boolean) => {
    if (!rotate) return;
    const result = await run(() => admin.rotateCredentials(rotate.id, { rotatePassword, rotateTotp }), "اعتبارنامه‌ها تجدید و نشست‌ها بسته شدند.");
    if (result) {
      setRotate(null);
      setCredentials(result.credentials);
      q.reload();
    }
  };

  return (
    <div>
      <PageHead
        title="کارکنان و نقش‌ها"
        desc="مدیران و ویراستاران با ایمیل، رمز عبور و تأیید دو مرحله‌ای وارد می‌شوند. آخرین سوپرادمین فعال قابل تغییر یا مسدود کردن نیست."
        action={<button onClick={() => setCreate({ email: "", firstName: "", lastName: "", role: "EDITOR" })} className="btn-turq !py-2 text-sm"><IcPlus className="h-4 w-4" /> کارمند جدید</button>}
      />

      <Card>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <SearchInput value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="جستجو بر اساس نام یا ایمیل…" />
        </div>
        {q.loading ? <Loading /> : q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : q.data && q.data.items.length === 0 ? (
          <EmptyState title="عضو کارکنانی پیدا نشد" />
        ) : q.data ? (
          <>
            <Table head={["عضو", "نقش", "وضعیت", "ورود دو مرحله‌ای", "نشست فعال", "آخرین ورود", "عملیات"]}>
              {q.data.items.map((row) => (
                <tr key={row.id} className="transition hover:bg-slate-800/30">
                  <Td>
                    <div className="flex items-center gap-3">
                      <Avatar name={row.name ?? row.email ?? "?"} className="h-9 w-9 text-xs" />
                      <span>
                        <span className="block font-bold text-slate-100">{row.name ?? "بدون نام"}</span>
                        <span className="block text-[11px] text-slate-500" dir="ltr">{row.email ?? "—"}</span>
                      </span>
                    </div>
                  </Td>
                  <Td>
                    {me?.id === `api-${row.id}` ? (
                      <span className="text-xs font-bold text-slate-300">{ROLE_FA[row.role]} (خودت)</span>
                    ) : (
                      <Select
                        label="نقش"
                        value={row.role}
                        onChange={(v) => changeRole(row, v as Role)}
                        options={[
                          { value: "EDITOR", label: "ویراستار" },
                          { value: "ADMIN", label: "مدیر" },
                          { value: "SUPERADMIN", label: "سوپرادمین" },
                        ]}
                      />
                    )}
                  </Td>
                  <Td><Pill status={row.status} /></Td>
                  <Td className="text-xs text-slate-300">{row.totpEnabled ? "فعال" : "غیرفعال"}</Td>
                  <Td>{row.activeSessions ?? 0}</Td>
                  <Td className="text-xs text-slate-400">{fmtDate(row.lastLoginAt)}</Td>
                  <Td>
                    <div className="flex flex-wrap gap-1.5">
                      <button disabled={busy} onClick={() => setRotate(row)} className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs hover:border-turq hover:text-turq"><IcLock className="me-1 inline h-3.5 w-3.5" />تجدید اعتبارنامه</button>
                      <button
                        disabled={busy || row.id === me?.id}
                        onClick={() => toggleStatus(row)}
                        className={`rounded-lg border px-2.5 py-1 text-xs disabled:opacity-30 ${row.status === "ACTIVE" ? "border-coral/40 text-coral hover:bg-coral/10" : "border-turq/40 text-turq hover:bg-turq/10"}`}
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

      <Modal open={create !== null} onClose={() => setCreate(null)} title="ساخت عضو کارکنان">
        {create && (
          <div className="space-y-4">
            <Field label="ایمیل (برای ورود)">
              <input className="inp" dir="ltr" type="email" value={create.email} onChange={(e) => setCreate({ ...create, email: e.target.value })} placeholder="name@raderah.ir" />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="نام"><input className="inp" value={create.firstName} onChange={(e) => setCreate({ ...create, firstName: e.target.value })} /></Field>
              <Field label="نام خانوادگی"><input className="inp" value={create.lastName} onChange={(e) => setCreate({ ...create, lastName: e.target.value })} /></Field>
            </div>
            <Field label="نقش" hint="ویراستار: محتوا و دوره‌ها · مدیر: دانشجوها، ثبت‌نام‌ها، پرداخت‌ها · سوپرادمین: کارکنان و تنظیمات حساس">
              <select className="inp" value={create.role} onChange={(e) => setCreate({ ...create, role: e.target.value as Role })}>
                <option value="EDITOR">ویراستار</option>
                <option value="ADMIN">مدیر</option>
                <option value="SUPERADMIN">سوپرادمین</option>
              </select>
            </Field>
            <div className="flex justify-end gap-2">
              <button onClick={() => setCreate(null)} className="btn-ghost !py-2 text-sm">انصراف</button>
              <button disabled={busy || !create.email || !create.firstName.trim()} onClick={submitCreate} className="btn-turq !py-2 text-sm">ساخت و نمایش اعتبارنامه</button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={rotate !== null} onClose={() => setRotate(null)} title="تجدید اعتبارنامه">
        {rotate && (
          <div className="space-y-4 text-sm">
            <p className="leading-7 text-slate-400">
              برای <span className="font-bold text-slate-100">{rotate.name ?? rotate.email}</span> اعتبارنامهٔ تازه صادر می‌شود و همهٔ نشست‌های فعلی بسته می‌شوند. اطلاعات جدید فقط یک بار نمایش داده می‌شود.
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <button onClick={() => setRotate(null)} className="btn-ghost !py-2 text-sm">انصراف</button>
              <button disabled={busy} onClick={() => submitRotate(true, false)} className="btn-ghost !py-2 text-sm">فقط رمز عبور</button>
              <button disabled={busy} onClick={() => submitRotate(false, true)} className="btn-ghost !py-2 text-sm">فقط تأیید دو مرحله‌ای</button>
              <button disabled={busy} onClick={() => submitRotate(true, true)} className="btn-turq !py-2 text-sm">هر دو</button>
            </div>
          </div>
        )}
      </Modal>

      {credentials && <CredentialsReveal credentials={credentials} onDone={() => setCredentials(null)} />}
    </div>
  );
}
