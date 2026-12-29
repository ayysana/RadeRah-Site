/* اشتراکی‌های پنل مدیریت — جدول، حالت‌ها، صفحه‌بندی، فرم‌ها */
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useStore } from "../../lib/store";
import { fa, jDate, jTime, money, num } from "../../lib/data";
import { IcSearch, IcX } from "../../lib/ui";
import type { Paginated } from "../../lib/platform";

/* ----------------------------- قالب‌بندی ----------------------------- */

export const fmtDate = (iso: string | null | undefined): string =>
  iso ? `${jDate(new Date(iso).getTime())} — ${jTime(new Date(iso).getTime())}` : "—";
export const fmtDay = (iso: string | null | undefined): string =>
  iso ? jDate(new Date(iso).getTime()) : "—";
export const fmtMoney = (n: number | null | undefined): string => (n === null || n === undefined ? "—" : money(n));
export const fmtNum = (n: number | null | undefined): string => num(n ?? 0);
export const fmtBytes = (bytes: number): string => {
  if (bytes < 1024) return `${fa(bytes)} بایت`;
  if (bytes < 1048576) return `${fa(Math.round(bytes / 1024))} کیلوبایت`;
  return `${fa(Math.round(bytes / 1048576))} مگابایت`;
};

export const ROLE_FA: Record<string, string> = {
  STUDENT: "دانشجو",
  EDITOR: "ویراستار",
  ADMIN: "مدیر",
  SUPERADMIN: "سوپرادمین",
};
export const FIELD_FA: Record<string, string> = { EXP: "تجربی", MATH: "ریاضی", HUM: "انسانی" };
export const STATUS_FA: Record<string, string> = {
  DRAFT: "پیش‌نویس",
  PUBLISHED: "منتشرشده",
  ARCHIVED: "بایگانی",
  ACTIVE: "فعال",
  EXPIRED: "منقضی",
  REVOKED: "لغوشده",
  FAILED: "ناموفق",
  DISABLED: "مسدود",
  PENDING: "در انتظار",
  PAID: "پرداخت‌شده",
  CANCELED: "لغوشده",
  REFUNDED: "بازگشت‌خورده",
  INITIATED: "آغازشده",
  VERIFIED: "تأییدشده",
  NEW: "جدید",
  READ: "در حال پیگیری",
  ANSWERED: "پاسخ داده شد",
};

const PILL: Record<string, string> = {
  green: "bg-turq/15 text-turq border-turq/40",
  amber: "bg-saff/15 text-saff border-saff/40",
  red: "bg-coral/15 text-coral border-coral/40",
  gray: "bg-slate-700/50 text-slate-300 border-slate-600",
  blue: "bg-sky-500/15 text-sky-300 border-sky-500/40",
};
const PILL_FOR: Record<string, string> = {
  DRAFT: "gray", PUBLISHED: "green", ARCHIVED: "gray",
  ACTIVE: "green", EXPIRED: "amber", REVOKED: "red", FAILED: "red", DISABLED: "red",
  PENDING: "amber", PAID: "green", CANCELED: "gray", REFUNDED: "red",
  INITIATED: "amber", VERIFIED: "green",
  NEW: "amber", READ: "blue", ANSWERED: "green",
  STUDENT: "blue", EDITOR: "blue", ADMIN: "amber", SUPERADMIN: "red",
};

export const Pill = ({ status, label }: { status: string; label?: string }) => (
  <span className={`inline-flex whitespace-nowrap items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${PILL[PILL_FOR[status] ?? "gray"]}`}>
    {label ?? STATUS_FA[status] ?? status}
  </span>
);

/* ----------------------------- حالت‌ها ----------------------------- */

export const Loading = ({ label = "در حال بارگذاری…" }: { label?: string }) => (
  <div className="flex flex-col items-center justify-center gap-3 py-16">
    <span className="inline-block h-9 w-9 animate-spin rounded-full border-4 border-slate-700 border-t-turq" />
    <p className="text-xs font-bold text-slate-400">{label}</p>
  </div>
);

export const ErrorState = ({ message, onRetry }: { message: string; onRetry?: () => void }) => (
  <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-coral/30 bg-coral/5 py-12 text-center">
    <p className="max-w-md text-sm leading-7 text-slate-200">{message}</p>
    {onRetry && (
      <button onClick={onRetry} className="btn-ghost !py-2 text-sm">تلاش دوباره</button>
    )}
  </div>
);

export const EmptyState = ({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) => (
  <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-slate-700 py-12 text-center">
    <p className="font-display text-lg text-slate-300">{title}</p>
    {hint && <p className="max-w-md text-sm leading-7 text-slate-500">{hint}</p>}
    {action}
  </div>
);

/* ----------------------------- بارگذاری داده ----------------------------- */

export interface AdminQuery<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
  reload: () => void;
  setData: (value: T | null | ((prev: T | null) => T | null)) => void;
}

/** فراخوانی API پنل با حالت بارگذاری/خطا و بارگذاری مجدد */
export function useAdminQuery<T>(loader: () => Promise<T>, deps: unknown[]): AdminQuery<T> {
  const [data, setDataRaw] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((v) => v + 1), []);
  const setData = useCallback((value: T | null | ((prev: T | null) => T | null)) => {
    setDataRaw((prev) => (typeof value === "function" ? (value as (p: T | null) => T | null)(prev) : value));
  }, []);
  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    loader()
      .then((result) => { if (alive) { setDataRaw(result); setLoading(false); } })
      .catch((err: unknown) => {
        if (!alive) return;
        setError(err instanceof Error ? err.message : "خطایی پیش آمد؛ دوباره تلاش کن.");
        setLoading(false);
      });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  return { data, loading, error, reload, setData };
}

/** اجرای یک عملیات نوشتنی با toast و وضعیت مشغول */
export function useAdminAction() {
  const { toast } = useStore();
  const [busy, setBusy] = useState(false);
  const run = useCallback(async <T,>(fn: () => Promise<T>, successMessage?: string): Promise<T | undefined> => {
    setBusy(true);
    try {
      const result = await fn();
      if (successMessage) toast(successMessage, "ok");
      return result;
    } catch (err: unknown) {
      toast(err instanceof Error ? err.message : "عملیات انجام نشد.", "err");
      return undefined;
    } finally {
      setBusy(false);
    }
  }, [toast]);
  return { busy, run };
}

/* ----------------------------- کنترل‌ها ----------------------------- */

export const SearchInput = ({ value, onChange, placeholder = "جستجو…" }: { value: string; onChange: (v: string) => void; placeholder?: string }) => (
  <div className="relative w-full sm:max-w-xs">
    <IcSearch className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
    <input
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className="inp !pr-9"
      aria-label={placeholder}
    />
    {value && (
      <button onClick={() => onChange("")} className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200" aria-label="پاک کردن">
        <IcX className="h-4 w-4" />
      </button>
    )}
  </div>
);

export const Select = ({ value, onChange, options, label }: { value: string; onChange: (v: string) => void; options: Array<{ value: string; label: string }>; label?: string }) => (
  <select value={value} onChange={(e) => onChange(e.target.value)} className="inp !w-auto !py-2" aria-label={label}>
    {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
  </select>
);

export const Field = ({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) => (
  <label className="block">
    <span className="mb-1.5 block text-xs font-bold text-slate-400">{label}</span>
    {children}
    {hint && <span className="mt-1 block text-[11px] text-slate-500">{hint}</span>}
  </label>
);

export const Toggle = ({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className={`inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1 text-xs font-bold transition ${checked ? "border-turq/50 bg-turq/15 text-turq" : "border-slate-600 bg-slate-800/60 text-slate-400"}`}
  >
    <span className={`h-2.5 w-2.5 rounded-full ${checked ? "bg-turq" : "bg-slate-500"}`} />
    {label ?? (checked ? "روشن" : "خاموش")}
  </button>
);

/* ----------------------------- صفحه‌بندی ----------------------------- */

export function Pagination<T>({ page, onChange }: { page: Paginated<T> | null; onChange: (page: number) => void }) {
  if (!page || page.totalPages <= 1) return null;
  const pages = Array.from({ length: page.totalPages }, (_, i) => i + 1);
  const window = pages.filter((p) => Math.abs(p - page.page) <= 2 || p === 1 || p === page.totalPages);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-4 text-xs text-slate-400">
      <span>{fa(page.total)} مورد — صفحهٔ {fa(page.page)} از {fa(page.totalPages)}</span>
      <div className="flex items-center gap-1">
        <button disabled={page.page <= 1} onClick={() => onChange(page.page - 1)} className="rounded-lg border border-slate-700 px-3 py-1.5 disabled:opacity-30 hover:border-turq">قبلی</button>
        {window.map((p, i) => (
          <span key={p} className="flex items-center gap-1">
            {i > 0 && window[i - 1] !== p - 1 && <span className="px-1 text-slate-600">…</span>}
            <button
              onClick={() => onChange(p)}
              className={`min-w-[2rem] rounded-lg px-2 py-1.5 font-bold ${p === page.page ? "bg-turq text-ink" : "border border-slate-700 hover:border-turq"}`}
            >{fa(p)}</button>
          </span>
        ))}
        <button disabled={page.page >= page.totalPages} onClick={() => onChange(page.page + 1)} className="rounded-lg border border-slate-700 px-3 py-1.5 disabled:opacity-30 hover:border-turq">بعدی</button>
      </div>
    </div>
  );
}

/* ----------------------------- جدول ----------------------------- */

export const Table = ({ head, children }: { head: string[]; children: ReactNode }) => (
  <div className="overflow-x-auto rounded-2xl border border-slate-800">
    <table className="w-full min-w-[720px] text-sm">
      <thead className="bg-slate-800/60 text-right text-[11px] font-bold uppercase tracking-wide text-slate-400">
        <tr>{head.map((h) => <th key={h} className="px-4 py-3">{h}</th>)}</tr>
      </thead>
      <tbody className="divide-y divide-slate-800/80">{children}</tbody>
    </table>
  </div>
);

export const Td = ({ children, className = "", dir }: { children?: ReactNode; className?: string; dir?: "rtl" | "ltr" }) => (
  <td className={`px-4 py-3 align-middle ${className}`} {...(dir ? { dir } : {})}>{children}</td>
);

export const Card = ({ title, desc, action, children, className = "" }: { title?: string; desc?: string; action?: ReactNode; children: ReactNode; className?: string }) => (
  <section className={`rounded-2xl border border-slate-800 bg-ink2/70 p-5 ${className}`}>
    {(title || action) && (
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          {title && <h3 className="font-display text-lg text-slate-100">{title}</h3>}
          {desc && <p className="mt-1 text-xs leading-6 text-slate-500">{desc}</p>}
        </div>
        {action}
      </header>
    )}
    {children}
  </section>
);

export const StatCard = ({ label, value, sub, tone = "turq" }: { label: string; value: string; sub?: string; tone?: "turq" | "saff" | "coral" | "sky" }) => {
  const toneClass = { turq: "text-turq", saff: "text-saff", coral: "text-coral", sky: "text-sky-300" }[tone];
  return (
    <div className="rounded-2xl border border-slate-800 bg-ink2/70 p-5">
      <p className="text-xs font-bold text-slate-400">{label}</p>
      <p className={`mt-2 font-display text-3xl ${toneClass}`}>{value}</p>
      {sub && <p className="mt-1 text-[11px] text-slate-500">{sub}</p>}
    </div>
  );
};

export const PageHead = ({ title, desc, action }: { title: string; desc?: string; action?: ReactNode }) => (
  <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
    <div>
      <h2 className="font-display text-2xl text-slate-50 sm:text-3xl">{title}</h2>
      {desc && <p className="mt-1 text-sm leading-7 text-slate-500">{desc}</p>}
    </div>
    {action}
  </div>
);

/** پیام خطای اعتبارسنجی کلاس‌های Nest (آرایه‌ای از رشته‌ها یا رشته) */
export const formError = (err: unknown): string => {
  if (err && typeof err === "object" && "message" in err) {
    const m = (err as { message: unknown }).message;
    if (Array.isArray(m)) return m.map((x) => (typeof x === "string" ? x : String(x))).join("؛ ");
    if (typeof m === "string") return m;
  }
  return err instanceof Error ? err.message : "خطایی پیش آمد.";
};
