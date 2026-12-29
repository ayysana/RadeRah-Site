import { useEffect, useRef, useState, type ReactNode } from "react";
import { fa, type FieldId } from "./data";

/* ================= آیکون‌های SVG ================= */
type IP = { className?: string };
const S = ({ className = "w-5 h-5", children, filled = false }: IP & { children: ReactNode; filled?: boolean }) => (
  <svg
    viewBox="0 0 24 24"
    fill={filled ? "currentColor" : "none"}
    stroke={filled ? "none" : "currentColor"}
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    {children}
  </svg>
);

export const IcLogo = ({ className = "w-9 h-9" }: IP) => (
  <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
    <rect width="40" height="40" rx="10" fill="#0E2130" />
    <path d="M9 31c9 0 5-11 12-12.5S31 14 31 9" stroke="#2CC9BC" strokeWidth="3.4" fill="none" strokeLinecap="round" strokeDasharray="1 6" />
    <circle cx="31" cy="9" r="4" fill="#F2A93B" />
    <circle cx="9" cy="31" r="2.6" fill="#2CC9BC" />
  </svg>
);
export const IcStar = ({ className = "w-4 h-4", off = false }: IP & { off?: boolean }) => (
  <svg viewBox="0 0 24 24" className={className} fill={off ? "none" : "currentColor"} stroke="currentColor" strokeWidth={off ? 1.6 : 0} aria-hidden="true">
    <path d="M12 2.6l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.5l-5.9 3.1 1.2-6.5-4.8-4.6 6.6-.9z" />
  </svg>
);
export const IcClock = (p: IP) => <S {...p}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.2 2" /></S>;
export const IcCalendar = (p: IP) => <S {...p}><rect x="3.5" y="5" width="17" height="16" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></S>;
export const IcUsers = (p: IP) => <S {...p}><circle cx="9" cy="8.5" r="3.5" /><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5" /><path d="M16 5.6a3.5 3.5 0 010 5.9M21.5 20c-.5-2.6-1.9-4.4-4-5.1" /></S>;
export const IcWallet = (p: IP) => <S {...p}><path d="M3 7.5A2.5 2.5 0 015.5 5h12A2.5 2.5 0 0120 7.5v9a2.5 2.5 0 01-2.5 2.5h-12A2.5 2.5 0 013 16.5z" /><path d="M15 12h5.5v3H15a1.5 1.5 0 010-3z" /></S>;
export const IcPlay = (p: IP) => <S {...p} filled><path d="M8 5.5v13l11-6.5z" /></S>;
export const IcBook = (p: IP) => <S {...p}><path d="M4 5.5A2.5 2.5 0 016.5 3H20v15.5H6.5A2.5 2.5 0 004 21z" /><path d="M4 18.5A2.5 2.5 0 016.5 16H20" /></S>;
export const IcCap = (p: IP) => <S {...p}><path d="M12 4L1.8 9 12 14l10.2-5z" /><path d="M6.5 11.3V16c0 1.4 2.5 2.8 5.5 2.8s5.5-1.4 5.5-2.8v-4.7M21.5 9.5V15" /></S>;
export const IcPhone = (p: IP) => <S {...p}><path d="M5 4h4l1.5 4.5-2.3 1.7a12.5 12.5 0 005.6 5.6l1.7-2.3L20 15v4a1.5 1.5 0 01-1.6 1.5C10.5 20 4 13.5 3.5 5.6A1.5 1.5 0 015 4z" /></S>;
export const IcMail = (p: IP) => <S {...p}><rect x="3" y="5.5" width="18" height="13" rx="2.5" /><path d="M3.5 7.5L12 13l8.5-5.5" /></S>;
export const IcPin = (p: IP) => <S {...p}><path d="M12 21s7-6.2 7-11.5a7 7 0 10-14 0C5 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.6" /></S>;
export const IcSend = (p: IP) => <S {...p}><path d="M21 3L10.5 13.5M21 3l-7 18-3.5-7.5L3 10z" /></S>;
export const IcCheck = (p: IP) => <S {...p}><path d="M4.5 12.5l5 5 10-11" /></S>;
export const IcX = (p: IP) => <S {...p}><path d="M6 6l12 12M18 6L6 18" /></S>;
export const IcChev = (p: IP) => <S {...p}><path d="M6 9l6 6 6-6" /></S>;
export const IcArrow = (p: IP) => <S {...p}><path d="M19 12H5M11 6l-6 6 6 6" /></S>;
export const IcEdit = (p: IP) => <S {...p}><path d="M4 20l.8-3.2L16.6 5a2 2 0 012.8 0l.6.6a2 2 0 010 2.8L8.2 20.2z" /><path d="M14.5 7l2.5 2.5" /></S>;
export const IcTrash = (p: IP) => <S {...p}><path d="M4.5 6.5h15M9.5 6V4.5A1.5 1.5 0 0111 3h2a1.5 1.5 0 011.5 1.5V6M7 6.5l.8 12.6A2 2 0 009.8 21h4.4a2 2 0 002-1.9L17 6.5" /></S>;
export const IcPlus = (p: IP) => <S {...p}><path d="M12 5v14M5 12h14" /></S>;
export const IcSearch = (p: IP) => <S {...p}><circle cx="11" cy="11" r="7" /><path d="M16.5 16.5L21 21" /></S>;
export const IcTarget = (p: IP) => <S {...p}><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1.4" /></S>;
export const IcHeadset = (p: IP) => <S {...p}><path d="M4.5 13.5v-2a7.5 7.5 0 0115 0v2" /><rect x="3" y="13" width="4.5" height="6" rx="1.8" /><rect x="16.5" y="13" width="4.5" height="6" rx="1.8" /><path d="M19 19v.5a2.5 2.5 0 01-2.5 2.5H13" /></S>;
export const IcShield = (p: IP) => <S {...p}><path d="M12 2.8l7.5 3v6c0 5-3.2 8.3-7.5 9.9-4.3-1.6-7.5-4.9-7.5-9.9v-6z" /><path d="M8.8 12l2.3 2.3 4.4-4.6" /></S>;
export const IcFilm = (p: IP) => <S {...p}><rect x="3" y="4.5" width="18" height="15" rx="2.5" /><path d="M8 4.5v15M16 4.5v15M3 9h5M3 15h5M16 9h5M16 15h5" /></S>;
export const IcChart = (p: IP) => <S {...p}><path d="M4 20V10M10 20V4M16 20v-8M21 20H3" /></S>;
export const IcOut = (p: IP) => <S {...p}><path d="M14 4H7a2 2 0 00-2 2v12a2 2 0 002 2h7M17 8l4 4-4 4M21 12H10" /></S>;
export const IcMenu = (p: IP) => <S {...p}><path d="M4 7h16M4 12h16M4 17h16" /></S>;
export const IcSpark = (p: IP) => <S {...p} filled><path d="M12 2l2.2 6.8L21 11l-6.8 2.2L12 20l-2.2-6.8L3 11l6.8-2.2z" /></S>;
export const IcLock = (p: IP) => <S {...p}><rect x="5" y="10.5" width="14" height="10" rx="2.5" /><path d="M8 10.5V8a4 4 0 018 0v2.5" /></S>;
export const IcMic = (p: IP) => <S {...p}><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0013 0M12 18v3" /></S>;
export const IcTrend = (p: IP) => <S {...p}><path d="M3.5 17.5l5.5-5.5 3.5 3.5 7-8" /><path d="M14.5 7.5h5v5" /></S>;
export const IcEye = (p: IP) => <S {...p}><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><circle cx="12" cy="12" r="3" /></S>;
export const IcCard = (p: IP) => <S {...p}><rect x="2.5" y="5.5" width="19" height="13" rx="2.5" /><path d="M2.5 10h19M6.5 14.5h4" /></S>;
export const IcMsg = (p: IP) => <S {...p}><path d="M21 11.5a8.5 8.5 0 01-12.4 7.6L3 20.5l1.4-5.6A8.5 8.5 0 1121 11.5z" /></S>;

/* ================= رنگ رشته‌ها ================= */
export const FIELD_STYLE: Record<FieldId, { chip: string; text: string; solid: string }> = {
  exp: { chip: "bg-coral/15 text-coral border-coral/30", text: "text-coral", solid: "bg-coral" },
  math: { chip: "bg-turq/15 text-turq border-turq/30", text: "text-turq", solid: "bg-turq" },
  hum: { chip: "bg-saff/15 text-saff border-saff/30", text: "text-saff", solid: "bg-saff" },
};

export const FieldTag = ({ f, name, className = "" }: { f: FieldId; name: string; className?: string }) => (
  <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${FIELD_STYLE[f].chip} ${className}`}>
    {name}
  </span>
);

/* ================= Scroll Reveal ================= */
export function Reveal({
  children, delay = 0, className = "",
}: { children: ReactNode; delay?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let done = false;
    const show = () => {
      if (!done) {
        done = true;
        el.classList.add("on");
      }
    };
    /* اگر مرورگر IntersectionObserver نداشت، بلافاصله نمایش بده */
    if (typeof IntersectionObserver === "undefined") {
      show();
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          show();
          io.disconnect();
        }
      },
      { threshold: 0, rootMargin: "0px 0px -6% 0px" },
    );
    io.observe(el);
    /* failsafe: تحت هیچ شرایطی محتوا نامرئی نماند */
    const t = window.setTimeout(() => {
      show();
      io.disconnect();
    }, 1400);
    return () => {
      window.clearTimeout(t);
      io.disconnect();
    };
  }, []);
  return (
    <div ref={ref} className={`reveal ${className}`} style={{ transitionDelay: `${delay}ms` }}>
      {children}
    </div>
  );
}

/* ================= شمارندهٔ متحرک ================= */
export function CountUp({ to, suffix = "" }: { to: number; suffix?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [v, setV] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        io.disconnect();
        const t0 = performance.now();
        const dur = 1400;
        const tick = (t: number) => {
          const p = Math.min(1, (t - t0) / dur);
          setV(Math.round(to * (1 - Math.pow(1 - p, 3))));
          if (p < 1) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      },
      { threshold: 0.4 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [to]);
  return (
    <span ref={ref}>
      {fa(v.toLocaleString("en-US"))}
      {suffix}
    </span>
  );
}

/* ================= ستاره‌ها ================= */
export function Stars({
  value, onChange, size = "w-4 h-4",
}: { value: number; onChange?: (v: number) => void; size?: string }) {
  return (
    <span className="inline-flex items-center gap-0.5" dir="ltr">
      {[1, 2, 3, 4, 5].map((i) =>
        onChange ? (
          <button
            key={i}
            type="button"
            onClick={() => onChange(i)}
            className="cursor-pointer transition hover:scale-125"
            aria-label={`${i} ستاره`}
          >
            <IcStar className={`${size} ${i <= value ? "text-saff" : "text-slate-600"}`} off={i > value} />
          </button>
        ) : (
          <IcStar key={i} className={`${size} ${i <= Math.round(value) ? "text-saff" : "text-slate-600"}`} off={i > Math.round(value)} />
        ),
      )}
    </span>
  );
}

/* ================= مودال ================= */
export function Modal({
  open, onClose, title, children, wide = false,
}: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    if (open) window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div className={`relative w-full ${wide ? "max-w-2xl" : "max-w-md"} max-h-[88vh] overflow-y-auto rounded-2xl border border-slate-700 bg-ink2 p-6 shadow-2xl`}>
        <div className="mb-4 flex items-center justify-between">
          <h3 className="font-display text-xl text-slate-100">{title}</h3>
          <button onClick={onClose} className="cursor-pointer rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-slate-100" aria-label="بستن">
            <IcX className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/* ================= نوار پیشرفت ================= */
export const Progress = ({ value, className = "" }: { value: number; className?: string }) => (
  <div className={`h-2 w-full overflow-hidden rounded-full bg-slate-700/60 ${className}`}>
    <div
      className="h-full rounded-full bg-gradient-to-l from-turq to-teal-400 transition-all duration-700"
      style={{ width: `${Math.min(100, Math.max(0, value))}%` }}
    />
  </div>
);

/* ================= آواتار ================= */
const AV_COLORS = ["bg-turq/20 text-turq", "bg-saff/20 text-saff", "bg-coral/20 text-coral", "bg-teal-700/40 text-teal-300", "bg-amber-700/30 text-amber-300"];
export const Avatar = ({ name, className = "h-10 w-10 text-sm" }: { name: string; className?: string }) => {
  // Names come from API rows; a missing one must render an empty avatar, not
  // crash the whole page into the error boundary.
  const safeName = name ?? "";
  const parts = safeName.replace(/^(دکتر|مهندس|استاد)\s*/, "").split(" ");
  const init = parts.slice(0, 2).map((p) => p[0] ?? "").join("‌");
  const hue = safeName.length % AV_COLORS.length;
  return (
    <span className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold ${AV_COLORS[hue]} ${className}`}>
      {init}
    </span>
  );
};

/* ================= سربرگ بخش ================= */
export const SectionHead = ({
  overline, title, desc, dark = true,
}: { overline: string; title: string; desc?: string; dark?: boolean }) => (
  <Reveal className="mb-10 max-w-2xl">
    <p className={`mb-2 flex items-center gap-2 text-sm font-bold ${dark ? "text-turq" : "text-turqd"}`}>
      <span className={`inline-block h-px w-8 ${dark ? "bg-turq" : "bg-turqd"}`} />
      {overline}
    </p>
    <h2 className={`font-display text-3xl leading-tight sm:text-4xl ${dark ? "text-slate-50" : "text-ink"}`}>{title}</h2>
    {desc && <p className={`mt-3 leading-7 ${dark ? "text-slate-400" : "text-slate-600"}`}>{desc}</p>}
  </Reveal>
);

/* ================= بج وضعیت سمینار ================= */
export const StatusBadge = ({ status }: { status: "ended" | "live" | "upcoming" }) => {
  const map = {
    ended: "bg-slate-700/60 text-slate-300 border-slate-600",
    live: "bg-coral/15 text-coral border-coral/40",
    upcoming: "bg-turq/15 text-turq border-turq/40",
  };
  const label = { ended: "پایان‌یافته", live: "در حال برگزاری", upcoming: "به‌زودی" };
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold ${map[status]}`}>
      {status === "live" && <span className="live-dot h-2 w-2 rounded-full bg-coral" />}
      {label[status]}
    </span>
  );
};
