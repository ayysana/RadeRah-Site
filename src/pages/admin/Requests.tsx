import { useEffect, useState } from "react";
import { admin, type ApiSupportRequest, type ApiSupportStatus } from "../../lib/admin";
import { jDate } from "../../lib/data";
import { IcMail, Modal } from "../../lib/ui";
import {
  Card, EmptyState, ErrorState, Loading, PageHead, Pagination, Pill, Select, Table, Td,
  fmtDate, fmtMoney, useAdminAction, useAdminQuery,
} from "./shared";

const KIND_FA: Record<string, string> = { GENERAL: "پیام تماس", SEMINAR: "درخواست سمینار", CONSULTATION: "درخواست مشاوره" };
const STATUSES: Array<{ value: ApiSupportStatus; label: string }> = [
  { value: "NEW", label: "جدید" }, { value: "READ", label: "در حال پیگیری" },
  { value: "ANSWERED", label: "پاسخ داده شد" }, { value: "ARCHIVED", label: "بایگانی" },
];
const CONTACT_FIELDS: Record<string, string> = { exp: "تجربی", math: "ریاضی", hum: "انسانی" };

export default function Requests() {
  const [status, setStatus] = useState("");
  const [kind, setKind] = useState("");
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);
  const q = useAdminQuery(() => admin.supportRequests({ status, kind, page, limit: 25 }), [status, kind, page]);
  const rows = q.data?.items ?? [];
  const open = rows.find((r) => r.id === openId) ?? null;

  return (
    <div>
      <PageHead
        title="پیام‌ها و درخواست‌ها"
        desc="پیام‌های «تماس با ما»، درخواست‌های شرکت در سمینار و درخواست‌های مشاوره که از سایت می‌رسند. همه‌چیز در پایگاه‌داده ثبت می‌شود؛ ایمیل به صندوق پشتیبانی فقط یک نسخهٔ رونوشت است."
      />
      <Card
        title="صندوق ورودی"
        action={q.data ? <span className="text-xs font-bold text-slate-400">{q.data.newCount.toLocaleString("fa-IR")} مورد جدید</span> : undefined}
      >
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <Select label="وضعیت" value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={[{ value: "", label: "همهٔ وضعیت‌ها" }, ...STATUSES]} />
          <Select label="نوع" value={kind} onChange={(v) => { setKind(v); setPage(1); }} options={[{ value: "", label: "همهٔ انواع" }, ...Object.entries(KIND_FA).map(([value, label]) => ({ value, label }))]} />
          <button onClick={() => { setStatus("NEW"); setPage(1); }} className="btn-ghost !py-2 text-sm">فقط موارد جدید</button>
        </div>
        {q.loading ? <Loading /> : q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : rows.length === 0 ? (
          <EmptyState title="پیامی نیست" hint="درخواستی با این فیلتر پیدا نشد." />
        ) : (
          <Table head={["تاریخ", "نوع", "فرستنده", "موضوع", "وضعیت", ""]}>
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-slate-800/80 hover:bg-ink/60">
                <Td>{fmtDate(r.createdAt)}</Td>
                <Td><span className="rounded-md bg-slate-700/60 px-2 py-0.5 text-[11px] font-bold text-slate-300">{KIND_FA[r.kind] ?? r.kind}</span></Td>
                <Td>
                  <p className="font-bold text-slate-200">{r.name}</p>
                  <p className="text-[11px] text-slate-500" dir="ltr">{r.email ?? r.phone ?? "—"}</p>
                </Td>
                <Td className="max-w-xs"><p className="truncate text-slate-300">{r.subject}</p></Td>
                <Td><Pill status={r.status} /></Td>
                <Td><button onClick={() => setOpenId(r.id)} className="cursor-pointer text-xs font-black text-turq hover:text-teal-300">مشاهده و پاسخ</button></Td>
              </tr>
            ))}
          </Table>
        )}
        <Pagination page={q.data} onChange={setPage} />
      </Card>

      <ReplyModal request={open} onClose={() => setOpenId(null)} onDone={() => { q.reload(); setOpenId(null); }} />
    </div>
  );
}

function ReplyModal({ request, onClose, onDone }: { request: ApiSupportRequest | null; onClose: () => void; onDone: () => void }) {
  const [reply, setReply] = useState("");
  const [status, setStatus] = useState<ApiSupportStatus>("READ");
  const [localError, setLocalError] = useState("");
  const { busy, run } = useAdminAction();

  useEffect(() => {
    if (request) {
      setReply(request.reply ?? "");
      setStatus(request.status);
      setLocalError("");
    }
  }, [request?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!request) return null;
  const d = request.details;
  const save = async (next: ApiSupportStatus) => {
    setLocalError("");
    const result = await run(
      () => admin.setSupportStatus(request.id, next, reply.trim() || undefined),
      next === "ANSWERED" ? "پاسخ ثبت شد." : "وضعیت درخواست به‌روزرسانی شد.",
    );
    if (result) onDone();
  };

  return (
    <Modal open onClose={onClose} title={KIND_FA[request.kind] ?? "پیام"} wide>
      <div className="space-y-3 text-sm">
        <div className="grid gap-2 sm:grid-cols-2">
          <p><span className="text-slate-500">فرستنده: </span><span className="font-bold text-slate-100">{request.name}</span></p>
          <p><span className="text-slate-500">راه تماس: </span><span className="font-bold text-slate-100" dir="ltr">{request.email ?? "—"}{request.email && request.phone ? " · " : ""}{request.phone ?? ""}</span></p>
          <p><span className="text-slate-500">تاریخ: </span><span className="font-bold text-slate-100">{fmtDate(request.createdAt)}</span></p>
          {request.userId && <p><span className="text-slate-500">حساب: </span><span className="font-bold text-slate-100">کاربر واردشده</span></p>}
        </div>
        <p className="font-black text-slate-100">{request.subject}</p>
        <p className="whitespace-pre-wrap rounded-lg bg-ink p-3 leading-7 text-slate-300">{request.body}</p>
        {request.kind === "CONSULTATION" && d && (
          <div className="grid gap-1 rounded-lg border border-slate-800 p-3 text-slate-300 sm:grid-cols-2">
            <p>مشاور: <b>{d.counselorName}</b></p>
            <p>پایه: <b>{d.grade}</b></p>
            <p>رشته: <b>{CONTACT_FIELDS[d.fieldId ?? ""] ?? d.fieldId ?? "—"}</b></p>
            <p>زمان پیشنهادی: <b>{d.date ? jDate(Date.parse(`${d.date}T00:00:00Z`)) : "—"} ساعت {d.time}</b></p>
            <p>نحوهٔ برگزاری: <b>{d.format === "inperson" ? "حضوری" : "آنلاین"}</b></p>
            {d.quotedPrice !== undefined && <p>هزینهٔ نمایش‌داده‌شده: <b>{fmtMoney(d.quotedPrice)} تومان</b></p>}
          </div>
        )}
        {request.kind === "SEMINAR" && d?.seminarTitle && (
          <p className="rounded-lg border border-slate-800 p-3 text-slate-300">سمینار: <b>{d.seminarTitle}</b> — ظرفیت و هزینه را اعلام کن.</p>
        )}
        <div>
          <p className="mb-1 text-xs font-bold text-slate-400">پاسخ (برای کاربر واردشده در داشبورد نمایش داده می‌شود)</p>
          <textarea value={reply} onChange={(e) => setReply(e.target.value)} rows={4} className="inp resize-none" placeholder="مثلاً: وقت مشاوره برای سه‌شنبه ساعت ۱۷ تأیید شد؛ لینک پرداخت ارسال می‌شود." />
        </div>
        {localError && <p className="text-xs font-bold text-coral">{localError}</p>}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-800 pt-4">
          <button disabled={busy} onClick={onClose} className="btn-ghost !py-2 text-sm">بستن</button>
          {(["READ", "ANSWERED", "ARCHIVED"] as ApiSupportStatus[]).map((s) => (
            <button key={s} disabled={busy} onClick={() => save(s)} className={`${s === "ANSWERED" ? "btn-saff" : "btn-ghost"} !py-2 text-sm`}>
              {s === "READ" ? "در حال پیگیری" : s === "ANSWERED" ? "ثبت پاسخ" : "بایگانی"}
            </button>
          ))}
        </div>
        <p className="flex items-center gap-1 text-[11px] text-slate-500"><IcMail className="h-3.5 w-3.5" /> پس از «ثبت پاسخ» برای درخواست مشاوره، به دانش‌آموز پیامک اطلاع‌رسانی می‌رسد.</p>
      </div>
    </Modal>
  );
}
