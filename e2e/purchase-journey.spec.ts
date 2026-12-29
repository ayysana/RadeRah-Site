import { expect, test, type Page } from "@playwright/test";
import { loginStudent, uniquePhone } from "./helpers";

/**
 * Phase 17 — the complete course purchase journey through the real stack,
 * desktop AND mobile: OTP login → course page → checkout (discount code is
 * validated live) → bank gateway (mock) → payment result → the paid course
 * appears in "دوره‌های من" and its learning page opens.
 */
test.describe("course purchase journey", () => {
  const phone = uniquePhone();

  let page: Page;

  test.beforeAll(async ({ browser }) => {
    const context = await browser.newContext();
    page = await context.newPage();
    await loginStudent(page, phone);
  });

  test.afterAll(async () => {
    await page?.close();
  });

  test("buys the seeded course end to end and enters the course", async () => {
    // صفحهٔ دوره از API می‌آید؛ «خرید و شروع دوره» به تسویه می‌برد.
    await page.goto("/#/courses/c-med");
    await expect(page.getByText("دورهٔ جامع پزشکی و علوم پایه").first()).toBeVisible({ timeout: 20_000 });
    await page.getByRole("button", { name: "خرید و شروع دوره" }).click();

    // تسویه: کد تخفیف ناشناخته زنده رد می‌شود.
    await expect(page.getByText("خلاصهٔ سفارش")).toBeVisible();
    await page.getByPlaceholder("کد تخفیف داری؟").fill("NO-SUCH-CODE");
    await page.getByRole("button", { name: "اعمال", exact: true }).click();
    await expect(page.locator("p.text-coral").first()).toBeVisible({ timeout: 15_000 });

    // پرداخت از طریق درگاه mock → callback سرور → صفحهٔ نتیجه.
    await page.getByRole("button", { name: "پرداخت و شروع دوره" }).click();
    await page.waitForURL(/\/#\/payment\/result\?/, { timeout: 30_000 });
    await expect(page.getByText("پرداخت با موفقیت انجام شد 🎉")).toBeVisible();

    // «دوره‌های من» دسترسی فعال را نشان می‌دهد.
    await page.goto("/#/dashboard?tab=courses");
    await expect(page.getByText("دورهٔ جامع پزشکی و علوم پایه").first()).toBeVisible({ timeout: 20_000 });

    // و صفحهٔ یادگیری برای دانش‌آموزِ صاحب دسترسی باز می‌شود.
    await page.goto("/#/learn/c-med");
    await expect(page.locator("h1")).toContainText("دورهٔ جامع پزشکی و علوم پایه");
    await expect(page.getByText("سرفصل‌های دوره")).toBeVisible({ timeout: 20_000 });
  });

  test("payment history lists the confirmed order", async () => {
    await page.goto("/#/dashboard?tab=wallet");
    await expect(page.getByText("سفارش‌ها و فاکتورها")).toBeVisible();
    // شمارهٔ سفارش RD-… با وضعیت پرداخت‌شده در تاریخ ثبت شده است.
    await expect(page.locator("p", { hasText: /^RD-/ }).first()).toBeVisible({ timeout: 20_000 });
  });
});
