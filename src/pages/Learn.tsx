import { useEffect, useMemo, useState } from "react";
import { useMeta } from "../lib/seo";
import { Link, useNavigate, useParams } from "react-router-dom";
import LessonPlayer, { type PlayerStatus } from "../components/LessonPlayer";
import { ApiError } from "../lib/api";
import { fa } from "../lib/data";
import { useAsync } from "../lib/hooks";
import {
  platform,
  type ApiCourseDetail,
  type ApiEnrollmentDetail,
  type ApiLessonAccess,
  type ApiPlayerAccess,
} from "../lib/platform";
import { useStore } from "../lib/store";
import {
  IcArrow, IcCheck, IcChev, IcClock, IcLock, IcPlay, Progress,
} from "../lib/ui";

interface SidebarLesson {
  id: string;
  title: string;
  durationMinutes: number;
  isFreePreview: boolean;
  completed: boolean;
}
interface SidebarSection {
  id: string;
  title: string;
  lessons: SidebarLesson[];
}

export default function Learn() {
  useMeta({
    title: "دورهٔ من | رَدِ راه",
    description: "پخش جلسات دورهٔ تخصصی با SpotPlayer و ثبت خودکار پیشرفت.",
    noIndex: true,
  });

  const { slug, lessonId } = useParams();
  const nav = useNavigate();
  const { user, toast } = useStore();
  const [busy, setBusy] = useState(false);

  const enrollmentState = useAsync<ApiEnrollmentDetail | null>(
    async () => {
      try {
        return await platform.myEnrollment(slug ?? "");
      } catch {
        return null;
      }
    },
    [slug],
  );

  const courseState = useAsync<ApiCourseDetail | null>(
    async () => {
      if (enrollmentState.loading) return null;
      if (enrollmentState.data) return null;
      return platform.course(slug ?? "");
    },
    [slug, enrollmentState.loading, enrollmentState.data],
  );

  const sections: SidebarSection[] = useMemo(() => {
    if (enrollmentState.data) {
      return enrollmentState.data.sections.map((section) => ({
        id: section.id,
        title: section.title,
        lessons: section.lessons.map((lesson) => ({
          id: lesson.id,
          title: lesson.title,
          durationMinutes: lesson.durationMinutes,
          isFreePreview: lesson.isFreePreview,
          completed: lesson.completed,
        })),
      }));
    }
    if (courseState.data) {
      return courseState.data.sections.map((section) => ({
        id: section.id,
        title: section.title,
        lessons: section.lessons.map((lesson) => ({
          id: lesson.id,
          title: lesson.title,
          durationMinutes: lesson.durationMinutes,
          isFreePreview: lesson.isFreePreview,
          completed: lesson.completed,
        })),
      }));
    }
    return [];
  }, [enrollmentState.data, courseState.data]);

  const flatLessons = useMemo(
    () => sections.flatMap((section) => section.lessons),
    [sections],
  );
  const currentLessonId = lessonId ?? flatLessons[0]?.id;

  useEffect(() => {
    if (!lessonId && slug && currentLessonId) {
      nav(`/learn/${slug}/${currentLessonId}`, { replace: true });
    }
  }, [lessonId, slug, currentLessonId, nav]);

  const lessonState = useAsync<ApiLessonAccess | null>(
    async () => {
      if (!slug || !currentLessonId) return null;
      try {
        return await platform.lesson(slug, currentLessonId);
      } catch {
        return null;
      }
    },
    [slug, currentLessonId],
  );

  // Authorized SpotPlayer session for the current lesson. Only requested once
  // the lesson metadata confirms a video key exists.
  const hasVideo = Boolean(lessonState.data?.spotplayerLessonKey);
  const [playerAccess, setPlayerAccess] = useState<ApiPlayerAccess | null>(null);
  const [playerStatus, setPlayerStatus] = useState<PlayerStatus>("no-video");
  const [playerError, setPlayerError] = useState<string | null>(null);
  const [playerTick, setPlayerTick] = useState(0);

  useEffect(() => {
    let alive = true;
    if (!slug || !currentLessonId || !hasVideo) {
      setPlayerAccess(null);
      setPlayerStatus(hasVideo ? "loading" : "no-video");
      setPlayerError(null);
      return;
    }
    setPlayerStatus("loading");
    setPlayerError(null);
    platform
      .player(slug, currentLessonId)
      .then((data) => {
        if (!alive) return;
        setPlayerAccess(data);
        setPlayerStatus("ready");
      })
      .catch((err: unknown) => {
        if (!alive) return;
        const status = err instanceof ApiError ? err.status : 0;
        setPlayerAccess(null);
        setPlayerError(
          err instanceof Error ? err.message : "دسترسی به ویدیوی این درس ممکن نیست.",
        );
        setPlayerStatus(status === 503 ? "unconfigured" : "error");
      });
    return () => {
      alive = false;
    };
  }, [slug, currentLessonId, hasVideo, playerTick]);

  const courseTitle =
    enrollmentState.data?.course?.title ??
    courseState.data?.title ??
    lessonState.data?.courseTitle ??
    "دوره";
  const progress = enrollmentState.data?.progress ?? null;
  const currentIndex = flatLessons.findIndex((lesson) => lesson.id === currentLessonId);
  const previousLesson = currentIndex > 0 ? flatLessons[currentIndex - 1] : null;
  const nextLesson =
    currentIndex >= 0 && currentIndex < flatLessons.length - 1
      ? flatLessons[currentIndex + 1]
      : null;

  const loading =
    enrollmentState.loading ||
    (enrollmentState.data === null && courseState.loading) ||
    lessonState.loading;

  const markComplete = async (completed: boolean) => {
    if (!enrollmentState.data || !currentLessonId || !slug) return;
    setBusy(true);
    try {
      await platform.updateProgress(enrollmentState.data.enrollment.courseId, {
        lessonId: currentLessonId,
        completed,
      });
      toast(completed ? "درس به‌عنوان تماشاشده ثبت شد. ✅" : "وضعیت درس به‌روزرسانی شد.");
      enrollmentState.reload();
      lessonState.reload();
    } catch (err) {
      toast(err instanceof Error ? err.message : "ثبت پیشرفت انجام نشد.", "err");
    } finally {
      setBusy(false);
    }
  };

  if (!user) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 pt-16 text-center">
        <p className="font-display text-3xl text-slate-200">برای تماشای درس وارد شو</p>
        <Link to="/login" className="btn-saff">ورود به حساب</Link>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 pb-24 pt-28 sm:px-6">
        <div className="h-8 w-1/2 animate-pulse rounded-lg bg-ink2" />
        <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_320px]">
          <div className="aspect-video animate-pulse rounded-2xl bg-ink2/70" />
          <div className="h-72 animate-pulse rounded-2xl bg-ink2/70" />
        </div>
      </div>
    );
  }

  if (!enrollmentState.data && !courseState.data) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 pt-16 text-center">
        <p className="font-display text-3xl text-slate-200">این دوره در دسترس نیست</p>
        <Link to="/courses" className="btn-turq">بازگشت به دوره‌ها</Link>
      </div>
    );
  }

  const lesson = lessonState.data;
  const currentSummary = flatLessons.find((item) => item.id === currentLessonId);
  const completed = currentSummary?.completed ?? false;

  return (
    <section className="mx-auto max-w-7xl px-4 pb-24 pt-24 sm:px-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link to={`/courses/${slug}`} className="inline-flex items-center gap-2 text-xs font-bold text-slate-400 transition hover:text-turq">
            <IcArrow className="h-4 w-4 rotate-180" /> صفحهٔ دوره
          </Link>
          <h1 className="mt-2 font-display text-2xl text-slate-50 sm:text-3xl">{courseTitle}</h1>
        </div>
        {progress && (
          <div className="w-full max-w-xs">
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="font-bold text-slate-400">پیشرفت دوره</span>
              <span className="font-black text-turq">{fa(progress.percent)}٪</span>
            </div>
            <Progress value={progress.percent} />
          </div>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-5">
          {lesson ? (
            <>
              <LessonPlayer
                title={lesson.title}
                status={playerStatus}
                access={playerAccess}
                error={playerError}
                onRetry={() => setPlayerTick((value) => value + 1)}
              />
              <div className="rounded-2xl border border-slate-800 bg-ink2/70 p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-black text-turq">
                      {lesson.isFreePreview ? "پیش‌نمایش رایگان" : "درس دوره"}
                    </p>
                    <h2 className="mt-1 font-display text-2xl text-slate-100">{lesson.title}</h2>
                    <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
                      <IcClock className="h-4 w-4" /> {fa(lesson.durationMinutes)} دقیقه
                    </p>
                  </div>
                  {lesson.canTrackProgress && (
                    <button
                      onClick={() => markComplete(!completed)}
                      disabled={busy}
                      className={`justify-center !py-2 text-sm ${completed ? "btn-ghost" : "btn-turq"} disabled:opacity-60`}
                    >
                      <IcCheck className="h-4 w-4" />
                      {completed ? "تماشاشده ✓ (لغو علامت)" : "علامت‌زدن به‌عنوان تماشاشده"}
                    </button>
                  )}
                </div>
                {lesson.description && (
                  <p className="mt-4 leading-8 text-slate-400">{lesson.description}</p>
                )}
                {!lesson.canTrackProgress && (
                  <p className="mt-4 flex items-center gap-2 rounded-lg bg-ink p-4 text-sm text-slate-400">
                    <IcLock className="h-4 w-4 text-saff" />
                    این درس پیش‌نمایش رایگان است؛ برای ذخیرهٔ پیشرفت و دسترسی به همهٔ درس‌ها در دوره ثبت‌نام کن.
                  </p>
                )}
              </div>
              <div className="flex items-center justify-between gap-3">
                {previousLesson ? (
                  <Link to={`/learn/${slug}/${previousLesson.id}`} className="btn-ghost !py-2 text-sm">
                    <IcChev className="h-4 w-4 rotate-180" /> درس قبلی
                  </Link>
                ) : <span />}
                {nextLesson ? (
                  <Link to={`/learn/${slug}/${nextLesson.id}`} className="btn-turq !py-2 text-sm">
                    درس بعدی <IcChev className="h-4 w-4" />
                  </Link>
                ) : <span />}
              </div>
            </>
          ) : (
            <div className="flex aspect-video flex-col items-center justify-center gap-3 rounded-2xl border border-coral/40 bg-coral/5 p-8 text-center">
              <IcLock className="h-10 w-10 text-coral" />
              <p className="font-display text-2xl text-slate-100">این درس برای تو قفل است</p>
              <p className="max-w-md text-sm leading-7 text-slate-400">
                برای دسترسی به این درس باید در دوره ثبت‌نام کنی. اگر قبلاً ثبت‌نام کرده‌ای، ممکن است دسترسی‌ات منقضی شده باشد.
              </p>
              <Link to={`/courses/${slug}`} className="btn-saff mt-2">مشاهدهٔ دوره و ثبت‌نام</Link>
            </div>
          )}
        </div>

        <aside className="rounded-2xl border border-slate-800 bg-ink2/70 p-4">
          <p className="px-2 pb-2 text-xs font-black text-slate-400">سرفصل‌های دوره</p>
          <div className="space-y-3">
            {sections.map((section, si) => (
              <div key={section.id}>
                <p className="px-2 py-1 text-xs font-black text-slate-300">
                  {fa(si + 1)}. {section.title}
                </p>
                <div className="space-y-1">
                  {section.lessons.map((item) => {
                    const active = item.id === currentLessonId;
                    const locked = !enrollmentState.data && !item.isFreePreview;
                    return (
                      <Link
                        key={item.id}
                        to={locked ? `/courses/${slug}` : `/learn/${slug}/${item.id}`}
                        className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs transition ${
                          active ? "bg-turq/12 text-turq" : "text-slate-400 hover:bg-ink hover:text-slate-200"
                        }`}
                      >
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ink">
                          {locked ? <IcLock className="h-3 w-3" /> : item.completed ? <IcCheck className="h-3 w-3 text-turq" /> : <IcPlay className="h-3 w-3" />}
                        </span>
                        <span className="flex-1 leading-5">{item.title}</span>
                        <span className="shrink-0 text-[10px] text-slate-600">{fa(item.durationMinutes)}′</span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </aside>
      </div>
    </section>
  );
}
