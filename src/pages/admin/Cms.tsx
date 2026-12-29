import { useState } from "react";
import { admin, type ApiAdminBanner, type ApiAdminCmsPage } from "../../lib/admin";
import { IcPlus, IcTrash, Modal } from "../../lib/ui";
import {
  Card, EmptyState, ErrorState, Field, Loading, PageHead, Pagination, Pill,
  Select, Table, Td, Toggle, fmtDate, useAdminAction, useAdminQuery,
} from "./shared";

type Tab = "pages" | "banners";
type BlockDraft =
  | { type: "heading"; text: string }
  | { type: "paragraph"; text: string }
  | { type: "list"; text: string; items: string }
  | { type: "faq"; text: string; items: string }
  | { type: "cta"; text: string; linkUrl: string; linkLabel: string };

const BLOCK_FA: Record<BlockDraft["type"], string> = {
  heading: "تیتر بخش",
  paragraph: "پاراگراف",
  list: "فهرست",
  faq: "پرسش و پاسخ",
  cta: "دکمهٔ اقدام",
};

/** تبدیل پیش‌نویس بلوک به بلوک نهایی ارسالی به سرور */
function toBlock(draft: BlockDraft): Record<string, unknown> | null {
  switch (draft.type) {
    case "heading":
    case "paragraph":
      return draft.text.trim() ? { type: draft.type, text: draft.text.trim() } : null;
    case "list": {
      const items = draft.items.split("\n").map((x) => x.trim()).filter(Boolean);
      const out: Record<string, unknown> = { type: "list", items };
      if (draft.text.trim()) out.text = draft.text.trim();
      return items.length > 0 ? out : null;
    }
    case "faq": {
      // هر زوج سطر: سطر اول پرسش، سطر بعدی پاسخ (با «|» جدا هم می‌شود)
      const faq: Array<{ q: string; a: string }> = [];
      for (const line of draft.items.split("\n").map((x) => x.trim()).filter(Boolean)) {
        const [q, ...rest] = line.split("|");
        const a = rest.join("|").trim();
        if (q && a) faq.push({ q: q.trim(), a });
      }
      return faq.length > 0 ? { type: "faq", faq } : null;
    }
    case "cta":
      return draft.linkUrl.trim()
        ? {
            type: "cta",
            ...(draft.text.trim() ? { text: draft.text.trim() } : {}),
            linkUrl: draft.linkUrl.trim(),
            ...(draft.linkLabel.trim() ? { linkLabel: draft.linkLabel.trim() } : {}),
          }
        : null;
  }
}

/** بازگرداندن بلوک‌های ذخیره‌شده به فرم قابل ویرایش */
function fromBlocks(blocks: unknown[]): BlockDraft[] {
  const out: BlockDraft[] = [];
  for (const raw of blocks) {
    if (!raw || typeof raw !== "object") continue;
    const b = raw as Record<string, unknown>;
    if (b.type === "heading" || b.type === "paragraph") {
      out.push({ type: b.type, text: typeof b.text === "string" ? b.text : "" });
    } else if (b.type === "list") {
      out.push({
        type: "list",
        text: typeof b.text === "string" ? b.text : "",
        items: Array.isArray(b.items) ? b.items.join("\n") : "",
      });
    } else if (b.type === "faq") {
      const faq = Array.isArray(b.faq)
        ? b.faq.map((p) => `${(p as { q?: string })?.q ?? ""} | ${(p as { a?: string })?.a ?? ""}`).join("\n")
        : "";
      out.push({ type: "faq", text: "", items: faq });
    } else if (b.type === "cta") {
      out.push({
        type: "cta",
        text: typeof b.text === "string" ? b.text : "",
        linkUrl: typeof b.linkUrl === "string" ? b.linkUrl : "",
        linkLabel: typeof b.linkLabel === "string" ? b.linkLabel : "",
      });
    }
  }
  return out;
}

export default function Content() {
  const [tab, setTab] = useState<Tab>("pages");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<ApiAdminCmsPage | null>(null);
  const [creating, setCreating] = useState(false);
  const [bannerEditing, setBannerEditing] = useState<ApiAdminBanner | null>(null);
  const [bannerCreating, setBannerCreating] = useState(false);
  const { busy, run } = useAdminAction();

  const pages = useAdminQuery(() => admin.cmsPages({ status, page, limit: 20 }), [status, page]);
  const banners = useAdminQuery(() => admin.banners({ limit: 50 }), []);

  const removePage = async (row: ApiAdminCmsPage) => {
    if (!window.confirm(`حذف صفحهٔ «${row.title}» از سایت؟`)) return;
    await run(() => admin.deleteCmsPage(row.id), "صفحه حذف شد.");
    pages.reload();
  };

  const setPublish = async (row: ApiAdminCmsPage, publish: boolean) => {
    await run(
      () => (publish ? admin.publishCmsPage(row.id) : admin.archiveCmsPage(row.id)),
      publish ? "صفحه منتشر شد." : "صفحه آرشیو شد.",
    );
    pages.reload();
  };

  const removeBanner = async (row: ApiAdminBanner) => {
    if (!window.confirm(`حذف بنر «${row.title}»؟`)) return;
    await run(() => admin.deleteBanner(row.id), "بنر حذف شد.");
    banners.reload();
  };

  const toggleBanner = async (row: ApiAdminBanner) => {
    await run(() => admin.updateBanner(row.id, { isActive: !row.isActive }), "وضعیت بنر تغییر کرد.");
    banners.reload();
  };

  return (
    <div>
      <PageHead
        title="محتوای سایت"
        desc="صفحه‌های عمومی و بنرهای صفحهٔ اصلی؛ تغییرات بعد از انتشار بلافاصله در سایت دیده می‌شوند."
        action={
          tab === "pages" ? (
            <button onClick={() => setCreating(true)} className="btn-turq !py-2 text-sm">
              <IcPlus className="h-4 w-4" /> صفحهٔ جدید
            </button>
          ) : (
            <button onClick={() => setBannerCreating(true)} className="btn-turq !py-2 text-sm">
              <IcPlus className="h-4 w-4" /> بنر جدید
            </button>
          )
        }
      />

      <div className="mb-4 flex gap-2">
        {([
          { id: "pages" as const, label: "صفحه‌ها" },
          { id: "banners" as const, label: "بنرها" },
        ]).map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`cursor-pointer rounded-xl border px-4 py-2 text-sm font-bold transition ${
              tab === t.id ? "border-turq/60 bg-turq/10 text-turq" : "border-slate-800 bg-ink2/60 text-slate-400 hover:border-slate-600"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "pages" ? (
        <Card>
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <Select
              label="وضعیت"
              value={status}
              onChange={(v) => { setStatus(v); setPage(1); }}
              options={[
                { value: "", label: "همه" },
                { value: "DRAFT", label: "پیش‌نویس" },
                { value: "PUBLISHED", label: "منتشرشده" },
                { value: "ARCHIVED", label: "بایگانی" },
              ]}
            />
          </div>
          {pages.loading ? <Loading /> : pages.error ? (
            <ErrorState message={pages.error} onRetry={pages.reload} />
          ) : pages.data && pages.data.items.length === 0 ? (
            <EmptyState title="صفحه‌ای ساخته نشده است" action={<button onClick={() => setCreating(true)} className="btn-turq !py-2 text-sm">ساخت صفحهٔ اول</button>} />
          ) : pages.data ? (
            <>
              <Table head={["عنوان", "نشانی", "بلوک‌ها", "وضعیت", "به‌روزرسانی", "عملیات"]}>
                {pages.data.items.map((row) => (
                  <tr key={row.id} className="transition hover:bg-slate-800/30">
                    <Td className="font-bold text-slate-100">{row.title}</Td>
                    <Td><span className="text-xs text-slate-400" dir="ltr">/p/{row.slug}</span></Td>
                    <Td className="text-xs text-slate-400">{row.blocks.length} بلوک</Td>
                    <Td><Pill status={row.status} label={{ DRAFT: "پیش‌نویس", PUBLISHED: "منتشرشده", ARCHIVED: "بایگانی" }[row.status] ?? row.status} /></Td>
                    <Td className="text-xs text-slate-400">{fmtDate(row.updatedAt)}</Td>
                    <Td>
                      <div className="flex flex-wrap gap-1.5">
                        <button disabled={busy} onClick={() => setEditing(row)} className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs hover:border-turq hover:text-turq">ویرایش</button>
                        {row.status !== "PUBLISHED" && (
                          <button disabled={busy} onClick={() => setPublish(row, true)} className="rounded-lg border border-turq/40 px-2.5 py-1 text-xs text-turq hover:bg-turq/10">انتشار</button>
                        )}
                        {row.status === "PUBLISHED" && (
                          <button disabled={busy} onClick={() => setPublish(row, false)} className="rounded-lg border border-saff/40 px-2.5 py-1 text-xs text-saff hover:bg-saff/10">بایگانی</button>
                        )}
                        <button disabled={busy} onClick={() => removePage(row)} className="rounded-lg border border-coral/40 px-2.5 py-1 text-xs text-coral hover:bg-coral/10">حذف</button>
                      </div>
                    </Td>
                  </tr>
                ))}
              </Table>
              <div className="mt-4"><Pagination page={pages.data} onChange={setPage} /></div>
            </>
          ) : null}
        </Card>
      ) : (
        <Card>
          {banners.loading ? <Loading /> : banners.error ? (
            <ErrorState message={banners.error} onRetry={banners.reload} />
          ) : banners.data && banners.data.items.length === 0 ? (
            <EmptyState title="بنری ساخته نشده است" action={<button onClick={() => setBannerCreating(true)} className="btn-turq !py-2 text-sm">ساخت بنر اول</button>} />
          ) : banners.data ? (
            <Table head={["عنوان", "جایگاه", "متن", "لینک", "ترتیب", "فعال", "عملیات"]}>
              {banners.data.items.map((row) => (
                <tr key={row.id} className="transition hover:bg-slate-800/30">
                  <Td className="font-bold text-slate-100">{row.title}</Td>
                  <Td className="text-xs text-slate-400">{row.position === "HOME_STRIP" ? "نوار صفحهٔ اصلی" : "سربرگ صفحهٔ اصلی"}</Td>
                  <Td className="max-w-[220px] truncate text-xs text-slate-400">{row.subtitle ?? "—"}</Td>
                  <Td className="text-xs text-turq" dir="ltr">{row.linkUrl ?? "—"}</Td>
                  <Td className="text-xs text-slate-300">{row.order}</Td>
                  <Td>
                    <Toggle checked={row.isActive} onChange={() => toggleBanner(row)} label={row.isActive ? "فعال" : "خاموش"} />
                  </Td>
                  <Td>
                    <div className="flex flex-wrap gap-1.5">
                      <button disabled={busy} onClick={() => setBannerEditing(row)} className="rounded-lg border border-slate-700 px-2.5 py-1 text-xs hover:border-turq hover:text-turq">ویرایش</button>
                      <button disabled={busy} onClick={() => removeBanner(row)} className="rounded-lg border border-coral/40 px-2.5 py-1 text-xs text-coral hover:bg-coral/10">حذف</button>
                    </div>
                  </Td>
                </tr>
              ))}
            </Table>
          ) : null}
        </Card>
      )}

      {/* ویرایشگر صفحه */}
      <Modal open={creating || editing !== null} onClose={() => { setCreating(false); setEditing(null); }} title={editing ? `ویرایش «${editing.title}»` : "صفحهٔ جدید"}>
        <PageFormBody
          initial={editing ?? undefined}
          busy={busy !== null}
          onClose={() => { setCreating(false); setEditing(null); }}
          onSubmit={async (payload) => {
            const result = await run(
              () =>
                editing
                  ? admin.updateCmsPage(editing.id, payload)
                  : admin.createCmsPage({ ...payload, slug: payload.slug ?? "" }),
              editing ? "صفحه به‌روزرسانی شد." : "صفحه ساخته شد.",
            );
            if (result) {
              pages.reload();
              return true;
            }
            return false;
          }}
        />
      </Modal>

      {/* ویرایشگر بنر */}
      <Modal open={bannerCreating || bannerEditing !== null} onClose={() => { setBannerCreating(false); setBannerEditing(null); }} title={bannerEditing ? "ویرایش بنر" : "بنر جدید"}>
        <BannerFormBody
          initial={bannerEditing ?? undefined}
          busy={busy !== null}
          onClose={() => { setBannerCreating(false); setBannerEditing(null); }}
          onSubmit={async (payload) => {
            const result = await run(
              () => (bannerEditing ? admin.updateBanner(bannerEditing.id, payload) : admin.createBanner(payload)),
              bannerEditing ? "بنر به‌روزرسانی شد." : "بنر ساخته شد.",
            );
            if (result) {
              banners.reload();
              return true;
            }
            return false;
          }}
        />
      </Modal>
    </div>
  );
}

/* ------------------------------ فرم صفحه ------------------------------ */

function PageFormBody({
  initial, busy, onClose, onSubmit,
}: {
  initial?: ApiAdminCmsPage;
  busy: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    title: string; slug: string; blocks: unknown[];
    seoTitle?: string; seoDescription?: string;
  }) => Promise<boolean>;
}) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [slug, setSlug] = useState(initial?.slug ?? "");
  const [seoTitle, setSeoTitle] = useState(initial?.seoTitle ?? "");
  const [seoDescription, setSeoDescription] = useState(initial?.seoDescription ?? "");
  const [blocks, setBlocks] = useState<BlockDraft[]>(
    initial ? fromBlocks(initial.blocks) : [{ type: "paragraph", text: "" }],
  );

  const update = (index: number, patch: Partial<BlockDraft>) =>
    setBlocks((prev) => prev.map((b, i) => (i === index ? { ...b, ...patch } as BlockDraft : b)));

  const addBlock = () => setBlocks((prev) => [...prev, { type: "paragraph", text: "" }]);
  const removeBlock = (index: number) =>
    setBlocks((prev) => prev.filter((_, i) => i !== index));

  const submit = async () => {
    const finalBlocks = blocks
      .map(toBlock)
      .filter((b): b is Record<string, unknown> => Boolean(b));
    if (finalBlocks.length === 0) return;
    const ok = await onSubmit({
      title,
      slug,
      blocks: finalBlocks,
      seoTitle: seoTitle || undefined,
      seoDescription: seoDescription || undefined,
    });
    if (ok) onClose();
  };

  return (
    <div className="space-y-4 text-sm">
      <div className="grid grid-cols-2 gap-3">
        <Field label="عنوان صفحه">
          <input className="inp" value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label="نشانی (slug)" hint={initial ? undefined : "مثلاً about یا rules"}>
          <input className="inp" value={slug} onChange={(e) => setSlug(e.target.value)} dir="ltr" />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="عنوان سئو (اختیاری)">
          <input className="inp" value={seoTitle} onChange={(e) => setSeoTitle(e.target.value)} />
        </Field>
        <Field label="توضیح سئو (اختیاری)">
          <input className="inp" value={seoDescription} onChange={(e) => setSeoDescription(e.target.value)} />
        </Field>
      </div>

      <div className="space-y-3">
        <p className="text-xs font-black text-slate-300">محتوا ({fa(blocks.length)} بلوک)</p>
        {blocks.map((block, index) => (
          <div key={index} className="rounded-xl border border-slate-800 bg-ink p-3.5">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <select
                className="inp max-w-[180px] cursor-pointer !py-1.5 text-xs"
                value={block.type}
                onChange={(e) => update(index, { type: e.target.value as BlockDraft["type"] } as Partial<BlockDraft>)}
              >
                {Object.entries(BLOCK_FA).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
              <button
                onClick={() => removeBlock(index)}
                disabled={blocks.length <= 1}
                className="cursor-pointer rounded-lg p-1.5 text-coral hover:bg-coral/10 disabled:opacity-30"
                aria-label="حذف بلوک"
              >
                <IcTrash className="h-4 w-4" />
              </button>
            </div>
            {(block.type === "heading" || block.type === "paragraph" || block.type === "cta") && (
              <textarea
                className="inp resize-none"
                rows={block.type === "heading" ? 1 : 3}
                value={block.text}
                onChange={(e) => update(index, { text: e.target.value })}
                placeholder={block.type === "heading" ? "تیتر بخش" : "متن پاراگراف"}
              />
            )}
            {block.type === "cta" && (
              <div className="mt-2 grid grid-cols-2 gap-2">
                <input className="inp !py-1.5 text-xs" value={block.linkUrl} onChange={(e) => update(index, { linkUrl: e.target.value })} placeholder="/konkur" dir="ltr" />
                <input className="inp !py-1.5 text-xs" value={block.linkLabel} onChange={(e) => update(index, { linkLabel: e.target.value })} placeholder="متن دکمه" />
              </div>
            )}
            {block.type === "list" && (
              <>
                <input className="inp !py-1.5 text-xs" value={block.text} onChange={(e) => update(index, { text: e.target.value })} placeholder="عنوان فهرست (اختیاری)" />
                <textarea
                  className="inp mt-2 resize-none text-xs"
                  rows={4}
                  value={block.items}
                  onChange={(e) => update(index, { items: e.target.value })}
                  placeholder="هر سطر یک مورد"
                />
              </>
            )}
            {block.type === "faq" && (
              <textarea
                className="inp resize-none text-xs"
                rows={4}
                value={block.items}
                onChange={(e) => update(index, { items: e.target.value })}
                placeholder={"هر سطر: پرسش | پاسخ\nمثلاً: هزینه مشاوره چقدر است؟ | بسته به مشاور دارد."}
              />
            )}
          </div>
        ))}
        <button onClick={addBlock} className="btn-ghost w-full justify-center !py-2 text-xs">
          <IcPlus className="h-4 w-4" /> افزودن بلوک
        </button>
      </div>

      <div className="flex justify-end gap-2">
        <button onClick={onClose} className="btn-ghost !py-2 text-sm">انصراف</button>
        <button
          disabled={busy || title.trim().length < 2 || slug.trim().length < 2}
          onClick={submit}
          className="btn-turq !py-2 text-sm disabled:opacity-50"
        >
          ذخیره
        </button>
      </div>
    </div>
  );
}

function fa(n: number): string {
  return String(n).replace(/[0-9]/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[+d]);
}

/* ------------------------------ فرم بنر ------------------------------ */

function BannerFormBody({
  initial, busy, onClose, onSubmit,
}: {
  initial?: ApiAdminBanner;
  busy: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    position: "HOME_HERO" | "HOME_STRIP";
    title: string;
    subtitle?: string;
    imageUrl?: string;
    linkUrl?: string;
    buttonLabel?: string;
    order?: number;
    isActive?: boolean;
  }) => Promise<boolean>;
}) {
  const [form, setForm] = useState({
    position: initial?.position ?? ("HOME_STRIP" as "HOME_HERO" | "HOME_STRIP"),
    title: initial?.title ?? "",
    subtitle: initial?.subtitle ?? "",
    imageUrl: initial?.imageUrl ?? "",
    linkUrl: initial?.linkUrl ?? "",
    buttonLabel: initial?.buttonLabel ?? "",
    order: initial?.order ?? 0,
    isActive: initial?.isActive ?? true,
  });
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  return (
    <div className="space-y-4 text-sm">
      <div className="grid grid-cols-2 gap-3">
        <Field label="جایگاه">
          <select className="inp" value={form.position} onChange={(e) => set("position", e.target.value as "HOME_HERO" | "HOME_STRIP")}>
            <option value="HOME_STRIP">نوار صفحهٔ اصلی</option>
            <option value="HOME_HERO">سربرگ صفحهٔ اصلی</option>
          </select>
        </Field>
        <Field label="ترتیب نمایش">
          <input className="inp" value={String(form.order)} inputMode="numeric" onChange={(e) => set("order", Number(e.target.value.replace(/\D/g, "")) || 0)} />
        </Field>
      </div>
      <Field label="عنوان">
        <input className="inp" value={form.title} onChange={(e) => set("title", e.target.value)} />
      </Field>
      <Field label="زیرعنوان">
        <input className="inp" value={form.subtitle} onChange={(e) => set("subtitle", e.target.value)} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="لینک (داخلی مثل /seminars)">
          <input className="inp" value={form.linkUrl} onChange={(e) => set("linkUrl", e.target.value)} dir="ltr" />
        </Field>
        <Field label="متن دکمه">
          <input className="inp" value={form.buttonLabel} onChange={(e) => set("buttonLabel", e.target.value)} />
        </Field>
      </div>
      <Field label="نشانی تصویر (اختیاری)">
        <input className="inp" value={form.imageUrl} onChange={(e) => set("imageUrl", e.target.value)} dir="ltr" />
      </Field>
      <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-300">
        <input type="checkbox" checked={form.isActive} onChange={(e) => set("isActive", e.target.checked)} className="h-4 w-4 accent-turq" />
        نمایش در سایت
      </label>
      <div className="flex justify-end gap-2">
        <button onClick={onClose} className="btn-ghost !py-2 text-sm">انصراف</button>
        <button
          disabled={busy || form.title.trim().length < 2}
          onClick={async () => {
            const ok = await onSubmit({
              position: form.position,
              title: form.title,
              subtitle: form.subtitle || undefined,
              imageUrl: form.imageUrl || undefined,
              linkUrl: form.linkUrl || undefined,
              buttonLabel: form.buttonLabel || undefined,
              order: form.order,
              isActive: form.isActive,
            });
            if (ok) onClose();
          }}
          className="btn-turq !py-2 text-sm disabled:opacity-50"
        >
          ذخیره
        </button>
      </div>
    </div>
  );
}
