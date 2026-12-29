import { expect, test } from "@playwright/test";

/**
 * Phase 17 — anonymous public journeys on desktop AND mobile: every page in
 * the nav renders with real (seeded) data, the CMS about page resolves, an
 * unknown route shows the real 404, and the SEO endpoints answer.
 */
test.describe("public site (anonymous)", () => {
  test("home page renders hero, countdown and main CTAs", async ({ page, isMobile }) => {
    await page.goto("/");
    await expect(page).toHaveTitle("رَدِ راه | مشاورهٔ کنکور، سمینار معرفی رشته و دوره‌های تخصصی");
    await expect(page.getByRole("link", { name: "رزرو مشاورهٔ کنکور" }).first()).toBeVisible();
    await expect(page.getByText("تا آزمون سراسری")).toBeVisible();

    if (isMobile) {
      // موبایل: ناوبری با منوی همبرگری باز می‌شود.
      await expect(page.getByRole("button", { name: "منو" })).toBeVisible();
      await page.getByRole("button", { name: "منو" }).click();
      const drawer = page.locator("header nav a:visible");
      await expect(drawer.filter({ hasText: "دوره‌ها" })).toBeVisible();
      await expect(drawer.filter({ hasText: "ثبت‌نام" })).toBeVisible();
    } else {
      // دسکتاپ: هر ۷ لینک ناوبری در هدر دیده می‌شود (پاورقی هم همان برچسب‌ها را دارد).
      const headerNav = page.locator("header nav a:visible");
      for (const label of ["خانه", "کنکور و مشاوره", "معرفی رشته‌ها", "دوره‌ها", "فایل‌های آموزشی", "مقالات", "ارتباط با ما"]) {
        await expect(headerNav.filter({ hasText: label }).first()).toBeVisible();
      }
    }
  });

  test("konkur page loads real consultants and their live schedule", async ({ page }) => {
    await page.goto("/#/konkur");
    await expect(page).toHaveTitle("مشاورهٔ کنکور با رتبه‌برترها | رَدِ راه");
    // مشاورها از API می‌آیند — کارت اول نام seed و رتبهٔ واقعی دارد.
    const firstConsultant = page.locator("button", { hasText: "رتبهٔ" }).first();
    await expect(firstConsultant).toBeVisible();
    await firstConsultant.click();
    // با انتخاب مشاور، زمان‌های آزاد با ظرفیت باقی‌مانده بارگذاری می‌شود.
    await expect(page.getByText("جای خالی").first()).toBeVisible({ timeout: 20_000 });
  });

  test("seminars page lists seeded seminars and opens the detail", async ({ page }) => {
    await page.goto("/#/seminars");
    await expect(page).toHaveTitle("سمینارهای معرفی رشته | رَدِ راه");
    // باز کردن سمینار از seed (مشخصات + سایدبار ثبت‌نام).
    await page.locator('button:has-text("سمینار پزشکی")').first().click();
    await expect(page.getByText("ظرفیت باقی‌مانده")).toBeVisible();
  });

  test("courses / files / articles / contact pages all render", async ({ page }) => {
    await page.goto("/#/courses");
    await expect(page).toHaveTitle("دوره‌های تخصصی کنکور | رَدِ راه");
    await expect(page.getByText("دورهٔ جامع پزشکی و علوم پایه").first()).toBeVisible();

    await page.goto("/#/files");
    await expect(page).toHaveTitle("جزوه‌ها و فایل‌های آموزشی | رَدِ راه");

    await page.goto("/#/articles");
    await expect(page).toHaveTitle("مقالات آموزشی کنکور | رَدِ راه");

    await page.goto("/#/contact");
    await expect(page).toHaveTitle("تماس با ما | رَدِ راه");
    await expect(page.getByRole("heading", { name: "پیامت را بفرست" })).toBeVisible();
  });

  test("CMS about page renders published blocks", async ({ page }) => {
    await page.goto("/#/p/about");
    // بلوک‌های واقعی CMS (نه HTML ایستا) از API می‌آیند.
    await expect(page.getByRole("heading", { name: "دربارهٔ رَدِ راه" })).toBeVisible();
  });

  test("unknown route shows the real 404 page", async ({ page }) => {
    await page.goto("/#/this-route-does-not-exist");
    await expect(page).toHaveTitle("صفحه پیدا نشد | رَدِ راه");
    await expect(page.getByRole("heading", { name: "۴۰۴" })).toBeVisible();
  });

  test("SEO endpoints answer through the dev proxy", async ({ request }) => {
    const robots = await request.get("/api/v1/seo/robots.txt");
    expect(robots.ok()).toBeTruthy();
    expect(await robots.text()).toContain("Sitemap: ");

    const sitemap = await request.get("/api/v1/seo/sitemap.xml");
    expect(sitemap.ok()).toBeTruthy();
    const xml = await sitemap.text();
    expect(xml).toContain("<urlset");
    // صفحه‌های عمومی seed داخل نقشهٔ سایت هستند.
    expect(xml).toContain("/#/courses");
    expect(xml).toContain("/#/p/about");
  });
});
