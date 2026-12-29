import { useEffect, useRef, useState, type ReactNode } from "react";
import { fa } from "../lib/data";
import { IcFilm, IcLock, IcPlay } from "../lib/ui";
import type { ApiPlayerAccess } from "../lib/platform";

export type PlayerStatus =
  | "loading"
  | "ready"
  | "no-video"
  | "unconfigured"
  | "error";

interface SpotplayerInstance {
  Open(key: string, course?: string, item?: string): Promise<void>;
  Stop(): Promise<void>;
  Hide(): Promise<void>;
}

declare global {
  interface Window {
    SpotPlayer?: new (
      el: HTMLElement,
      cookieUrl: string,
      side?: boolean,
      cookieName?: string,
    ) => SpotplayerInstance;
  }
}

const SCRIPT_ATTR = "data-spotplayer-script";

/**
 * Loads the official SpotPlayer web player script exactly once. The script
 * is served from app.spotplayer.ir; the license key is never embedded in a
 * URL — it is passed to `sp.Open()` after the player script has loaded.
 */
function loadSpotplayerScript(src: string): Promise<void> {
  if (window.SpotPlayer) return Promise.resolve();
  const existing = document.querySelector<HTMLScriptElement>(
    `script[${SCRIPT_ATTR}]`,
  );
  if (existing) {
    if (existing.dataset.loaded === "true") {
      return window.SpotPlayer
        ? Promise.resolve()
        : Promise.reject(new Error("SpotPlayer script did not initialise"));
    }
    return new Promise((resolve, reject) => {
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener(
        "error",
        () => reject(new Error("SpotPlayer script failed to load")),
        { once: true },
      );
    });
  }
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.async = true;
    script.setAttribute(SCRIPT_ATTR, "true");
    script.addEventListener("load", () => {
      script.dataset.loaded = "true";
      resolve();
    });
    script.addEventListener("error", () =>
      reject(new Error("SpotPlayer script failed to load")),
    );
    document.head.appendChild(script);
  });
}

function Frame({
  children,
  title,
}: {
  children: ReactNode;
  title: string;
}) {
  return (
    <div className="relative flex aspect-video w-full flex-col items-center justify-center overflow-hidden rounded-2xl border border-slate-800 bg-ink2">
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-pine/40 via-ink2 to-ink" />
      <div className="relative flex flex-col items-center gap-3 px-6 text-center">
        <span className="flex h-16 w-16 items-center justify-center rounded-full border border-turq/40 bg-turq/10 text-turq">
          <IcFilm className="h-7 w-7" />
        </span>
        <p className="font-display text-xl text-slate-100">{title}</p>
        {children}
      </div>
    </div>
  );
}

/**
 * Lesson video surface backed by the official SpotPlayer web player.
 *
 * The server issues a student-specific license (see SpotplayerService) only
 * when the caller has an active enrollment or the lesson is a free preview.
 * When SpotPlayer is not configured, or the license is missing/expired, the
 * component states that plainly instead of simulating playback.
 */
export default function LessonPlayer({
  title,
  status,
  access,
  error,
  onRetry,
}: {
  title: string;
  status: PlayerStatus;
  access?: ApiPlayerAccess | null;
  error?: string | null;
  onRetry?: () => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [starting, setStarting] = useState(false);
  const [playerError, setPlayerError] = useState<string | null>(null);

  useEffect(() => {
    if (status !== "ready" || !access) return;
    let cancelled = false;
    let instance: SpotplayerInstance | null = null;
    setStarting(true);
    setPlayerError(null);

    void (async () => {
      try {
        await loadSpotplayerScript(access.player.scriptUrl);
        if (cancelled || !containerRef.current || !window.SpotPlayer) return;
        instance = new window.SpotPlayer(
          containerRef.current,
          access.player.cookieUrl,
          access.player.sidePanel,
          "X",
        );
        await instance.Open(
          access.licenseKey,
          access.spotplayerCourseId,
          access.spotplayerItemId,
        );
      } catch {
        if (!cancelled) {
          setPlayerError(
            "پخش ویدیو آغاز نشد؛ ممکن است لایسنس منقضی شده باشد یا اتصال به پخش‌کننده برقرار نشود.",
          );
        }
      } finally {
        if (!cancelled) setStarting(false);
      }
    })();

    return () => {
      cancelled = true;
      if (instance) {
        void instance.Stop().catch(() => undefined);
      }
    };
  }, [status, access]);

  if (status === "loading") {
    return (
      <div className="relative flex aspect-video w-full flex-col items-center justify-center gap-3 overflow-hidden rounded-2xl border border-slate-800 bg-ink2">
        <span className="inline-block h-10 w-10 animate-spin rounded-full border-4 border-slate-700 border-t-turq" />
        <p className="text-xs font-bold text-slate-400">در حال آماده‌سازی پخش‌کننده…</p>
      </div>
    );
  }

  if (status === "no-video") {
    return (
      <Frame title={title}>
        <p className="max-w-md text-sm leading-7 text-slate-400">
          برای این درس هنوز ویدیویی در پنل اسپات‌پلیر تنظیم نشده است.
        </p>
      </Frame>
    );
  }

  if (status === "unconfigured") {
    return (
      <Frame title={title}>
        <p className="max-w-md text-sm leading-7 text-slate-400">
          پخش‌کنندهٔ ویدیو هنوز پیکربندی نشده است؛ به‌زودی فعال می‌شود.
        </p>
      </Frame>
    );
  }

  if (status === "error" || !access) {
    return (
      <Frame title={title}>
        <p className="max-w-md text-sm leading-7 text-slate-400">
          {error || "دسترسی به ویدیوی این درس ممکن نیست."}
        </p>
        {onRetry && (
          <button onClick={onRetry} className="btn-turq !py-2 text-sm">
            <IcPlay className="h-4 w-4" /> تلاش دوباره
          </button>
        )}
      </Frame>
    );
  }

  return (
    <div className="relative w-full overflow-hidden rounded-2xl border border-slate-800 bg-black">
      <div ref={containerRef} className="aspect-video w-full" />
      {(starting || playerError) && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-ink/90 px-6 text-center">
          {playerError ? (
            <>
              <IcLock className="h-8 w-8 text-coral" />
              <p className="max-w-md text-sm leading-7 text-slate-300">{playerError}</p>
              {onRetry && (
                <button onClick={onRetry} className="btn-turq !py-2 text-sm">
                  تلاش دوباره
                </button>
              )}
            </>
          ) : (
            <>
              <span className="inline-block h-10 w-10 animate-spin rounded-full border-4 border-slate-700 border-t-turq" />
              <p className="text-xs font-bold text-slate-400">در حال بارگذاری ویدیو…</p>
            </>
          )}
        </div>
      )}
      {access.expiresAt && !playerError && (
        <p className="absolute bottom-2 left-3 rounded-md bg-black/60 px-2 py-1 text-[10px] text-slate-300">
          اعتبار لایسنس تا {fa(new Date(access.expiresAt).toLocaleDateString("fa-IR"))}
        </p>
      )}
    </div>
  );
}
