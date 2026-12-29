import { useState } from "react";
import { admin, type ApiAdminSeminar } from "../../lib/admin";
import { IcPlus, Modal } from "../../lib/ui";
import {
  Card, EmptyState, ErrorState, Field, Loading, PageHead, Pagination, Pill,
  Select, Table, Td, fmtDate, fmtMoney, useAdminAction, useAdminQuery,
} from "./shared";

type SeminarForm = {
  title: string;
  slug: string;
  field: "EXP" | "MATH" | "HUM";
  teacherName: string;
  teacherBio: string;
  intro: string;
  startsAt: string; // datetime-local
  durationMinutes: number;
  capacity: number;
  price: number;
  joinUrl: string;
  publish: boolean;
};

const EMPTY: SeminarForm = {
  title: "", slug: "", field: "EXP", teacherName: "", teacherBio: "", intro: "",
  startsAt: "", durationMinutes: 90, capacity: 200, price: 0, joinUrl: "", publish: false,
};

export default function Seminars() {
  const [status, setStatus] = useState("");
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<ApiAdminSeminar | null>(null);
  const [regsFor, setRegsFor] = useState<ApiAdminSeminar | null>(null);
  const { busy, run } = useAdminAction();
  const seminars = useAdminQuery(() => admin.seminars({ status }), [status]);

  const setStatusOf = async (row: ApiAdminSeminar, next: "PUBLISHED" | "ARCHIVED") => {
    await run(
      () => (next === "PUBLISHED" ? admin.publishSeminar(row.id) : admin.archiveSeminar(row.id)),
      next === "PUBLISHED" ? "سمینار منتشر شد." : "سمینار آرشیو شد.",
    );
    seminars.reload();
  };

  const remove = async (row: ApiAdminSeminar) => {
    if (!window.confirm(`حذف «${row.title}» فقط وقتی ممکن است که هیچ ثبت‌نامی برایش وجود نداشته باشد. مطمئنی؟`)) return;
    await run(() => admin.deleteSeminar(row.id), "سمینار حذف شد.");
    seminars.reload();
  };

  const save = async (form: SeminarForm, id?: string) => {
    const startsAtIso = new Date(form.startsAt).toISOString();
    const body = {
      title: form.title,
      slug: form.slug,
      field: form.field,
      teacherName: form.teacherName,
      teacherBio: form.teacherBio || undefined,
      intro: form.intro || undefined,
      startsAt: startsAtIso,
      durationMinutes: form.durationMinutes,
      capacity: form.capacity,
      price: form.price,
      joinUrl: form.joinUrl || undefined,
      status: form.publish ? ("PUBLISHED" as const) : ("DRAFT" as const),
    };
    const result = await run(
      () => (id ? admin.updateSeminar(id, body) : admin.createSeminar(body)),
      id ? "سمینار به‌روزرسانی شد." : "سمینار ساخته شد.",
    );
    if (result) {
      seminars.reload();
      return true;
    }
    return false;
  };

  return (
    <div>
      <PageHead
        title="سمینارها"
        desc="سمینارهای معرفی رشته؛ ظرفیت هر سمینار سمت سرور کنترل می‌شود و ثبت‌نام‌ها خودکار قطعی می‌شوند."
        action={
          <button onClick={() => setCreating(true)} className="btn-turq !py-2 text-sm">
            <IcPlus className="h-4 w-4" /> سمینار جدید
          </button>
        }
      />
      <Card>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <Select
            label="وضعیت"
            value={status}
            onChange={setStatus}
            options={[
              { value: "", label: "همه" },
              { value: "DRAFT", label: "پیش‌نویس" },
              { value: "PUBLISHED", label: "منتشرشده" },
              { value: "ARCHIVED", label: "بایگانی" },
            ]}
          />
        </div>
        {seminars.loading ? <Loading /> : seminars.error ? (
          <ErrorState message={seminars.error} onRetry={seminars.reload} />
        ) : seminars.data && seminars.data.items.length === 0 ? (
          <EmptyState title="سمیناری ثبت نشده است" action={<button onClick={() => setCreating(true)} className="btn-turq !py-2 text-sm">سمینار اول</button>} />
        ) : seminars.data ? (
          <Table head={["عنوان", "مدرس", "زمان", "ظرفیت", "مبلغ", "وضعیت", "عملیات"]}>
            {seminars.data.items.map((row) => (
              <tr key={row.id} className="transition hover:bg-slate-800/30">
                <Td>
                  <span className="font-bold text-slate-100">{row.title}</span>
                  <span className="block text-[11px] text-slate-500" dir="ltr">{row.slug}</span>
                </Td>
                <Td className="text-xs text-slate-300">{row.teacherName}</Td>
                <Td className="text-xs text-slate-300">{fmtDate(row.startsAt)}</Td>
                <Td className="text-xs text-slate-300">
                  {row.registered}/{row.capacity}
                  <span className={`block text-[11px] ${row.remaining > 0 ? "text-turq" : "text-coral"}`}>
                    {row.remaining > 0 ? `${row.remaining} جای خالی` : "تکمیل"}
                  </span>
                </Td>
                <Td className="text-xs font-black text-saff">{row.price ? fmtMoney(row.price) : "رایگان"}</Td>
                <Td><Pill status={row.status} label={{ DRAFT: "پیش‌نویس", PUBLISHED: "منتشرشده", ARCHIVED: "بایگانی" }[row.status] ?? row.status} /></Td>
                <Td>
                  <div className="flex flex-wrap gap-1.5">
                    <button disabled={busy} onClick={() => setRegsFor(row)} className="rounded-lg border border-turq/40 px-2.5 py-1 text-xs text-turq hover:bg-turq/10">ثبت‌نام‌ها</button>
                    <button disabled={busy} onClick={() => setEditing(row)} className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs hover:border-turq hover:text-turq">ویرایش</button>
                    {row.status !== "PUBLISHED" && (
                      <button disabled={busy} onClick={() => setStatusOf(row, "PUBLISHED")} className="rounded-lg border border-turq/40 px-2.5 py-1 text-xs text-turq hover:bg-turq/10">انتشار</button>
                    )}
                    {row.status === "PUBLISHED" && (
                      <button disabled={busy} onClick={() => setStatusOf(row, "ARCHIVED")} className="rounded-lg border border-saff/40 px-2.5 py-1 text-xs text-saff hover:bg-saff/10">بایگانی</button>
                    )}
                    <button disabled={busy} onClick={() => remove(row)} className="rounded-lg border border-coral/40 px-2.5 py-1 text-xs text-coral hover:bg-coral/10">حذف</button>
                  </div>
                </Td>
              </tr>
            ))}
          </Table>
        ) : null}
      </Card>

      <Modal open={creating || editing !== null} onClose={() => { setCreating(false); setEditing(null); }} title={editing ? "ویرایش سمینار" : "سمینار جدید"}>
        <SeminarFormBody
          initial={
            editing
              ? {
                  title: editing.title,
                  slug: editing.slug,
                  field: editing.field,
                  teacherName: editing.teacherName,
                  teacherBio: editing.teacherBio ?? "",
                  intro: editing.intro ?? "",
                  startsAt: new Date(editing.startsAt).toISOString().slice(0, 16),
                  durationMinutes: editing.durationMinutes,
                  capacity: editing.capacity,
                  price: editing.price,
                  joinUrl: editing.joinUrl ?? "",
                  publish: editing.status === "PUBLISHED",
                }
              : undefined
          }
          busy={busy}
          onClose={() => { setCreating(false); setEditing(null); }}
          onSubmit={(form) => save(form, editing?.id)}
        />
      </Modal>

      <Modal open={regsFor !== null} onClose={() => setRegsFor(null)} title={`ثبت‌نام‌های «${regsFor?.title ?? ""}»`}>
        {regsFor && <RegistrationsManager seminar={regsFor} />}
      </Modal>
    </div>
  );
}

/* --------------------------- فرم سمینار --------------------------- */

function SeminarFormBody({
  initial, busy, onClose, onSubmit,
}: {
  initial?: SeminarForm;
  busy: boolean;
  onClose: () => void;
  onSubmit: (form: SeminarForm) => Promise<boolean>;
}) {
  const [form, setForm] = useState<SeminarForm>(initial ?? EMPTY);
  const set = <K extends keyof SeminarForm>(key: K, value: SeminarForm[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const slugHint = form.slug.trim().length === 0 ? "نشانی از عنوان ساخته می‌شود" : `نشانی: /seminars/${form.slug}`;

  return (
    <div className="space-y-4 text-sm">
      <div className="grid grid-cols-2 gap-3">
        <Field label="عنوان">
          <input className="inp" value={form.title} onChange={(e) => set("title", e.target.value)} />
        </Field>
        <Field label="مدرس">
          <input className="inp" value={form.teacherName} onChange={(e) => set("teacherName", e.target.value)} />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="رشته">
          <select className="inp" value={form.field} onChange={(e) => set("field", e.target.value as SeminarForm["field"])}>
            <option value="EXP">تجربی</option>
            <option value="MATH">ریاضی</option>
            <option value="HUM">انسانی</option>
          </select>
        </Field>
        <Field label="نشانی (slug)" hint={slugHint}>
          <input className="inp" value={form.slug} onChange={(e) => set("slug", e.target.value)} dir="ltr" />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="زمان شروع">
          <input
            type="datetime-local"
            className="inp"
            value={form.startsAt}
            onChange={(e) => set("startsAt", e.target.value)}
            dir="ltr"
          />
        </Field>
        <Field label="مدت (دقیقه)">
          <input className="inp" value={String(form.durationMinutes)} inputMode="numeric" onChange={(e) => set("durationMinutes", Number(e.target.value.replace(/\D/g, "")) || 90)} />
        </Field>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <Field label="ظرفیت">
          <input className="inp" value={String(form.capacity)} inputMode="numeric" onChange={(e) => set("capacity", Number(e.target.value.replace(/\D/g, "")) || 1)} />
        </Field>
        <Field label="مبلغ (تومان)">
          <input className="inp" value={String(form.price)} inputMode="numeric" onChange={(e) => set("price", Number(e.target.value.replace(/\D/g, "")) || 0)} />
        </Field>
        <Field label="لینک ورود" hint="فقط برای ثبت‌نام‌های تأییدشده نمایش داده می‌شود">
          <input className="inp" value={form.joinUrl} onChange={(e) => set("joinUrl", e.target.value)} dir="ltr" placeholder="https://…" />
        </Field>
      </div>
      <Field label="معرفی">
        <textarea className="inp resize-none" rows={3} value={form.intro} onChange={(e) => set("intro", e.target.value)} />
      </Field>
      <Field label="دربارهٔ مدرس">
        <textarea className="inp resize-none" rows={2} value={form.teacherBio} onChange={(e) => set("teacherBio", e.target.value)} />
      </Field>
      <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-300">
        <input type="checkbox" checked={form.publish} onChange={(e) => set("publish", e.target.checked)} className="h-4 w-4 accent-turq" />
        انتشار فوری (بدون تیک، پیش‌نویس ذخیره می‌شود)
      </label>
      <div className="flex justify-end gap-2">
        <button onClick={onClose} className="btn-ghost !py-2 text-sm">انصراف</button>
        <button
          disabled={busy || form.title.trim().length < 2 || form.teacherName.trim().length < 2 || !form.startsAt}
          onClick={async () => { if (await onSubmit(form)) onClose(); }}
          className="btn-turq !py-2 text-sm disabled:opacity-50"
        >
          ذخیره
        </button>
      </div>
    </div>
  );
}

/* --------------------------- ثبت‌نام‌های سمینار --------------------------- */

function RegistrationsManager({ seminar }: { seminar: ApiAdminSeminar }) {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const { busy, run } = useAdminAction();
  const regs = useAdminQuery(
    () => admin.seminarRegistrations(seminar.id, { status, page, limit: 15 }),
    [seminar.id, status, page],
  );

  const setRegStatus = async (id: string, next: string) => {
    await run(() => admin.setRegistrationStatus(id, next), "وضعیت ثبت‌نام به‌روزرسانی شد.");
    regs.reload();
  };

  return (
    <div className="space-y-4">
      <Select
        label="وضعیت"
        value={status}
        onChange={(v) => { setStatus(v); setPage(1); }}
        options={[
          { value: "", label: "همه" },
          { value: "PENDING", label: "در انتظار پرداخت" },
          { value: "CONFIRMED", label: "تأییدشده" },
          { value: "ATTENDED", label: "حاضر" },
          { value: "CANCELED", label: "لغوشده" },
        ]}
      />
      {regs.loading ? <Loading /> : regs.error ? (
        <ErrorState message={regs.error} onRetry={regs.reload} />
      ) : regs.data && regs.data.items.length === 0 ? (
        <EmptyState title="ثبت‌نامی وجود ندارد" hint="با انتشار سمینار، دانشجوها می‌توانند ثبت‌نام کنند." />
      ) : regs.data ? (
        <>
          <Table head={["دانشجو", "زمان ثبت‌نام", "وضعیت", "عملیات"]}>
            {regs.data.items.map((row) => (
              <tr key={row.id} className="transition hover:bg-slate-800/30">
                <Td>
                  <span className="font-bold text-slate-100">{[row.user.firstName, row.user.lastName].filter(Boolean).join(" ") || "بدون نام"}</span>
                  <span className="block text-[11px] text-slate-500" dir="ltr">{row.user.phone ?? row.user.email ?? "—"}</span>
                </Td>
                <Td className="text-xs text-slate-400">{fmtDate(row.createdAt)}</Td>
                <Td>
                  <Pill
                    status={row.status}
                    label={{ PENDING: "در انتظار پرداخت", CONFIRMED: "تأییدشده", CANCELED: "لغوشده", ATTENDED: "حاضر" }[row.status] ?? row.status}
                  />
                </Td>
                <Td>
                  <div className="flex flex-wrap gap-1.5">
                    {row.status === "PENDING" && (
                      <button disabled={busy} onClick={() => setRegStatus(row.id, "CONFIRMED")} className="rounded-lg border border-turq/40 px-2.5 py-1 text-xs text-turq hover:bg-turq/10">تأیید دستی</button>
                    )}
                    {row.status === "CONFIRMED" && (
                      <>
                        <button disabled={busy} onClick={() => setRegStatus(row.id, "ATTENDED")} className="rounded-lg border border-turq/40 px-2.5 py-1 text-xs text-turq hover:bg-turq/10">حاضر</button>
                        <button disabled={busy} onClick={() => setRegStatus(row.id, "CANCELED")} className="rounded-lg border border-coral/40 px-2.5 py-1 text-xs text-coral hover:bg-coral/10">لغو</button>
                      </>
                    )}
                  </div>
                </Td>
              </tr>
            ))}
          </Table>
          <div className="mt-4"><Pagination page={regs.data} onChange={setPage} /></div>
        </>
      ) : null}
    </div>
  );
}
