import { expect, test, type Page } from "@playwright/test";
import { loginAdmin } from "./helpers";

/**
 * Phase 17 — admin panel journeys (desktop; the panel is a desktop tool):
 * real password + TOTP login, the live overview, the integration status
 * snapshot (Phase 16 surfaced in Phase 17 QA), business reports and the
 * discount management screen.
 */
test.describe("admin journeys", () => {
  let page: Page;

  test.beforeAll(async ({ browser }) => {
    test.skip(test.info().project.name !== "desktop", "admin panel is desktop-only");
    const context = await browser.newContext();
    page = await context.newPage();
    await loginAdmin(page);
  });

  test.afterAll(async () => {
    await page?.close();
  });

  test("logs in with password + TOTP and sees the live overview", async () => {
    await expect(page.getByText("نمای کلی").first()).toBeVisible();
    // کارت‌های آمار زنده از پایگاه‌داده می‌آیند.
    await expect(page.getByText("به‌روزرسانی:", { exact: false }).first()).toBeVisible({ timeout: 20_000 });
  });

  test("shows the integration status snapshot on the settings page", async () => {
    await page.goto("/#/admin/settings");
    await expect(page.getByText("وضعیت یکپارچه‌ها")).toBeVisible({ timeout: 20_000 });
    // در این محیط: دیتابیس متصل است و درگاه mock پیکربندی شده.
    await expect(page.getByText("پایگاه‌داده").first()).toBeVisible({ timeout: 20_000 });
    await expect(page.locator("span", { hasText: "متصل" }).first()).toBeVisible();
    await expect(page.getByText("درگاه پرداخت").first()).toBeVisible();
  });

  test("renders the business reports computed from real rows", async () => {
    await page.goto("/#/admin/reports");
    await expect(page.getByText("درآمد ماهانه")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText("دانش‌آموز جدید در ماه")).toBeVisible();
    await expect(page.getByText("فروش به تفکیک محصول")).toBeVisible();
  });

  test("discount codes screen loads its management table", async () => {
    await page.goto("/#/admin/discounts");
    await expect(page.getByText("کدهای تخفیف")).toBeVisible({ timeout: 20_000 });
    // seed کد تخفیف ندارد → دکمهٔ ساخت کد باید همیشه دیده شود.
    await expect(page.getByRole("button", { name: "کد جدید" })).toBeVisible();
  });
});
