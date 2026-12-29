import { expect, test } from "@playwright/test";

/**
 * Phase 18 — staging rehearsal smoke (production build + production env).
 *
 * The stack under test is exactly what the server will run: the built API
 * under NODE_ENV=production (console OTP/SMS/e-mail refused, payments
 * disabled, S3 storage) and the built web bundle behind a same-origin
 * reverse proxy like deploy/nginx.conf. Student logins are intentionally NOT
 * exercised here — production cannot deliver OTP codes without the real SMS
 * gateway; that path is covered by `pnpm test:browser`.
 */
test.describe("staging rehearsal (production shape)", () => {
  test("health: API answers ready through the proxy", async ({ request }) => {
    const res = await request.get("/api/v1/health/ready");
    expect(res.status()).toBe(200);
    expect(await res.json()).toMatchObject({ status: "ok" });
  });

  test("payments are disabled until eNAMAD and gateway credentials", async ({ request }) => {
    const res = await request.get("/api/v1/payments/status");
    expect(res.ok()).toBeTruthy();
    expect(await res.json()).toMatchObject({ enabled: false, gateway: "none" });
  });

  test("home page serves the built bundle with real data", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle("رَدِ راه | مشاورهٔ کنکور، سمینار معرفی رشته و دوره‌های تخصصی");
    await expect(page.getByText("تا آزمون سراسری")).toBeVisible();
    // The production bundle runs (hashed assets under /assets, immutable).
    const asset = page.locator('script[src^="/assets/"]').first();
    await expect(asset).toBeAttached();
  });

  test("konkur and seminar detail work over the same-origin proxy", async ({ page }) => {
    await page.goto("/#/konkur");
    await expect(page.locator("button", { hasText: "رتبهٔ" }).first()).toBeVisible({ timeout: 20_000 });
    await page.goto("/#/seminars");
    await page.locator('button:has-text("سمینار پزشکی")').first().click();
    await expect(page.getByText("ظرفیت باقی‌مانده")).toBeVisible();
  });

  test("CMS page and the real 404 render from the production bundle", async ({ page }) => {
    await page.goto("/#/p/about");
    await expect(page.getByRole("heading", { name: "دربارهٔ رَدِ راه" })).toBeVisible();
    await page.goto("/#/not-a-real-route");
    await expect(page.getByRole("heading", { name: "۴۰۴" })).toBeVisible();
  });

  test("SEO endpoints answer through the deployment entry point", async ({ request }) => {
    const robots = await request.get("/api/v1/seo/robots.txt");
    expect(robots.ok()).toBeTruthy();
    const sitemap = await request.get("/api/v1/seo/sitemap.xml");
    expect(sitemap.ok()).toBeTruthy();
    expect(await sitemap.text()).toContain("/#/courses");
  });
});
