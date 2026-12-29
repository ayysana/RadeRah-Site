import { useState } from "react";
import { admin, type ApiAdminDiscount } from "../../lib/admin";
import { IcPlus, Modal } from "../../lib/ui";
import {
  Card, EmptyState, ErrorState, Field, Loading, PageHead, Pagination, Pill,
  Table, Td, Toggle, fmtDate, fmtMoney, useAdminAction, useAdminQuery,
} from "./shared";

export default function Discounts() {
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const { busy, run } = useAdminAction();
  const q = useAdminQuery(() => admin.discounts({ page, limit: 20 }), [page]);

  const toggle = async (row: ApiAdminDiscount) => {
    await run(() => admin.updateDiscount(row.id, { isActive: !row.isActive }), "وضعیت کد تغییر کرد.");
    q.reload();
  };

  const remove = async (row: ApiAdminDiscount) => {
    if (!window.confirm(`حذف کد «${row.code}»؟ اگر در سفارش‌ها استفاده شده باشد اجازه نمی‌دهیم.`)) return;
    await run(() => admin.deleteDiscount(row.id), "کد حذف شد.");
    q.reload();
  };

  return (
    <div>
      <PageHead
        title="کدهای تخفیف"
        desc="کدهای درصدی یا مبلغی خرید دوره‌ها؛ مصرف هر کد موقع سفارش به‌صورت اتمی رزرو می‌شود و با لغو سفارش آزاد می‌شود."
        action={
          <button onClick={() => setCreating(true)} className="btn-turq !py-2 text-sm">
            <IcPlus className="h-4 w-4" /> کد جدید
          </button>
        }
      />
      <Card>
        {q.loading ? <Loading /> : q.error ? (
          <ErrorState message={q.error} onRetry={q.reload} />
        ) : q.data && q.data.items.length === 0 ? (
          <EmptyState title="کد تخفیفی ساخته نشده است" action={<button onClick={() => setCreating(true)} className="btn-turq !py-2 text-sm">ساخت کد اول</button>} />
        ) : q.data ? (
          <>
            <Table head={["کد", "نوع", "مقدار", "حداقل خرید", "مصرف", "انقضا", "وضعیت", "عملیات"]}>
              {q.data.items.map((row) => (
                <tr key={row.id} className="transition hover:bg-slate-800/30">
                  <Td><span className="rounded bg-turq/12 px-2 py-0.5 font-black text-turq" dir="ltr">{row.code}</span></Td>
                  <Td className="text-xs text-slate-300">{row.type === "PERCENT" ? "درصدی" : "مبلغی"}</Td>
                  <Td className="text-xs font-black text-saff">
                    {row.type === "PERCENT" ? `${row.value}٪` : fmtMoney(row.value)}
                  </Td>
                  <Td className="text-xs text-slate-400">{row.minAmount ? fmtMoney(row.minAmount) : "—"}</Td>
                  <Td className="text-xs text-slate-300">
                    {row.usedCount}
                    <span className="text-slate-500">
                      {row.maxUses > 0 ? ` از ${row.maxUses}` : " (نامحدود)"}
                    </span>
                  </Td>
                  <Td className="text-xs text-slate-400">{row.expiresAt ? fmtDate(row.expiresAt) : "بدون انقضا"}</Td>
                  <Td>
                    <Toggle checked={row.isActive} onChange={() => toggle(row)} label={row.isActive ? "فعال" : "خاموش"} />
                  </Td>
                  <Td>
                    <button disabled={busy} onClick={() => remove(row)} className="rounded-lg border border-coral/40 px-2.5 py-1 text-xs text-coral hover:bg-coral/10">حذف</button>
                  </Td>
                </tr>
              ))}
            </Table>
            <div className="mt-4"><Pagination page={q.data} onChange={setPage} /></div>
          </>
        ) : null}
      </Card>

      <Modal open={creating} onClose={() => setCreating(false)} title="کد تخفیف جدید">
        <CreateDiscountForm
          busy={busy !== null}
          onClose={() => setCreating(false)}
          onSubmit={async (body) => {
            const result = await run(() => admin.createDiscount(body), "کد تخفیف ساخته شد.");
            if (result) {
              q.reload();
              return true;
            }
            return false;
          }}
        />
      </Modal>
    </div>
  );
}

function CreateDiscountForm({
  busy, onClose, onSubmit,
}: {
  busy: boolean;
  onClose: () => void;
  onSubmit: (body: {
    code: string; type: "PERCENT" | "FIXED"; value: number;
    minAmount?: number; maxUses?: number; expiresAt?: string; note?: string;
  }) => Promise<boolean>;
}) {
  const [code, setCode] = useState("");
  const [type, setType] = useState<"PERCENT" | "FIXED">("PERCENT");
  const [value, setValue] = useState(10);
  const [minAmount, setMinAmount] = useState(0);
  const [maxUses, setMaxUses] = useState(0);
  const [expiresAt, setExpiresAt] = useState("");
  const [note, setNote] = useState("");

  return (
    <div className="space-y-4 text-sm">
      <Field label="کد (لاتین، بدون فاصله)" hint="مثلاً KONKUR1405">
        <input className="inp" value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/\s/g, ""))} dir="ltr" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="نوع">
          <select className="inp" value={type} onChange={(e) => setType(e.target.value as "PERCENT" | "FIXED")}>
            <option value="PERCENT">درصدی (۱ تا ۱۰۰)</option>
            <option value="FIXED">مبلغ ثابت (تومان)</option>
          </select>
        </Field>
        <Field label={type === "PERCENT" ? "درصد تخفیف" : "مبلغ تخفیف (تومان)"}>
          <input
            className="inp"
            value={String(value)}
            inputMode="numeric"
            onChange={(e) => setValue(Number(e.target.value.replace(/\D/g, "")) || 0)}
          />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="حداقل مبلغ سفارش (تومان)" hint="۰ = بدون محدودیت">
          <input className="inp" value={String(minAmount)} inputMode="numeric" onChange={(e) => setMinAmount(Number(e.target.value.replace(/\D/g, "")) || 0)} />
        </Field>
        <Field label="حداکثر تعداد استفاده" hint="۰ = نامحدود">
          <input className="inp" value={String(maxUses)} inputMode="numeric" onChange={(e) => setMaxUses(Number(e.target.value.replace(/\D/g, "")) || 0)} />
        </Field>
      </div>
      <Field label="تاریخ انقضا (اختیاری)">
        <input type="date" className="inp" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} dir="ltr" />
      </Field>
      <Field label="یادداشت داخلی">
        <input className="inp" value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <div className="flex justify-end gap-2">
        <button onClick={onClose} className="btn-ghost !py-2 text-sm">انصراف</button>
        <button
          disabled={busy || code.trim().length < 3 || value < 1}
          onClick={async () => {
            const ok = await onSubmit({
              code,
              type,
              value,
              minAmount: minAmount || undefined,
              maxUses: maxUses || undefined,
              expiresAt: expiresAt ? new Date(`${expiresAt}T23:59:00`).toISOString() : undefined,
              note: note || undefined,
            });
            if (ok) onClose();
          }}
          className="btn-turq !py-2 text-sm disabled:opacity-50"
        >
          ساخت کد
        </button>
      </div>
    </div>
  );
}
