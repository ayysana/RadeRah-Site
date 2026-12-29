import { useState } from "react";
import { fa } from "../../lib/data";
import { useAsync } from "../../lib/hooks";
import {
  NOTIFICATION_CHANNEL_LABELS,
  NOTIFICATION_STATUS_LABELS,
  NOTIFICATION_STATUS_TONES,
  OTP_DELIVERY_LABELS,
  notificationsApi,
  type AdminNotification,
  type NotificationChannel,
  type NotificationTemplate,
} from "../../lib/notifications";
import { useStore } from "../../lib/store";
import { IcEdit, IcMail, IcMsg, IcSend, IcShield, Modal } from "../../lib/ui";
import {
  AdminCard, EmptyBlock, ErrorBlock, Field, LoadingBlock, Pager, Pill,
  SearchBox, fmtDate, fullName, useAction,
} from "./AdminUi";

const CHANNELS: NotificationChannel[] = ["SMS", "EMAIL"];
const STATUSES = ["QUEUED", "SENT", "FAILED", "RETRYING"] as const;

interface TemplateDraft {
  key: string;
  channel: NotificationChannel;
  subject: string;
  body: string;
  description: string;
  isActive: boolean;
}

export default function NotificationsTab() {
  const { toast } = useStore();
  const [tick, setTick] = useState(0);
  const [page, setPage] = useState(1);
  const [channel, setChannel] = useState("");
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [draft, setDraft] = useState<TemplateDraft | null>(null);
  const [testOpen, setTestOpen] = useState(false);
  const [testChannel, setTestChannel] = useState<NotificationChannel>("SMS");
  const [testRecipient, setTestRecipient] = useState("");
  const [testTemplate, setTestTemplate] = useState("");
  const { busy, run } = useAction((m) => toast(m, "err"));

  const statusInfo = useAsync(() => notificationsApi.status(), [tick]);
  const templates = useAsync(() => notificationsApi.templates(), [tick]);
  const list = useAsync(
    () =>
      notificationsApi.list({
        page,
        limit: 15,
        channel: channel || undefined,
        status: status || undefined,
        search: search || undefined,
      }),
    [page, channel, status, search, tick],
  );

  const openEdit = (t: NotificationTemplate) => {
    setDraft({
      key: t.key,
      channel: t.channel,
      subject: t.subject ?? "",
      body: t.body,
      description: t.description ?? "",
      isActive: t.isActive,
    });
  };

  const saveTemplate = () => {
    if (!draft) return;
    if (!draft.body.trim()) {
      toast("متن قالب نمی‌تواند خالی باشد.", "err");
      return;
    }
    void run(async () => {
      await notificationsApi.updateTemplate(draft.key, {
        ...(draft.channel === "EMAIL" ? { subject: draft.subject.trim() } : {}),
        body: draft.body.trim(),
        description: draft.description.trim(),
        isActive: draft.isActive,
      });
      toast("قالب اعلان ذخیره شد.");
      setDraft(null);
      setTick((t) => t + 1);
    });
  };

  const sendTest = () => {
    if (!testRecipient.trim()) {
      toast("گیرنده را وارد کن.", "err");
      return;
    }
    void run(async () => {
      const result = await notificationsApi.test({
        channel: testChannel,
        recipient: testRecipient.trim(),
        ...(testTemplate ? { templateKey: testTemplate } : {}),
      });
      toast(
        result.status === "SENT"
          ? "پیام آزمایشی با موفقیت ارسال شد."
          : "پیام آزمایشی ارسال نشد؛ جزئیات خطا در گزارش اعلان‌هاست.",
        result.status === "SENT" ? "info" : "err",
      );
      setTestOpen(false);
      setTestRecipient("");
      setTick((t) => t + 1);
    });
  };

  const retry = (n: AdminNotification) => {
    void run(async () => {
      await notificationsApi.retry(n.id);
      toast("تلاش مجدد انجام شد.", "info");
      setTick((t) => t + 1);
    });
  };

  const resend = (n: AdminNotification) => {
    if (!window.confirm("این اعلان دوباره برای گیرنده ارسال شود؟")) return;
    void run(async () => {
      await notificationsApi.resend(n.id);
      toast("اعلان دوباره ارسال شد.");
      setTick((t) => t + 1);
    });
  };

  const st = statusInfo.data;
  const smsReady = st?.sms.configured ?? false;
  const emailReady = st?.email.configured ?? false;

  return (
    <div className="space-y-4">
      <AdminCard
        title={<span className="flex items-center gap-2"><IcShield className="h-5 w-5 text-turq" /> وضعیت سامانهٔ اعلان‌ها</span>}
        action={
          <button onClick={() => setTestOpen(true)} className="btn-saff !py-2 text-sm">
            <IcSend className="h-4 w-4" /> ارسال آزمایشی
          </button>
        }
      >
        {statusInfo.loading && <LoadingBlock />}
        {statusInfo.error && <ErrorBlock message={statusInfo.error} onRetry={statusInfo.reload} />}
        {st && (
          <>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-lg bg-ink p-3">
                <p className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500">
                  <IcMsg className="h-4 w-4" /> پیامک
                </p>
                <div className="mt-1 flex items-center gap-2">
                  <Pill tone={smsReady ? "ok" : "warn"}>{smsReady ? "آماده" : "پیکربندی نشده"}</Pill>
                  <span className="font-mono text-[11px] text-slate-400" dir="ltr">{st.sms.provider}</span>
                </div>
              </div>
              <div className="rounded-lg bg-ink p-3">
                <p className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500">
                  <IcMail className="h-4 w-4" /> ایمیل
                </p>
                <div className="mt-1 flex items-center gap-2">
                  <Pill tone={emailReady ? "ok" : "warn"}>{emailReady ? "آماده" : "پیکربندی نشده"}</Pill>
                  <span className="font-mono text-[11px] text-slate-400" dir="ltr">{st.email.provider}</span>
                </div>
              </div>
              <div className="rounded-lg bg-ink p-3">
                <p className="text-[11px] font-bold text-slate-500">تحویل کد ورود (OTP)</p>
                <p className="mt-1 text-sm font-black text-slate-200">
                  {OTP_DELIVERY_LABELS[st.otpDelivery] ?? st.otpDelivery}
                </p>
              </div>
              <div className="rounded-lg bg-ink p-3">
                <p className="text-[11px] font-bold text-slate-500">سیاست تلاش مجدد</p>
                <p className="mt-1 text-sm font-black text-slate-200">
                  {fa(st.maxAttempts)} تلاش · {st.autoRetry ? "خودکار" : "دستی"}
                </p>
              </div>
            </div>
            {(!smsReady || !emailReady) && (
              <p className="mt-3 rounded-lg border border-saff/40 bg-saff/5 p-3 text-xs leading-6 text-saff">
                برای فعال‌سازی ارسال واقعی، متغیرهای <span dir="ltr">SMS_PROVIDER</span> (کاوه‌نگار) و{" "}
                <span dir="ltr">EMAIL_PROVIDER</span> (SMTP) را در محیط سرور تنظیم کن. تا آن زمان اعلان‌ها
                ثبت می‌شوند اما ارسال نمی‌شوند و وضعیت «تلاش مجدد/ناموفق» می‌گیرند.
              </p>
            )}
          </>
        )}
      </AdminCard>

      <AdminCard title={`قالب‌های اعلان${templates.data ? ` (${fa(templates.data.length)})` : ""}`}>
        {templates.loading && <LoadingBlock />}
        {templates.error && <ErrorBlock message={templates.error} onRetry={templates.reload} />}
        {templates.data && templates.data.length === 0 && <EmptyBlock message="قالبی ثبت نشده است." />}
        {templates.data && templates.data.length > 0 && (
          <div className="space-y-2">
            {templates.data.map((t) => (
              <div key={t.key} className="flex flex-wrap items-start gap-3 rounded-lg bg-ink p-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-black text-slate-100" dir="ltr">{t.key}</span>
                    <Pill tone={t.channel === "SMS" ? "info" : "muted"}>
                      {NOTIFICATION_CHANNEL_LABELS[t.channel]}
                    </Pill>
                    <Pill tone={t.isActive ? "ok" : "warn"}>{t.isActive ? "فعال" : "غیرفعال"}</Pill>
                  </div>
                  {t.description && <p className="mt-1 text-[11px] text-slate-500">{t.description}</p>}
                  {t.subject && (
                    <p className="mt-1 text-xs font-bold text-slate-300">موضوع: {t.subject}</p>
                  )}
                  <p className="mt-1 line-clamp-2 text-xs leading-6 text-slate-400">{t.body}</p>
                </div>
                <button
                  onClick={() => openEdit(t)}
                  className="rounded-lg border border-slate-700 p-2 text-slate-400 transition hover:border-turq hover:text-turq"
                  title="ویرایش قالب"
                >
                  <IcEdit className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </AdminCard>

      <AdminCard
        title={`گزارش ارسال اعلان‌ها${list.data ? ` (${fa(list.data.total)})` : ""}`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <SearchBox value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="گیرنده یا قالب…" />
            <select value={channel} onChange={(e) => { setChannel(e.target.value); setPage(1); }} className="inp !w-auto !py-2 text-sm">
              <option value="">همهٔ کانال‌ها</option>
              {CHANNELS.map((c) => <option key={c} value={c}>{NOTIFICATION_CHANNEL_LABELS[c]}</option>)}
            </select>
            <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="inp !w-auto !py-2 text-sm">
              <option value="">همهٔ وضعیت‌ها</option>
              {STATUSES.map((s) => <option key={s} value={s}>{NOTIFICATION_STATUS_LABELS[s]}</option>)}
            </select>
          </div>
        }
      >
        {list.loading && <LoadingBlock />}
        {list.error && <ErrorBlock message={list.error} onRetry={list.reload} />}
        {list.data && list.data.items.length === 0 && <EmptyBlock message="اعلانی ثبت نشده است." />}
        {list.data && list.data.items.length > 0 && (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] text-sm">
                <thead>
                  <tr className="border-b border-slate-800 text-right text-xs text-slate-500">
                    <th className="p-3 font-bold">گیرنده</th>
                    <th className="p-3 font-bold">قالب</th>
                    <th className="p-3 font-bold">کانال</th>
                    <th className="p-3 font-bold">وضعیت</th>
                    <th className="p-3 font-bold">زمان</th>
                    <th className="p-3 font-bold">عملیات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {list.data.items.map((n) => (
                    <tr key={n.id} className="transition hover:bg-ink">
                      <td className="p-3">
                        <p className="font-mono text-xs font-bold text-slate-200" dir="ltr">{n.recipient}</p>
                        <p className="text-[11px] text-slate-500">{n.user ? fullName(n.user) : "—"}</p>
                      </td>
                      <td className="p-3">
                        <span className="font-mono text-[11px] font-bold text-slate-300" dir="ltr">{n.templateKey}</span>
                        <p className="mt-0.5 line-clamp-1 max-w-64 text-[11px] text-slate-500" title={n.body}>{n.body}</p>
                      </td>
                      <td className="p-3">
                        <Pill tone={n.channel === "SMS" ? "info" : "muted"}>
                          {NOTIFICATION_CHANNEL_LABELS[n.channel]}
                        </Pill>
                      </td>
                      <td className="p-3">
                        <Pill tone={NOTIFICATION_STATUS_TONES[n.status]}>
                          {NOTIFICATION_STATUS_LABELS[n.status]}
                        </Pill>
                        <p className="mt-1 text-[10px] text-slate-500">
                          تلاش {fa(n.attempts)} از {fa(n.maxAttempts)}
                        </p>
                        {n.lastError && (
                          <p className="mt-1 max-w-52 truncate text-[10px] text-coral" title={n.lastError} dir="ltr">
                            {n.lastError}
                          </p>
                        )}
                      </td>
                      <td className="p-3 text-xs text-slate-500">
                        {n.sentAt ? `ارسال: ${fmtDate(n.sentAt)}` : fmtDate(n.createdAt)}
                      </td>
                      <td className="p-3">
                        <div className="flex gap-1.5">
                          {n.status !== "SENT" && (
                            <button
                              disabled={busy}
                              onClick={() => retry(n)}
                              className="rounded-lg border border-slate-700 px-2 py-1 text-[11px] font-bold text-slate-300 transition hover:border-turq hover:text-turq disabled:opacity-40"
                            >
                              تلاش مجدد
                            </button>
                          )}
                          <button
                            disabled={busy}
                            onClick={() => resend(n)}
                            className="rounded-lg border border-slate-700 px-2 py-1 text-[11px] font-bold text-slate-300 transition hover:border-saff hover:text-saff disabled:opacity-40"
                          >
                            ارسال دوباره
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager page={list.data.page} totalPages={list.data.totalPages} total={list.data.total} onChange={setPage} />
          </>
        )}
      </AdminCard>

      <Modal open={!!draft} onClose={() => setDraft(null)} title={`ویرایش قالب «${draft?.key ?? ""}»`} wide>
        {draft && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <Pill tone={draft.channel === "SMS" ? "info" : "muted"}>
                {NOTIFICATION_CHANNEL_LABELS[draft.channel]}
              </Pill>
              <span>متغیرها را با <span dir="ltr">{"{{name}}"}</span> بنویس؛ مانند <span dir="ltr">{"{{course}}"}</span>، <span dir="ltr">{"{{amount}}"}</span>، <span dir="ltr">{"{{orderNumber}}"}</span>.</span>
            </div>
            {draft.channel === "EMAIL" && (
              <Field label="موضوع ایمیل">
                <input
                  value={draft.subject}
                  onChange={(e) => setDraft({ ...draft, subject: e.target.value })}
                  className="inp"
                />
              </Field>
            )}
            <Field label="متن پیام">
              <textarea
                value={draft.body}
                onChange={(e) => setDraft({ ...draft, body: e.target.value })}
                rows={5}
                className="inp resize-y leading-7"
              />
            </Field>
            <Field label="توضیح (فقط برای پنل مدیریت)">
              <input
                value={draft.description}
                onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                className="inp"
              />
            </Field>
            <label className="flex cursor-pointer items-center gap-2 text-sm font-bold text-slate-300">
              <input
                type="checkbox"
                checked={draft.isActive}
                onChange={(e) => setDraft({ ...draft, isActive: e.target.checked })}
                className="h-4 w-4 accent-turq"
              />
              این قالب فعال باشد
            </label>
            <button disabled={busy} onClick={saveTemplate} className="btn-saff w-full justify-center disabled:opacity-40">
              ذخیرهٔ قالب
            </button>
          </div>
        )}
      </Modal>

      <Modal open={testOpen} onClose={() => setTestOpen(false)} title="ارسال پیام آزمایشی">
        <div className="space-y-4">
          <Field label="کانال">
            <select
              value={testChannel}
              onChange={(e) => setTestChannel(e.target.value as NotificationChannel)}
              className="inp"
            >
              {CHANNELS.map((c) => <option key={c} value={c}>{NOTIFICATION_CHANNEL_LABELS[c]}</option>)}
            </select>
          </Field>
          <Field
            label="گیرنده"
            hint={testChannel === "SMS" ? "شمارهٔ موبایل، مانند 09123456789" : "نشانی ایمیل"}
          >
            <input
              value={testRecipient}
              onChange={(e) => setTestRecipient(e.target.value)}
              className="inp"
              dir="ltr"
              placeholder={testChannel === "SMS" ? "09123456789" : "you@example.com"}
            />
          </Field>
          <Field label="قالب (اختیاری)" hint="اگر خالی باشد، یک پیام آزمایشی ساده ارسال می‌شود.">
            <select value={testTemplate} onChange={(e) => setTestTemplate(e.target.value)} className="inp">
              <option value="">پیام آزمایشی ساده</option>
              {(templates.data ?? [])
                .filter((t) => t.channel === testChannel)
                .map((t) => <option key={t.key} value={t.key}>{t.key}</option>)}
            </select>
          </Field>
          <button disabled={busy} onClick={sendTest} className="btn-saff w-full justify-center disabled:opacity-40">
            <IcSend className="h-4 w-4" /> ارسال
          </button>
        </div>
      </Modal>
    </div>
  );
}
