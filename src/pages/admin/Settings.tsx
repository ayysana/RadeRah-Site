import { useEffect, useState } from "react";
import { admin, type ApiIntegrationStatus, type ApiSetting } from "../../lib/admin";
import { useStore } from "../../lib/store";
import { Card, EmptyState, ErrorState, Field, Loading, PageHead, Toggle, fmtDate, useAdminAction, useAdminQuery } from "./shared";

/* ---------- کارت وضعیت یکپارچه‌ها (GET /admin/integrations) ---------- */
function IntegrationsCard() {
  const q = useAdminQuery(() => admin.integrations(), []);

  const badge = (i: ApiIntegrationStatus) => {
    if (!i.configured) {
      return <span className="rounded-full bg-slate-700/50 px-2.5 py-1 text-[11px] font-black text-slate-300">تنظیم نشده</span>;
    }
    if (i.reachable === true) {
      return <span className="rounded-full bg-turq/15 px-2.5 py-1 text-[11px] font-black text-turq">متصل</span>;
    }
    if (i.reachable === false) {
      return <span className="rounded-full bg-coral/15 px-2.5 py-1 text-[11px] font-black text-coral">قطع</span>;
    }
    return <span className="rounded-full bg-saff/10 px-2.5 py-1 text-[11px] font-black text-saff">پیکربندی‌شده</span>;
  };

  return (
    <Card
      title="وضعیت یکپارچه‌ها"
      desc={`درگاه پرداخت، پیامک، ایمیل، فضای ذخیره‌سازی و SpotPlayer از منظر سرور.${q.data ? ` آخرین بررسی: ${fmtDate(q.data.generatedAt)}` : ""}`}
    >
      {q.loading ? (
        <p className="text-sm text-slate-500">در حال بررسی…</p>
      ) : q.error || !q.data ? (
        <p className="text-sm text-coral">{q.error ?? "وضعیت یکپارچه‌ها در دسترس نیست."} <button onClick={q.reload} className="font-black text-saff hover:underline">تلاش دوباره</button></p>
      ) : (
        <div className="divide-y divide-slate-800/80">
          {q.data.integrations.map((i) => (
            <div key={i.key} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div className="min-w-0">
                <p className="text-sm font-bold text-slate-100">
                  {i.label}
                  <span className="mr-2 font-mono text-[10px] font-normal text-slate-500" dir="ltr">{i.mode}</span>
                </p>
                <p className="mt-0.5 text-xs leading-6 text-slate-500">{i.detail}</p>
              </div>
              {badge(i)}
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

export default function Settings() {
  const { user } = useStore();
  const q = useAdminQuery(() => admin.settings(), []);
  const { busy, run } = useAdminAction();
  const [drafts, setDrafts] = useState<Record<string, string | number | boolean>>({});

  useEffect(() => {
    if (q.data) {
      const next: Record<string, string | number | boolean> = {};
      for (const s of q.data.settings) next[s.key] = s.value;
      setDrafts(next);
    }
  }, [q.data]);

  const save = async (s: ApiSetting) => {
    const raw = drafts[s.key];
    const value = s.type === "integer" ? Number(String(raw).replace(/[^\d-]/g, "")) : raw;
    const result = await run(() => admin.setSetting(s.key, value as string | number | boolean), "تنظیمات ذخیره شد.");
    if (result) q.setData((prev) => prev && { settings: prev.settings.map((x) => (x.key === s.key ? result.setting : x)) });
  };
  const reset = async (s: ApiSetting) => {
    const result = await run(() => admin.resetSetting(s.key), "به مقدار پیش‌فرض برگشت.");
    if (result) {
      q.setData((prev) => prev && { settings: prev.settings.map((x) => (x.key === s.key ? result.setting : x)) });
      setDrafts((d) => ({ ...d, [s.key]: result.setting.value }));
    }
  };

  if (q.loading) return <Loading />;
  if (q.error || !q.data) return <ErrorState message={q.error ?? "تنظیمات در دسترس نیست."} onRetry={q.reload} />;

  const groups: Array<{ title: string; desc: string; keys: string[] }> = [
    { title: "اطلاعات تماس سایت", desc: "در صفحهٔ تماس با ما و پاورقی نمایش داده می‌شود.", keys: ["site.supportPhone", "site.supportEmail", "site.supportHours", "site.address"] },
    { title: "ثبت‌نام", desc: "قواعد پیش‌فرض ثبت‌نام دانشجوها در دوره‌ها.", keys: ["enrollment.defaultExpiryDays", "enrollment.allowFreeSelfEnrollment"] },
    { title: "پلتفرم", desc: "تنظیمات حساس — فقط سوپرادمین.", keys: ["platform.maintenanceMode"] },
  ];

  return (
    <div>
      <PageHead title="تنظیمات سیستم" desc="تنظیمات عملیاتی سایت. کلیدها و اعتبارنامه‌ها (درگاه، پیامک، اسپات‌پلیر، ایمیل) فقط از طریق متغیرهای محیطی سرور تعیین می‌شوند و در این‌جا نمایش داده نمی‌شوند." />
      <div className="space-y-5">
        <IntegrationsCard />
        {groups.map((group) => {
          const items = group.keys.map((k) => q.data!.settings.find((s) => s.key === k)).filter((s): s is ApiSetting => Boolean(s));
          if (items.length === 0) return null;
          return (
            <Card key={group.title} title={group.title} desc={group.desc}>
              <div className="divide-y divide-slate-800/80">
                {items.map((s) => {
                  const locked = s.superadminOnly && user?.apiRole !== "SUPERADMIN";
                  const dirty = String(drafts[s.key] ?? "") !== String(s.value);
                  return (
                    <div key={s.key} className="grid gap-3 py-4 md:grid-cols-[1fr_1fr_auto] md:items-center">
                      <div>
                        <p className="text-sm font-bold text-slate-100">{s.label}</p>
                        <p className="mt-1 text-xs leading-6 text-slate-500">{s.description}</p>
                        <p className="mt-1 font-mono text-[10px] text-slate-600" dir="ltr">{s.key}{s.updatedAt ? ` · آخرین تغییر: ${fmtDate(s.updatedAt)}${s.updatedBy?.name ? ` توسط ${s.updatedBy.name}` : ""}` : ""}</p>
                      </div>
                      <div>
                        {locked ? (
                          <p className="rounded-lg bg-slate-800/60 px-3 py-2 text-xs text-slate-400">فقط سوپرادمین می‌تواند این تنظیم را تغییر دهد.</p>
                        ) : s.type === "boolean" ? (
                          <Toggle checked={Boolean(drafts[s.key] ?? s.value)} onChange={(v) => setDrafts((d) => ({ ...d, [s.key]: v }))} label={drafts[s.key] ?? s.value ? "روشن" : "خاموش"} />
                        ) : s.type === "integer" ? (
                          <input className="inp !w-40" inputMode="numeric" value={String(drafts[s.key] ?? s.value ?? "")} onChange={(e) => setDrafts((d) => ({ ...d, [s.key]: e.target.value }))} />
                        ) : (
                          <input className="inp" dir={s.type === "email" ? "ltr" : undefined} type={s.type === "email" ? "email" : "text"} value={String(drafts[s.key] ?? s.value ?? "")} onChange={(e) => setDrafts((d) => ({ ...d, [s.key]: e.target.value }))} />
                        )}
                      </div>
                      <div className="flex gap-2 md:justify-end">
                        {!s.isDefault && (
                          <button disabled={busy || locked} onClick={() => reset(s)} className="btn-ghost !py-1.5 text-xs">پیش‌فرض</button>
                        )}
                        <button disabled={busy || locked || !dirty} onClick={() => save(s)} className="btn-turq !py-1.5 text-xs">ذخیره</button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          );
        })}
        {q.data.settings.length === 0 && <EmptyState title="تنظیماتی تعریف نشده است" />}
      </div>
    </div>
  );
}
