import { useState } from "react";
import { admin, type ApiAdminBooking, type ApiAdminConsultant, type ApiAdminSlot } from "../../lib/admin";
import { IcCalendar, IcPlus, Modal } from "../../lib/ui";
import {
  Card, EmptyState, ErrorState, Field, Loading, PageHead, Pagination, Pill,
  Select, Table, Td, fmtDate, fmtMoney, useAdminAction, useAdminQuery,
} from "./shared";

type View = "consultants" | "bookings";
type ConsultantForm = Pick<
  ApiAdminConsultant,
  "name" | "field" | "rank" | "yearsOfExperience" | "sessionsCount" | "rating" | "price" | "bio" | "tags" | "avatarUrl" | "isActive"
>;

const STATUS_FA: Record<ApiAdminBooking["status"], string> = {
  PENDING: "در انتظار پرداخت",
  CONFIRMED: "تأییدشده",
  CANCELED: "لغوشده",
  COMPLETED: "برگزارشده",
  NO_SHOW: "عدم حضور",
};

export default function Consultations() {
  const [view, setView] = useState<View>("consultants");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<ApiAdminConsultant | null>(null);
  const [creating, setCreating] = useState(false);
  const [slotsFor, setSlotsFor] = useState<ApiAdminConsultant | null>(null);
  const { busy, run } = useAdminAction();

  const consultants = useAdminQuery(() => admin.consultants({ includeInactive: true }), []);
  const bookings = useAdminQuery(
    () => admin.consultationBookings({ status, page, limit: 20 }),
    [status, page],
  );

  const saveConsultant = async (body: ConsultantForm, id?: string) => {
    const result = await run(
      () => (id ? admin.updateConsultant(id, body) : admin.createConsultant(body)),
      id ? "مشاور به‌روزرسانی شد." : "مشاور اضافه شد.",
    );
    if (result) {
      consultants.reload();
      return true;
    }
    return false;
  };

  const toggleActive = async (row: ApiAdminConsultant) => {
    await run(() => admin.updateConsultant(row.id, { isActive: !row.isActive }), "وضعیت مشاور تغییر کرد.");
    consultants.reload();
  };

  const remove = async (row: ApiAdminConsultant) => {
    if (!window.confirm(`حذف «${row.name}» فقط وقتی ممکن است که هیچ رزروی برایش ثبت نشده باشد. مطمئنی؟`)) return;
    await run(() => admin.deleteConsultant(row.id), "مشاور حذف شد.");
    consultants.reload();
  };

  const setBookingStatus = async (row: ApiAdminBooking, next: ApiAdminBooking["status"]) => {
    await run(() => admin.setBookingStatus(row.id, next), "وضعیت رزرو به‌روزرسانی شد.");
    bookings.reload();
  };

  return (
    <div>
      <PageHead
        title="مشاوره‌ها"
        desc="مشاورها، برنامهٔ زمانی و رزروهای جلسات. ظرفیت هر زمان به‌صورت خودکار کنترل می‌شود."
        action={
          <button onClick={() => setCreating(true)} className="btn-turq !py-2 text-sm">
            <IcPlus className="h-4 w-4" /> مشاور جدید
          </button>
        }
      />

      <div className="mb-4 flex gap-2">
        {([
          { id: "consultants" as const, label: "مشاورها و زمان‌ها" },
          { id: "bookings" as const, label: "رزروها" },
        ]).map((tab) => (
          <button
            key={tab.id}
            onClick={() => setView(tab.id)}
            className={`cursor-pointer rounded-xl border px-4 py-2 text-sm font-bold transition ${
              view === tab.id ? "border-turq/60 bg-turq/10 text-turq" : "border-slate-800 bg-ink2/60 text-slate-400 hover:border-slate-600"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {view === "consultants" ? (
        <Card>
          {consultants.loading ? <Loading /> : consultants.error ? (
            <ErrorState message={consultants.error} onRetry={consultants.reload} />
          ) : consultants.data && consultants.data.items.length === 0 ? (
            <EmptyState title="مشاوری ثبت نشده است" action={<button onClick={() => setCreating(true)} className="btn-turq !py-2 text-sm">افزودن مشاور اول</button>} />
          ) : consultants.data ? (
            <Table head={["مشاور", "رشته", "رتبه", "قیمت جلسه", "زمان‌های باز", "رزرو فعال", "وضعیت", "عملیات"]}>
              {consultants.data.items.map((row) => (
                <tr key={row.id} className={`transition hover:bg-slate-800/30 ${!row.isActive ? "opacity-60" : ""}`}>
                  <Td>
                    <span className="font-bold text-slate-100">{row.name}</span>
                    <span className="block text-[11px] text-slate-500">
                      {row.rating ? `امتیاز ${row.rating}` : "بدون امتیاز"} · {row.sessionsCount} جلسه
                    </span>
                  </Td>
                  <Td className="text-xs text-slate-300">{{ EXP: "تجربی", MATH: "ریاضی", HUM: "انسانی" }[row.field] ?? row.field}</Td>
                  <Td className="text-xs text-slate-400">{row.rank ?? "—"}</Td>
                  <Td className="text-xs font-black text-saff">{row.price ? fmtMoney(row.price) : "رایگان"}</Td>
                  <Td className="text-xs text-turq">{row.openSlots}</Td>
                  <Td className="text-xs text-slate-300">{row.activeBookings}</Td>
                  <Td><Pill status={row.isActive ? "ACTIVE" : "DISABLED"} label={row.isActive ? "فعال" : "غیرفعال"} /></Td>
                  <Td>
                    <div className="flex flex-wrap gap-1.5">
                      <button disabled={busy} onClick={() => setSlotsFor(row)} className="rounded-lg border border-turq/40 px-2.5 py-1 text-xs text-turq hover:bg-turq/10"><IcCalendar className="ml-1 inline h-3.5 w-3.5" />زمان‌ها</button>
                      <button disabled={busy} onClick={() => setEditing(row)} className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs hover:border-turq hover:text-turq">ویرایش</button>
                      <button disabled={busy} onClick={() => toggleActive(row)} className="rounded-lg border border-saff/40 px-2.5 py-1 text-xs text-saff hover:bg-saff/10">{row.isActive ? "غیرفعال" : "فعال"}</button>
                      <button disabled={busy} onClick={() => remove(row)} className="rounded-lg border border-coral/40 px-2.5 py-1 text-xs text-coral hover:bg-coral/10">حذف</button>
                    </div>
                  </Td>
                </tr>
              ))}
            </Table>
          ) : null}
        </Card>
      ) : (
        <Card>
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <Select
              label="وضعیت"
              value={status}
              onChange={(v) => { setStatus(v); setPage(1); }}
              options={[
                { value: "", label: "همهٔ وضعیت‌ها" },
                ...Object.entries(STATUS_FA).map(([value, label]) => ({ value, label })),
              ]}
            />
          </div>
          {bookings.loading ? <Loading /> : bookings.error ? (
            <ErrorState message={bookings.error} onRetry={bookings.reload} />
          ) : bookings.data && bookings.data.items.length === 0 ? (
            <EmptyState title="رزروی وجود ندارد" hint="دانشجوها از صفحهٔ مشاوره زمان رزرو می‌کنند." />
          ) : bookings.data ? (
            <>
              <Table head={["دانشجو", "مشاور", "زمان جلسه", "نوع", "مبلغ", "وضعیت", "عملیات"]}>
                {bookings.data.items.map((row) => (
                  <tr key={row.id} className="transition hover:bg-slate-800/30">
                    <Td>
                      <span className="font-bold text-slate-100">{[row.user?.firstName, row.user?.lastName].filter(Boolean).join(" ") || "بدون نام"}</span>
                      <span className="block text-[11px] text-slate-500" dir="ltr">{row.user?.phone ?? row.user?.email ?? "—"}</span>
                    </Td>
                    <Td className="text-slate-200">{row.slot.consultant.name}{row.grade ? <span className="block text-[11px] text-slate-500">پایهٔ {row.grade}</span> : null}</Td>
                    <Td className="text-xs text-slate-300">{fmtDate(row.slot.startsAt)}</Td>
                    <Td className="text-xs text-slate-400">{row.slot.format === "ONLINE" ? "آنلاین" : "حضوری"}</Td>
                    <Td className="text-xs font-black text-saff">{row.slot.price ? fmtMoney(row.slot.price) : "رایگان"}</Td>
                    <Td><Pill status={row.status} label={STATUS_FA[row.status]} /></Td>
                    <Td>
                      <div className="flex flex-wrap gap-1.5">
                        {row.status === "PENDING" && (
                          <button disabled={busy} onClick={() => setBookingStatus(row, "CONFIRMED")} className="rounded-lg border border-turq/40 px-2.5 py-1 text-xs text-turq hover:bg-turq/10">تأیید دستی</button>
                        )}
                        {row.status === "CONFIRMED" && (
                          <>
                            <button disabled={busy} onClick={() => setBookingStatus(row, "COMPLETED")} className="rounded-lg border border-turq/40 px-2.5 py-1 text-xs text-turq hover:bg-turq/10">برگزار شد</button>
                            <button disabled={busy} onClick={() => setBookingStatus(row, "NO_SHOW")} className="rounded-lg border border-saff/40 px-2.5 py-1 text-xs text-saff hover:bg-saff/10">عدم حضور</button>
                          </>
                        )}
                        {(row.status === "PENDING" || row.status === "CONFIRMED") && (
                          <button disabled={busy} onClick={() => setBookingStatus(row, "CANCELED")} className="rounded-lg border border-coral/40 px-2.5 py-1 text-xs text-coral hover:bg-coral/10">لغو</button>
                        )}
                      </div>
                    </Td>
                  </tr>
                ))}
              </Table>
              <div className="mt-4"><Pagination page={bookings.data} onChange={setPage} /></div>
            </>
          ) : null}
        </Card>
      )}

      <Modal open={creating || editing !== null} onClose={() => { setCreating(false); setEditing(null); }} title={editing ? "ویرایش مشاور" : "مشاور جدید"}>
        <ConsultantFormBody
          initial={editing ?? undefined}
          busy={busy}
          onClose={() => { setCreating(false); setEditing(null); }}
          onSubmit={(body) => saveConsultant(body, editing?.id)}
        />
      </Modal>

      <Modal open={slotsFor !== null} onClose={() => setSlotsFor(null)} title={`زمان‌های ${slotsFor?.name ?? ""}`}>
        {slotsFor && <SlotsManager consultant={slotsFor} onChanged={consultants.reload} />}
      </Modal>
    </div>
  );
}

/* --------------------------- فرم مشاور --------------------------- */

function ConsultantFormBody({
  initial, busy, onClose, onSubmit,
}: {
  initial?: ApiAdminConsultant;
  busy: boolean;
  onClose: () => void;
  onSubmit: (body: ConsultantForm) => Promise<boolean>;
}) {
  const [form, setForm] = useState<ConsultantForm>(
    initial ?? {
      name: "", field: "EXP", rank: "", yearsOfExperience: 0, sessionsCount: 0,
      rating: 0, price: 400_000, bio: "", tags: [], avatarUrl: null, isActive: true,
    },
  );
  const set = <K extends keyof ConsultantForm>(key: K, value: ConsultantForm[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  return (
    <div className="space-y-4 text-sm">
      <Field label="نام مشاور">
        <input className="inp" value={form.name} onChange={(e) => set("name", e.target.value)} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="رشته">
          <select className="inp" value={form.field} onChange={(e) => set("field", e.target.value as ConsultantForm["field"])}>
            <option value="EXP">تجربی</option>
            <option value="MATH">ریاضی</option>
            <option value="HUM">انسانی</option>
          </select>
        </Field>
        <Field label="رتبه / عنوان">
          <input className="inp" value={form.rank ?? ""} onChange={(e) => set("rank", e.target.value)} />
        </Field>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <Field label="قیمت جلسه (تومان)">
          <input className="inp" value={String(form.price)} inputMode="numeric" onChange={(e) => set("price", Number(e.target.value.replace(/\D/g, "")) || 0)} />
        </Field>
        <Field label="امتیاز (۰-۵)">
          <input className="inp" value={String(form.rating)} inputMode="decimal" onChange={(e) => set("rating", Number(e.target.value.replace(/[^\d.]/g, "")) || 0)} />
        </Field>
        <Field label="سابقه (سال)">
          <input className="inp" value={String(form.yearsOfExperience)} inputMode="numeric" onChange={(e) => set("yearsOfExperience", Number(e.target.value.replace(/\D/g, "")) || 0)} />
        </Field>
      </div>
      <Field label="بیوگرافی">
        <textarea className="inp resize-none" rows={3} value={form.bio ?? ""} onChange={(e) => set("bio", e.target.value)} />
      </Field>
      <div className="flex justify-end gap-2">
        <button onClick={onClose} className="btn-ghost !py-2 text-sm">انصراف</button>
        <button
          disabled={busy !== null || form.name.trim().length < 3}
          onClick={async () => { if (await onSubmit({ ...form, tags: form.tags })) { onClose(); } }}
          className="btn-turq !py-2 text-sm disabled:opacity-50"
        >
          ذخیره
        </button>
      </div>
    </div>
  );
}

/* --------------------------- مدیریت زمان‌ها --------------------------- */

function SlotsManager({ consultant, onChanged }: { consultant: ApiAdminConsultant; onChanged: () => void }) {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const [open, setOpen] = useState(false);
  const { busy, run } = useAdminAction();
  const slots = useAdminQuery(
    () => admin.consultantSlots(consultant.id, { status, page, limit: 15 }),
    [consultant.id, status, page],
  );

  const closeSlot = async (slot: ApiAdminSlot) => {
    if (!window.confirm("بستن این زمان، رزروهای در انتظار پرداختش را لغو می‌کند. ادامه می‌دهی؟")) return;
    await run(() => admin.updateSlot(slot.id, { status: "CANCELLED" }), "زمان لغو شد.");
    slots.reload();
    onChanged();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Select
          label="وضعیت"
          value={status}
          onChange={(v) => { setStatus(v); setPage(1); }}
          options={[
            { value: "", label: "همه" },
            { value: "OPEN", label: "باز" },
            { value: "CLOSED", label: "بسته" },
            { value: "CANCELLED", label: "لغوشده" },
          ]}
        />
        <button onClick={() => setOpen(true)} className="btn-turq !py-2 text-sm">
          <IcPlus className="h-4 w-4" /> زمان جدید
        </button>
      </div>

      {slots.loading ? <Loading /> : slots.error ? (
        <ErrorState message={slots.error} onRetry={slots.reload} />
      ) : slots.data && slots.data.items.length === 0 ? (
        <EmptyState title="زمانی ثبت نشده است" hint="برای این مشاور زمان جدید بساز." />
      ) : slots.data ? (
        <>
          <Table head={["زمان", "مدت", "نوع", "ظرفیت", "باقی‌مانده", "مبلغ", "وضعیت", "عملیات"]}>
            {slots.data.items.map((slot) => (
              <tr key={slot.id} className="transition hover:bg-slate-800/30">
                <Td className="text-xs text-slate-200">{fmtDate(slot.startsAt)}</Td>
                <Td className="text-xs text-slate-400">{slot.durationMinutes} دقیقه</Td>
                <Td className="text-xs text-slate-400">{slot.format === "ONLINE" ? "آنلاین" : "حضوری"}</Td>
                <Td className="text-xs text-slate-300">{slot.capacity}</Td>
                <Td className="text-xs text-turq">{slot.remaining}</Td>
                <Td className="text-xs font-black text-saff">{slot.price ? fmtMoney(slot.price) : "رایگان"}</Td>
                <Td><Pill status={slot.status} label={{ OPEN: "باز", CLOSED: "بسته", CANCELLED: "لغوشده" }[slot.status] ?? slot.status} /></Td>
                <Td>
                  {slot.status === "OPEN" && (
                    <button disabled={busy !== null} onClick={() => closeSlot(slot)} className="rounded-lg border border-coral/40 px-2.5 py-1 text-xs text-coral hover:bg-coral/10">لغو زمان</button>
                  )}
                </Td>
              </tr>
            ))}
          </Table>
          <div className="mt-4"><Pagination page={slots.data} onChange={setPage} /></div>
        </>
      ) : null}

      <Modal open={open} onClose={() => setOpen(false)} title="ساخت زمان‌های تازه">
        <CreateSlotsForm
          consultant={consultant}
          onClose={() => setOpen(false)}
          onDone={() => { setOpen(false); slots.reload(); onChanged(); }}
        />
      </Modal>
    </div>
  );
}

function CreateSlotsForm({
  consultant, onClose, onDone,
}: {
  consultant: ApiAdminConsultant;
  onClose: () => void;
  onDone: () => void;
}) {
  // زمان‌ها بر اساس ورودی «تاریخ + ساعت» ساخته می‌شوند؛ سرور شروعِ آینده و
  // یکتایی (مشاور، زمان) را تضمین می‌کند.
  const { busy, run } = useAdminAction();
  const [date, setDate] = useState("");
  const [times, setTimes] = useState<string[]>(["10:00"]);
  const [duration, setDuration] = useState(60);
  const [capacity, setCapacity] = useState(1);
  const [format, setFormat] = useState<"ONLINE" | "INPERSON">("ONLINE");
  const [price, setPrice] = useState<number | "">(consultant.price);

  const TIMES = ["09:00", "10:00", "11:30", "13:00", "16:00", "17:30", "19:00", "20:30"];

  const submit = async () => {
    if (!date || times.length === 0) return;
    const slots = times.map((time) => ({
      startsAt: new Date(`${date}T${time}:00`).toISOString(),
      durationMinutes: duration,
      format,
      capacity,
      ...(price !== "" ? { price } : {}),
    }));
    const result = await run(() => admin.createConsultantSlots(consultant.id, slots), "زمان‌ها ساخته شدند.");
    if (result) onDone();
  };

  return (
    <div className="space-y-4 text-sm">
      <Field label="تاریخ (میلادی)">
        <input type="date" className="inp" value={date} onChange={(e) => setDate(e.target.value)} dir="ltr" />
      </Field>
      <Field label="ساعت‌ها">
        <div className="flex flex-wrap gap-2">
          {TIMES.map((time) => (
            <button
              key={time}
              onClick={() => setTimes((prev) => (prev.includes(time) ? prev.filter((t) => t !== time) : [...prev, time]))}
              className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
                times.includes(time) ? "border-turq bg-turq/10 text-turq" : "border-slate-700 text-slate-400 hover:border-slate-500"
              }`}
              dir="ltr"
            >
              {time}
            </button>
          ))}
        </div>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="مدت (دقیقه)">
          <input className="inp" value={String(duration)} inputMode="numeric" onChange={(e) => setDuration(Number(e.target.value.replace(/\D/g, "")) || 60)} />
        </Field>
        <Field label="ظرفیت">
          <input className="inp" value={String(capacity)} inputMode="numeric" onChange={(e) => setCapacity(Number(e.target.value.replace(/\D/g, "")) || 1)} />
        </Field>
        <Field label="نوع جلسه">
          <select className="inp" value={format} onChange={(e) => setFormat(e.target.value as "ONLINE" | "INPERSON")}>
            <option value="ONLINE">آنلاین</option>
            <option value="INPERSON">حضوری</option>
          </select>
        </Field>
        <Field label="مبلغ (تومان)" hint="خالی = قیمت پیش‌فرض مشاور">
          <input className="inp" value={price === "" ? "" : String(price)} inputMode="numeric" onChange={(e) => setPrice(e.target.value.replace(/\D/g, "") === "" ? "" : Number(e.target.value.replace(/\D/g, "")))} />
        </Field>
      </div>
      <div className="flex justify-end gap-2">
        <button onClick={onClose} className="btn-ghost !py-2 text-sm">انصراف</button>
        <button disabled={busy !== null || !date || times.length === 0} onClick={submit} className="btn-turq !py-2 text-sm disabled:opacity-50">
          ساخت {times.length} زمان
        </button>
      </div>
    </div>
  );
}
