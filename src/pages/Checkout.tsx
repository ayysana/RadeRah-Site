import { useEffect, useState } from "react";
import { useMeta } from "../lib/seo";
import { Link, useParams } from "react-router-dom";
import { fa, money } from "../lib/data";
import { useAsync } from "../lib/hooks";
import { newIdempotencyKey, paymentsApi, type ApiOrder } from "../lib/payments";
import { platform } from "../lib/platform";
import { useStore } from "../lib/store";
import {
  IcArrow, IcBook, IcCard, IcCheck, IcClock, IcFilm, IcLock, IcShield,
} from "../lib/ui";

const GATEWAY_LABELS: Record<string, string> = {
  zarinpal: "زرین‌پال",
  idpay: "آیدی‌پی",
  mock: "درگاه آزمایشی",
  none: "—",
};

/**
 * صفحهٔ پرداخت دوره. سفارش در بک‌اند ساخته می‌شود (قیمت از دیتابیس
 * خوانده می‌شود، نه از مرورگر) و سپس کاربر به درگاه بانکی هدایت می‌شود.
 * تا زمان فعال‌شدن درگاه، پیام روشن فارسی نمایش داده می‌شود.
 */
export default function Checkout() {
  const { slug = "" } = useParams();
  useMeta({
    title: "تکمیل خرید | رَدِ راه",
    description: "تکمیل خرید دورهٔ تخصصی رَدِ راه.",
    noIndex: true,
  });

  const { toast } = useStore();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingOrder, setPendingOrder] = useState<ApiOrder | null>(null);
  // کد تخفیف (فاز ۱۳): فقط پیش‌نمایشِ سمت سرور؛ اعمال نهایی در سفارش است.
  const [discountInput, setDiscountInput] = useState("");
  const [discountChecking, setDiscountChecking] = useState(false);
  const [discountPreview, setDiscountPreview] = useState<{ code: string; discount: number } | null>(null);
  const [discountError, setDiscountError] = useState<string | null>(null);

  const courseState = useAsync(() => platform.course(slug), [slug]);
  const statusState = useAsync(() => paymentsApi.status(), []);
  const ordersState = useAsync(() => paymentsApi.myOrders({ limit: 20 }), [slug]);

  const course = courseState.data;
  const gateway = statusState.data;

  useEffect(() => {
    if (!course || !ordersState.data) return;
    const now = Date.now();
    const pending = ordersState.data.items.find(
      (order) =>
        order.status === "PENDING" &&
        order.items.some((item) => item.courseId === course.id) &&
        (!order.expiresAt || new Date(order.expiresAt).getTime() > now),
    );
    setPendingOrder(pending ?? null);
  }, [course, ordersState.data]);

  if (courseState.loading || statusState.loading) {
    return (
      <div className="mx-auto max-w-4xl px-4 pb-24 pt-28 sm:px-6">
        <div className="h-10 w-1/2 animate-pulse rounded-lg bg-ink2" />
        <div className="mt-6 h-56 animate-pulse rounded-2xl bg-ink2/70" />
      </div>
    );
  }

  if (courseState.error || !course) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 pt-16 text-center">
        <p className="font-display text-3xl text-slate-200">دوره‌ای با این نشانی پیدا نشد!</p>
        <Link to="/courses" className="btn-turq">بازگشت به دوره‌ها</Link>
      </div>
    );
  }

  if (course.enrolled) {
    return (
      <div className="mx-auto max-w-2xl px-4 pb-24 pt-28 text-center sm:px-6">
        <div className="rounded-2xl border border-turq/40 bg-turq/5 p-10">
          <IcCheck className="mx-auto h-12 w-12 text-turq" />
          <h1 className="mt-4 font-display text-3xl text-slate-50">در این دوره ثبت‌نام کرده‌ای</h1>
          <p className="mt-2 text-sm text-slate-400">همین حالا می‌توانی یادگیری را ادامه بدهی.</p>
          <Link to={`/learn/${course.slug}`} className="btn-turq mt-6">
            ادامهٔ یادگیری <IcArrow className="h-5 w-5" />
          </Link>
        </div>
      </div>
    );
  }

  if (course.price === 0) {
    return (
      <div className="mx-auto max-w-2xl px-4 pb-24 pt-28 text-center sm:px-6">
        <div className="rounded-2xl border border-saff/40 bg-saff/5 p-10">
          <h1 className="font-display text-3xl text-slate-50">این دوره رایگان است</h1>
          <p className="mt-2 text-sm text-slate-400">برای ثبت‌نام رایگان به صفحهٔ دوره برگرد.</p>
          <Link to={`/courses/${course.slug}`} className="btn-saff mt-6">صفحهٔ دوره</Link>
        </div>
      </div>
    );
  }

  const gatewayEnabled = Boolean(gateway?.enabled);
  const gatewayLabel = GATEWAY_LABELS[gateway?.gateway ?? "none"] ?? gateway?.gateway ?? "—";

  const startPayment = async () => {
    setBusy(true);
    setError(null);
    try {
      let order = pendingOrder;
      if (!order) {
        order = await paymentsApi.createOrder([course.id], {
          idempotencyKey: newIdempotencyKey("order"),
          discountCode: discountPreview?.code,
        });
      }
      const init = await paymentsApi.payOrder(order.id, newIdempotencyKey("pay"));
      // The gateway is a real external page; a full navigation is required.
      window.location.href = init.redirectUrl;
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "اتصال به درگاه پرداخت ناموفق بود.";
      setError(message);
      toast(message, "err");
      setBusy(false);
    }
  };

  const applyDiscount = async () => {
    const code = discountInput.trim();
    if (!code) return;
    setDiscountChecking(true);
    setDiscountError(null);
    try {
      const preview = await paymentsApi.checkDiscount(code, course?.price ?? 0);
      setDiscountPreview({ code: preview.code, discount: preview.discount });
      toast(`کد «${preview.code}» اعمال شد.`);
    } catch (e) {
      setDiscountPreview(null);
      setDiscountError(e instanceof Error ? e.message : "کد تخفیف معتبر نیست.");
    } finally {
      setDiscountChecking(false);
    }
  };

  const clearDiscount = () => {
    setDiscountInput("");
    setDiscountPreview(null);
    setDiscountError(null);
  };

  const payableTotal = Math.max((course?.price ?? 0) - (discountPreview?.discount ?? 0), 0);

  return (
    <section className="dotgrid min-h-screen pb-24 pt-28">
      <div className="mx-auto max-w-4xl px-4 sm:px-6">
        <Link
          to={`/courses/${course.slug}`}
          className="mb-6 inline-flex items-center gap-2 text-sm font-bold text-slate-400 transition hover:text-turq"
        >
          <IcArrow className="h-4 w-4 rotate-180" /> بازگشت به دوره
        </Link>

        <h1 className="font-display text-3xl text-slate-50 sm:text-4xl">تکمیل خرید دوره</h1>
        <p className="mt-2 text-sm text-slate-500">
          پس از تأیید پرداخت، دسترسی به دوره به‌صورت خودکار فعال می‌شود.
        </p>

        <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_360px]">
          {/* خلاصهٔ سفارش */}
          <div className="rounded-2xl border border-slate-800 bg-ink2/70 p-6">
            <h2 className="font-display text-xl text-slate-100">خلاصهٔ سفارش</h2>
            <div className="mt-4 flex gap-4 rounded-xl bg-ink p-4">
              <div className="flex h-16 w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-pine">
                {course.coverImageUrl ? (
                  <img src={course.coverImageUrl} alt={course.title} className="h-full w-full object-cover" />
                ) : (
                  <IcBook className="h-7 w-7 text-turq" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-bold text-slate-100">{course.title}</p>
                <p className="mt-1 text-xs text-slate-500">{course.teacherName}</p>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500">
                  <span className="flex items-center gap-1"><IcFilm className="h-3.5 w-3.5 text-turq" />{fa(course.lessonCount)} ویدیو</span>
                  <span className="flex items-center gap-1"><IcClock className="h-3.5 w-3.5 text-turq" />{fa(course.durationHours)} ساعت</span>
                </div>
              </div>
              <div className="shrink-0 text-left">
                {course.compareAtPrice && course.compareAtPrice > course.price && (
                  <p className="text-[11px] text-slate-600 line-through">{money(course.compareAtPrice)}</p>
                )}
                <p className="font-display text-xl text-saff">{money(course.price)}</p>
              </div>
            </div>

            <dl className="mt-5 space-y-2.5 border-t border-slate-800 pt-4 text-sm">
              <div className="flex items-center justify-between text-slate-400">
                <dt>جمع دوره‌ها</dt>
                <dd>{money(course.price)}</dd>
              </div>
              {course.compareAtPrice && course.compareAtPrice > course.price && (
                <div className="flex items-center justify-between text-slate-400">
                  <dt>تخفیف دوره</dt>
                  <dd className="text-turq">{money(course.compareAtPrice - course.price)}</dd>
                </div>
              )}
              {discountPreview && (
                <div className="flex items-center justify-between text-slate-400">
                  <dt className="flex items-center gap-2">
                    کد تخفیف <span className="rounded bg-turq/12 px-1.5 py-0.5 font-black text-turq" dir="ltr">{discountPreview.code}</span>
                  </dt>
                  <dd className="text-turq">−{money(discountPreview.discount)}</dd>
                </div>
              )}
              <div className="flex items-center justify-between border-t border-slate-800 pt-3 font-black text-slate-100">
                <dt>مبلغ قابل پرداخت</dt>
                <dd className="font-display text-2xl text-saff">{money(payableTotal)}</dd>
              </div>
            </dl>

            {/* کد تخفیف */}
            <div className="mt-4 rounded-xl border border-slate-800 bg-ink p-3.5">
              {discountPreview ? (
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-2 font-black text-turq">
                    <IcCheck className="h-4 w-4" /> کد تخفیف اعمال شد
                  </span>
                  <button onClick={clearDiscount} className="cursor-pointer font-black text-coral hover:underline">حذف کد</button>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <input
                    value={discountInput}
                    onChange={(e) => setDiscountInput(e.target.value.toUpperCase())}
                    onKeyDown={(e) => { if (e.key === "Enter") applyDiscount(); }}
                    placeholder="کد تخفیف داری؟"
                    className="inp flex-1 !py-2 text-sm"
                    dir="ltr"
                  />
                  <button
                    onClick={applyDiscount}
                    disabled={discountChecking || discountInput.trim().length === 0}
                    className="btn-ghost !py-2 text-xs disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {discountChecking ? "بررسی…" : "اعمال"}
                  </button>
                </div>
              )}
              {discountError && (
                <p className="mt-2 text-xs text-coral">{discountError}</p>
              )}
              <p className="mt-2 text-[11px] leading-5 text-slate-600">
                اعمال نهایی کد هنگام ساخت سفارش سمت سرور بررسی می‌شود؛ پیش‌نمایش اینجا فقط محاسبه است.
              </p>
            </div>

            <ul className="mt-6 space-y-2.5 border-t border-slate-800 pt-5 text-sm text-slate-300">
              <li className="flex items-center gap-2.5"><IcShield className="h-4 w-4 text-turq" />پرداخت از طریق درگاه بانکی معتبر ایرانی</li>
              <li className="flex items-center gap-2.5"><IcLock className="h-4 w-4 text-turq" />تأیید پرداخت به‌صورت سمت سرور (بدون اعتماد به مرورگر)</li>
              <li className="flex items-center gap-2.5"><IcCheck className="h-4 w-4 text-turq" />فعال‌سازی خودکار دسترسی و صدور فاکتور</li>
            </ul>
          </div>

          {/* پرداخت */}
          <div className="lg:sticky lg:top-24 lg:self-start">
            <div className="rounded-2xl border border-saff/30 bg-ink2 p-6 shadow-xl shadow-black/30">
              <div className="flex items-center gap-2 text-sm font-black text-slate-200">
                <IcCard className="h-5 w-5 text-saff" /> پرداخت آنلاین
              </div>

              {gatewayEnabled ? (
                <p className="mt-3 text-xs leading-6 text-slate-400">
                  درگاه فعال: <span className="font-black text-turq">{gatewayLabel}</span>
                  <br />
                  با زدن دکمهٔ زیر به صفحهٔ امن بانک منتقل می‌شوی.
                </p>
              ) : (
                <div className="mt-3 rounded-xl border border-saff/30 bg-saff/5 p-4 text-xs leading-6 text-slate-300">
                  <p className="flex items-center gap-2 font-black text-saff">
                    <IcLock className="h-4 w-4" /> درگاه پرداخت هنوز فعال نشده است
                  </p>
                  <p className="mt-2 text-slate-400">
                    پرداخت آنلاین پس از دریافت تأییدیهٔ نماد اعتماد الکترونیکی (eNAMAD) و
                    فعال‌سازی درگاه بانکی در دسترس قرار می‌گیرد. تا آن زمان ثبت‌نام
                    پرداختی از این مسیر انجام نمی‌شود.
                  </p>
                </div>
              )}

              {pendingOrder && gatewayEnabled && (
                <p className="mt-3 rounded-lg bg-ink px-3 py-2 text-[11px] text-slate-400">
                  سفارش {pendingOrder.orderNumber} در انتظار پرداخت است؛ ادامه می‌دهی.
                </p>
              )}

              {error && (
                <p className="mt-3 rounded-lg border border-coral/40 bg-coral/10 px-3 py-2 text-xs leading-6 text-coral">
                  {error}
                </p>
              )}

              <button
                onClick={startPayment}
                disabled={busy || !gatewayEnabled}
                className="btn-saff mt-5 w-full justify-center py-3 text-base disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busy ? "در حال اتصال به درگاه…" : "پرداخت و شروع دوره"}
                <IcArrow className="h-5 w-5" />
              </button>

              <p className="mt-3 text-center text-[11px] leading-5 text-slate-600">
                با پرداخت، <Link to="/courses" className="text-turq">قوانین دوره‌ها</Link> را می‌پذیری.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
