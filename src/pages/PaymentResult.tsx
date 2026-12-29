import { Link, useSearchParams } from "react-router-dom";
import { useMeta } from "../lib/seo";
import { IcArrow, IcCheck, IcX } from "../lib/ui";

const REASON_MESSAGES: Record<string, string> = {
  canceled: "پرداخت توسط تو لغو شد و مبلغی کسر نشده است.",
  verify_failed: "تأیید پرداخت از سوی درگاه بانکی ناموفق بود. اگر مبلغی کسر شده باشد، طی چند دقیقه به حساب تو برمی‌گردد.",
  verify_unreachable: "ارتباط با درگاه برای تأیید پرداخت برقرار نشد. وضعیت پرداخت را چند دقیقهٔ دیگر در داشبورد بررسی کن.",
  not_found: "سفارش یا پرداختی با این مشخصات پیدا نشد.",
  missing_authority: "اطلاعات بازگشتی از درگاه کامل نبود.",
  gateway_mismatch: "درگاه بازگشتی با درگاه فعال هم‌خوانی ندارد.",
  already_finalized: "این پرداخت قبلاً نهایی شده است؛ وضعیت آن را در داشبورد ببین.",
};

export default function PaymentResult() {
  useMeta({
    title: "نتیجهٔ پرداخت | رَدِ راه",
    description: "نتیجهٔ پرداخت سفارش در رَدِ راه.",
    noIndex: true,
  });

  const [params] = useSearchParams();
  const success = params.get("status") === "success";
  const order = params.get("order");
  const ref = params.get("ref");
  const reason = params.get("reason");

  return (
    <section className="dotgrid flex min-h-screen items-center justify-center px-4 pb-24 pt-28">
      <div
        className={`w-full max-w-xl rounded-2xl border p-10 text-center ${
          success ? "border-turq/40 bg-turq/5" : "border-coral/40 bg-coral/5"
        }`}
      >
        <div
          className={`mx-auto flex h-16 w-16 items-center justify-center rounded-full ${
            success ? "bg-turq/15 text-turq" : "bg-coral/15 text-coral"
          }`}
        >
          {success ? <IcCheck className="h-8 w-8" /> : <IcX className="h-8 w-8" />}
        </div>

        <h1 className="mt-5 font-display text-3xl text-slate-50">
          {success ? "پرداخت با موفقیت انجام شد 🎉" : "پرداخت انجام نشد"}
        </h1>

        <p className="mt-3 text-sm leading-7 text-slate-400">
          {success
            ? "دسترسی تو به دوره فعال شد و فاکتور در داشبورد قابل مشاهده است. همین حالا یادگیری را شروع کن."
            : REASON_MESSAGES[reason ?? ""] ??
              "پرداخت کامل نشد. اگر مبلغی کسر شده باشد، طبق رویهٔ بانکی به حساب تو بازمی‌گردد."}
        </p>

        {(order || ref) && (
          <dl className="mx-auto mt-5 max-w-sm space-y-2 rounded-xl bg-ink/70 p-4 text-xs">
            {order && (
              <div className="flex items-center justify-between">
                <dt className="text-slate-500">شمارهٔ سفارش</dt>
                <dd className="font-black text-slate-200" dir="ltr">{order}</dd>
              </div>
            )}
            {ref && (
              <div className="flex items-center justify-between">
                <dt className="text-slate-500">کد پیگیری پرداخت</dt>
                <dd className="font-black text-slate-200" dir="ltr">{ref}</dd>
              </div>
            )}
          </dl>
        )}

        <div className="mt-7 flex flex-wrap justify-center gap-3">
          {success ? (
            <>
              <Link to="/dashboard" className="btn-turq">
                دوره‌های من <IcArrow className="h-5 w-5" />
              </Link>
              <Link to="/courses" className="btn-ghost">دوره‌های دیگر</Link>
            </>
          ) : (
            <>
              <Link to="/courses" className="btn-saff">
                بازگشت به دوره‌ها <IcArrow className="h-5 w-5" />
              </Link>
              <Link to="/dashboard" className="btn-ghost">داشبورد من</Link>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
