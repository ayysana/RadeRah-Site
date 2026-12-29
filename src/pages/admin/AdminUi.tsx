import { useState, type ReactNode } from "react";
import { fa, num } from "../../lib/data";
import { IcChev } from "../../lib/ui";

/* ================= کارت ================= */
export function AdminCard({
  title, action, children, className = "",
}: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={`rounded-xl border border-slate-800 bg-ink2/70 p-5 ${className}`}>
      {(title || action) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          {title && <h2 className="font-display text-xl text-slate-100">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </div>
  );
}

/* ================= وضعیت‌ها ================= */
export function LoadingBlock({ label = "در حال بارگذاری…" }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-slate-800 bg-ink2/50 py-16">
      <span className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-slate-700 border-t-turq" />
      <p className="text-sm font-bold text-slate-400">{label}</p>
    </div>
  );
}

export function ErrorBlock({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="rounded-xl border border-coral/40 bg-coral/5 p-8 text-center">
      <p className="text-sm font-bold text-coral">{message}</p>
      {onRetry && (
        <button onClick={onRetry} className="btn-ghost mt-4 !py-2 text-xs">تلاش دوباره</button>
      )}
    </div>
  );
}

export function EmptyBlock({ message = "موردی یافت نشد." }: { message?: string }) {
  return (
    <p className="rounded-xl border border-dashed border-slate-700 p-10 text-center text-sm text-slate-500">
      {message}
    </p>
  );
}

/* ================= صفحه‌بندی ================= */
export function Pager({
  page, totalPages, total, onChange,
}: { page: number; totalPages: number; total: number; onChange: (page: number) => void }) {
  if (totalPages <= 1) {
    return <p className="mt-4 text-xs text-slate-500">{fa(total)} مورد</p>;
  }
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
      <p className="text-xs text-slate-500">{fa(total)} مورد · صفحهٔ {fa(page)} از {fa(totalPages)}</p>
      <div className="flex items-center gap-2">
        <button
          onClick={() => onChange(page - 1)}
          disabled={page <= 1}
          className="rounded-lg border border-slate-700 p-2 text-slate-300 transition enabled:hover:border-turq enabled:hover:text-turq disabled:opacity-30"
          aria-label="صفحهٔ قبل"
        >
          <IcChev className="h-4 w-4 rotate-90" />
        </button>
        <span className="min-w-12 text-center text-xs font-black text-slate-300">{fa(page)} / {fa(totalPages)}</span>
        <button
          onClick={() => onChange(page + 1)}
          disabled={page >= totalPages}
          className="rounded-lg border border-slate-700 p-2 text-slate-300 transition enabled:hover:border-turq enabled:hover:text-turq disabled:opacity-30"
          aria-label="صفحهٔ بعد"
        >
          <IcChev className="h-4 w-4 -rotate-90" />
        </button>
      </div>
    </div>
  );
}

/* ================= فرم ================= */
export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-bold text-slate-400">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-slate-500">{hint}</span>}
    </label>
  );
}

/* ================= بج ================= */
const TONES: Record<string, string> = {
  ok: "bg-turq/12 text-turq border-turq/30",
  warn: "bg-saff/12 text-saff border-saff/30",
  danger: "bg-coral/12 text-coral border-coral/30",
  muted: "bg-slate-700/40 text-slate-300 border-slate-600",
  info: "bg-sky-500/12 text-sky-300 border-sky-500/30",
};

export function Pill({ tone = "muted", children }: { tone?: keyof typeof TONES; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-black ${TONES[tone] ?? TONES.muted}`}>
      {children}
    </span>
  );
}

/* ================= جست‌وجو ================= */
export function SearchBox({
  value, onChange, placeholder = "جست‌وجو…",
}: { value: string; onChange: (value: string) => void; placeholder?: string }) {
  return (
    <input
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className="inp !w-full !py-2 text-sm sm:!w-64"
    />
  );
}

/* ================= اجرای عملیات با وضعیت مشغول ================= */
export function useAction(onError: (message: string) => void) {
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<void>): Promise<void> => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      onError(err instanceof Error ? err.message : "خطایی پیش آمد؛ دوباره تلاش کن.");
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}

export const fmtDate = (iso: string | null | undefined): string => {
  if (!iso) return "—";
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return "—";
  return new Intl.DateTimeFormat("fa-IR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(ts));
};

export const fmtDateOnly = (iso: string | null | undefined): string => {
  if (!iso) return "—";
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return "—";
  return new Intl.DateTimeFormat("fa-IR", { dateStyle: "medium" }).format(new Date(ts));
};

export const fullName = (u: { firstName?: string | null; lastName?: string | null } | null | undefined): string => {
  if (!u) return "—";
  const name = [u.firstName, u.lastName].filter(Boolean).join(" ").trim();
  return name || "—";
};

export const bytes = (n: number): string => {
  if (n < 1024) return `${fa(n)} بایت`;
  if (n < 1024 * 1024) return `${fa((n / 1024).toFixed(1))} کیلوبایت`;
  return `${fa((n / 1024 / 1024).toFixed(1))} مگابایت`;
};

export { num };
