import { IcFilm } from "../lib/ui";

/**
 * Lesson video surface. Phase 3 replaces the body with the official
 * SpotPlayer web player once a license is issued; until a lesson has a
 * SpotPlayer key, the page states that clearly instead of simulating
 * playback.
 */
export default function LessonPlayer({
  title,
  hasVideo,
}: {
  title: string;
  hasVideo: boolean;
}) {
  return (
    <div className="relative flex aspect-video w-full flex-col items-center justify-center overflow-hidden rounded-2xl border border-slate-800 bg-ink2">
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-pine/40 via-ink2 to-ink" />
      <div className="relative flex flex-col items-center gap-3 px-6 text-center">
        <span className="flex h-16 w-16 items-center justify-center rounded-full border border-turq/40 bg-turq/10 text-turq">
          <IcFilm className="h-7 w-7" />
        </span>
        <p className="font-display text-xl text-slate-100">{title}</p>
        <p className="max-w-md text-sm leading-7 text-slate-400">
          {hasVideo
            ? "ویدیوی این درس از طریق پخش‌کنندهٔ رسمی اسپات‌پلیر بارگذاری می‌شود."
            : "برای این درس هنوز ویدیویی در پنل اسپات‌پلیر تنظیم نشده است."}
        </p>
      </div>
    </div>
  );
}
