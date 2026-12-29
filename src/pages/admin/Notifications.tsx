import { useEffect, useState } from "react";
import { admin, type ApiNotification, type ApiNotificationStatus, type ApiNotificationTemplate } from "../../lib/admin";
import { useStore } from "../../lib/store";
import { IcMail, Modal } from "../../lib/ui";
import {
  Card, EmptyState, ErrorState, Field, Loading, PageHead, Pagination, Pill, SearchInput, Select, Table, Td, Toggle,
  fmtDate, useAdminAction, useAdminQuery,
} from "./shared";

type Sub = "log" | "templates";

export default function Notifications() {
  const [sub, setSub] = useState<Sub>("log");
  const status = useAdminQuery<ApiNotificationStatus>(() => admin.notificationStatus(), []);
  return (
    <div>
      <PageHead
        title="اعلان‌ها و پیامک"
        desc="پیامک‌ها و ایمیل‌های تراکنشی (کد ورود، تأیید ثبت‌نام، رسید پرداخت، هشدارهای امنیتی) در صف ثبت و با تلاش مجدد ارسال می‌شوند."
      />
      {status.data && (
        <Card className="mb-4">
          <div className="grid gap-3 text-sm sm:grid-cols-3">
            <div><p className="text-[11px] font-bold text-slate-500">پیامک</p><p className="mt-1 text-slate-100">{status.data.sms.provider === "none" ? <span className="font-bold text-saff">پیکربندی نشده</span> : <span className="font-bold text-turq">{status.data.sms.provider}</span>}</p></div>
            <div><p className="text-[11px] font-bold text-slate-500">ایمیل</p><p className="mt-1 text-slate-100">{status.data.email.provider === "none" ? <span className="font-bold text-saff">پیکربندی نشده</span> : <span className="font-bold text-turq">{status.data.email.provider}</span>}</p></div>
            <div><p className="text-[11px] font-bold text-slate-500">ارسال کارگر پس‌زمینه / کد ورود</p><p className="mt-1 text-slate-100">{status.data.workerEnabled ? <span className="font-bold text-turq">فعال</span> : <span className="font-bold text-coral">غیرفعال</span>} · OTP: <span dir="ltr">{status.data.otpDelivery}</span> · حداکثر {status.data.maxAttempts} تلاش</p></div>
          </div>
          {(status.data.sms.provider === "none" || status.data.email.provider === "none") && (
            <p className="mt-3 text-xs leading-6 text-slate-500">
              برای فعال‌سازی، متغیرهای SMS_PROVIDER / KAVENEGAR_API_KEY (یا SMS_HTTP_*) و EMAIL_PROVIDER / SMTP_* را در محیط API تنظیم کن. راهنما: docs/notifications.md. کلیدها هرگز از این پنل نمایش داده یا ویرایش نمی‌شوند.
            </p>
          )}
        </Card>
      )}
      <div className="mb-5 flex flex-wrap gap-1.5 rounded-2xl border border-slate-800 bg-ink2/60 p-1.5">
        {[{ id: "log", label: "گزارش ارسال" }, { id: "templates", label: "قالب‌های پیام" }].map((s) => (
          <button key={s.id} onClick={() => setSub(s.id as Sub)} className={`rounded-xl px-4 py-2 text-sm font-bold transition ${sub === s.id ? "bg-turq text-ink" : "text-slate-400 hover:text-slate-100"}`}>{s.label}</button>
        ))}
      </div>
      {sub === "log" ? <DeliveryLog /> : <Templates />}
    </div>
  );
}

function DeliveryLog() {
  const [status, setStatus] = useState("");
  const [channel, setChannel] = useState("");
  const [templateKey, setTemplateKey] = useState("");
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState<ApiNotification | null>(null);
  const { busy, run } = useAdminAction();
  const q = useAdminQuery(() => admin.notifications({ status, channel, templateKey, page, limit: 25 }), [status, channel, templateKey, page]);
  const templates = useAdminQuery(() => admin.notificationTemplates(), []);

  const { toast } = useStore();
  const dispatch = async () => {
    const result = await run(() => admin.dispatchNotifications());
    if (result) {
      toast(`تلاش برای ارسال: ${result.processed} — موفق ${result.sent}، ناموفق ${result.failed}`, result.failed ? "err" : "ok");
      q.reload();
    }
  };
  const resend = async (row: ApiNotification) => {
    const result = await run(() => admin.resendNotification(row.id), "ارسال مجدد انجام شد.");
    if (result) q.reload();
  };

  return (
    <Card
      title="گزارش ارسال"
      action={<button disabled={busy} onClick={dispatch} className="btn-ghost !py-2 text-sm">اجرای دستی صف ارسال</button>}
    >
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Select label="وضعیت" value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={[{ value: "", label: "همهٔ وضعیت‌ها" }, { value: "SENT", label: "ارسال‌شده" }, { value: "PENDING", label: "در انتظار / تلاش مجدد" }, { value: "FAILED", label: "ناموفق" }]} />
        <Select label="کانال" value={channel} onChange={(v) => { setChannel(v); setPage(1); }} options={[{ value: "", label: "پیامک و ایمیل" }, { value: "SMS", label: "پیامک" }, { value: "EMAIL", label: "ایمیل" }]} />
        <Select
          label="قالب"
          value={templateKey}
          onChange={(v) => { setTemplateKey(v); setPage(1); }}
          options={[{ value: "", label: "همهٔ قالب‌ها" }, ...(templates.data?.templates ?? []).map((t) => ({ value: t.key, label: t.key }))]}
        />
      </div>
      {q.data && q.data.byStatus && (
        <div className="mb-3 flex flex-wrap gap-2 text-xs">
          {(["SENT", "PENDING", "FAILED"] as const).map((s) => (
            <span key={s} className="inline-flex items-center gap-2 rounded-xl bg-slate-800/60 px-3 py-1.5"><Pill status={s === "SENT" ? "VERIFIED" : s === "PENDING" ? "PENDING" : "FAILED"} /> <span className="font-bold text-slate-100">{(q.data!.byStatus[s] ?? 0).toLocaleString("fa-IR")}</span></span>
          ))}
        </div>
      )}
      {q.loading ? <Loading /> : q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : q.data && q.data.items.length === 0 ? (
        <EmptyState title="اعلانی ثبت نشده است" hint="پس از اولین ثبت‌نام یا پرداخت، پیام‌ها این‌جا نمایش داده می‌شوند." />
      ) : q.data ? (
        <>
          <Table head={["زمان", "قالب", "گیرنده", "کانال", "وضعیت", "تلاش", "خطا", "عملیات"]}>
            {q.data.items.map((row) => (
              <tr key={row.id} className="align-top transition hover:bg-slate-800/30">
                <Td className="whitespace-nowrap text-xs text-slate-400">{fmtDate(row.createdAt)}</Td>
                <Td><code className="rounded-md bg-slate-800 px-2 py-0.5 text-[11px] font-bold text-turq">{row.templateKey}</code>{row.user && <span className="block text-[11px] text-slate-500">{row.user.name ?? row.user.id}</span>}</Td>
                <Td className="font-mono text-xs text-slate-300" dir="ltr">{row.recipient}</Td>
                <Td>{row.channel === "SMS" ? "پیامک" : <span className="inline-flex items-center gap-1"><IcMail className="h-3.5 w-3.5" />ایمیل</span>}</Td>
                <Td><Pill status={row.status === "SENT" ? "VERIFIED" : row.status} label={row.status === "SENT" ? "ارسال‌شده" : row.status === "PENDING" ? "در انتظار" : "ناموفق"} /></Td>
                <Td className="text-xs text-slate-400">{row.attempts.toLocaleString("fa-IR")} / {row.maxAttempts.toLocaleString("fa-IR")}</Td>
                <Td className="max-w-[220px] text-[11px] text-coral">{row.lastError ?? ""}{row.status === "PENDING" && row.nextAttemptAt ? <span className="block text-slate-500">تلاش بعدی: {fmtDate(row.nextAttemptAt)}</span> : null}</Td>
                <Td>
                  <div className="flex flex-col gap-1">
                    <button onClick={() => setDetail(row)} className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs hover:border-turq hover:text-turq">جزئیات</button>
                    {(row.status === "FAILED" || row.status === "PENDING") && row.body !== null && (
                      <button disabled={busy} onClick={() => resend(row)} className="rounded-lg border border-turq/40 px-2.5 py-1 text-xs text-turq hover:bg-turq/10">ارسال مجدد</button>
                    )}
                  </div>
                </Td>
              </tr>
            ))}
          </Table>
          <div className="mt-4"><Pagination page={q.data} onChange={setPage} /></div>
        </>
      ) : null}

      <Modal open={detail !== null} onClose={() => setDetail(null)} title="جزئیات اعلان" wide>
        {detail && (
          <div className="space-y-3 text-sm">
            <dl className="grid grid-cols-2 gap-2 text-xs">
              <Item label="شناسه" value={detail.id} mono />
              <Item label="قالب" value={detail.templateKey} mono />
              <Item label="گیرنده" value={detail.recipient} mono />
              <Item label="شناسهٔ ارائه‌دهنده" value={detail.providerId ?? "—"} mono />
              <Item label="مرتبط با" value={detail.entityType ? `${detail.entityType} · ${detail.entityId}` : "—"} mono />
              <Item label="زمان ارسال" value={fmtDate(detail.sentAt)} />
            </dl>
            {detail.body === null ? (
              <p className="rounded-xl border border-saff/40 bg-saff/10 p-3 text-xs leading-6 text-saff">محتوای این پیام عمداً ذخیره نشده است (کدهای یک‌بارمصرف هرگز در پایگاه داده نگهداری نمی‌شوند).</p>
            ) : (
              <Field label={detail.channel === "SMS" ? "متن پیامک" : detail.subject ?? "متن ایمیل"}>
                <pre className="whitespace-pre-wrap rounded-xl bg-slate-900 p-3 font-sans text-xs leading-7 text-slate-200" dir="rtl">{detail.body}</pre>
              </Field>
            )}
            {detail.lastError && <Field label="آخرین خطا"><pre className="whitespace-pre-wrap rounded-xl bg-coral/10 p-3 text-xs text-coral" dir="ltr">{detail.lastError}</pre></Field>}
          </div>
        )}
      </Modal>
    </Card>
  );
}

const Item = ({ label, value, mono }: { label: string; value: string; mono?: boolean }) => (
  <div className="rounded-lg bg-slate-800/50 p-2"><dt className="text-[10px] text-slate-500">{label}</dt><dd className={`mt-0.5 break-all text-slate-200 ${mono ? "font-mono text-[11px]" : "text-xs"}`} dir={mono ? "ltr" : undefined}>{value}</dd></div>
);

function Templates() {
  const q = useAdminQuery(() => admin.notificationTemplates(), []);
  const { busy, run } = useAdminAction();
  const { user } = useStore();
  const [editing, setEditing] = useState<ApiNotificationTemplate | null>(null);
  const [testTo, setTestTo] = useState("");
  const [testResult, setTestResult] = useState<string | null>(null);
  const isSuper = user?.apiRole === "SUPERADMIN";

  const toggle = async (row: ApiNotificationTemplate) => {
    const result = await run(() => admin.updateNotificationTemplate(row.key, { enabled: !row.enabled }), row.enabled ? "قالب غیرفعال شد." : "قالب فعال شد.");
    if (result) q.setData((prev) => prev && { templates: prev.templates.map((t) => (t.key === row.key ? result.template : t)) });
  };
  const sendTest = async () => {
    const result = await run(() => admin.notificationTest(testTo.trim()));
    setTestResult(result ? (result.ok ? `ارسال شد (${result.channel} / ${result.provider ?? "?"}) — شناسه: ${result.messageId ?? "—"}` : `ناموفق: ${result.error ?? ""}`) : "ناموفق");
  };

  return (
    <Card title="قالب‌های پیام" desc="متغیرها داخل {{ }} قرار می‌گیرند و فقط متغیرهای هر قالب مجازند. محتوای قالب‌های یک‌بارمصرف (کد ورود) هرگز ذخیره نمی‌شود.">
      {q.loading ? <Loading /> : q.error ? <ErrorState message={q.error} onRetry={q.reload} /> : q.data ? (
        <Table head={["قالب", "کانال", "متغیرها", "ذخیرهٔ متن", "فعال", "عملیات"]}>
          {q.data.templates.map((row) => (
            <tr key={row.key} className="align-top transition hover:bg-slate-800/30">
              <Td><code className="rounded-md bg-slate-800 px-2 py-0.5 text-[11px] font-bold text-turq">{row.key}</code>{row.title && <span className="block text-[11px] text-slate-500">{row.title}</span>}</Td>
              <Td className="text-xs">{row.channel === "SMS" ? "پیامک" : "ایمیل"}</Td>
              <Td className="text-xs text-slate-400" dir="ltr">{row.variables.map((v) => `{{${v}}}`).join(" ") || "—"}</Td>
              <Td className="text-xs text-slate-400">{row.storeBody ? "بله" : <span className="font-bold text-saff">خیر (کد یک‌بارمصرف)</span>}</Td>
              <Td><Toggle checked={row.enabled} onChange={() => toggle(row)} /></Td>
              <Td><button onClick={() => setEditing(row)} className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs hover:border-turq hover:text-turq">ویرایش</button></Td>
            </tr>
          ))}
        </Table>
      ) : null}

      {isSuper && (
        <div className="mt-5 rounded-xl border border-slate-800 p-3">
          <p className="mb-2 text-xs font-bold text-slate-400">پیام آزمایشی از طریق ارائه‌دهندهٔ فعال (فقط سوپرادمین)</p>
          <div className="flex flex-wrap items-center gap-2">
            <input className="inp !w-72 !py-2" dir="ltr" placeholder="09121234567 یا you@example.com" value={testTo} onChange={(e) => setTestTo(e.target.value)} />
            <button disabled={busy || !testTo.trim()} onClick={sendTest} className="btn-turq !py-2 text-sm">ارسال پیام آزمایشی</button>
            {testResult && <span className="text-xs text-slate-300">{testResult}</span>}
          </div>
        </div>
      )}

      <Modal open={editing !== null} onClose={() => setEditing(null)} title={editing ? `ویرایش قالب: ${editing.key}` : ""} wide>
        {editing && (
          <TemplateEditor
            initial={editing}
            busy={busy}
            onClose={() => setEditing(null)}
            onSave={async (body) => {
              const result = await run(() => admin.updateNotificationTemplate(editing.key, body), "قالب ذخیره شد.");
              if (result) {
                q.setData((prev) => prev && { templates: prev.templates.map((t) => (t.key === editing.key ? result.template : t)) });
                setEditing(null);
                return true;
              }
              return false;
            }}
          />
        )}
      </Modal>
    </Card>
  );
}

function TemplateEditor({ initial, busy, onClose, onSave }: { initial: ApiNotificationTemplate; busy: boolean; onClose: () => void; onSave: (body: { title?: string | null; body: string; enabled: boolean }) => Promise<boolean> }) {
  const [title, setTitle] = useState(initial.title ?? "");
  const [body, setBody] = useState(initial.body);
  const [sample, setSample] = useState<Record<string, string>>({});
  const preview = body.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_m, name: string) => sample[name] ?? `{{${name}}}`);
  return (
    <div className="space-y-4 text-sm">
      {initial.channel === "EMAIL" && (
        <Field label="عنوان ایمیل"><input className="inp" value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
      )}
      <Field label="متن قالب" hint={`متغیرهای مجاز: ${initial.variables.join("، ") || "—"}`}>
        <textarea className="inp min-h-[200px] leading-7" value={body} onChange={(e) => setBody(e.target.value)} />
      </Field>
      <details className="rounded-xl border border-slate-800 p-3">
        <summary className="cursor-pointer text-xs font-bold text-slate-400">پیش‌نمایش با نمونه</summary>
        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          {initial.variables.map((v) => (
            <input key={v} className="inp !py-1.5 text-xs" placeholder={v} dir="ltr" value={sample[v] ?? ""} onChange={(e) => setSample((s) => ({ ...s, [v]: e.target.value }))} />
          ))}
        </div>
        <pre className="mt-2 whitespace-pre-wrap rounded-xl bg-slate-900 p-3 text-xs leading-7 text-slate-200">{preview}</pre>
      </details>
      <div className="flex justify-end gap-2">
        <button onClick={onClose} className="btn-ghost !py-2 text-sm">انصراف</button>
        <button disabled={busy || !body.trim()} onClick={async () => { if (await onSave({ title: initial.channel === "EMAIL" ? title : null, body, enabled: initial.enabled })) onClose(); }} className="btn-turq !py-2 text-sm">ذخیره</button>
      </div>
    </div>
  );
}
