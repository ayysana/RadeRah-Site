import { existsSync, readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";

/**
 * Phase 17 helpers — shared by every browser journey.
 *
 * The stack is booted by playwright.config.ts (browser DB + seed + fixed
 * admin). Codes (student OTP / admin TOTP) are delivered through the API's
 * stdout — `OTP_DELIVERY=console` — and are read back from the tee'd log
 * file, so the login journeys exercise the real verification flow.
 */
export const API_LOG =
  process.env.RADERAH_E2E_API_LOG ?? "/tmp/raderah-browser-e2e-api.log";

/** Fixed QA superadmin; the API prints its TOTP code in dev + console mode. */
export const ADMIN_EMAIL = "admin.local@raderah.test";
export const ADMIN_PASSWORD = "browser-e2e-admin-pass";

/* ------------------------------- phones ------------------------------- */

/**
 * Unique student phone per worker process (= per spec file) so the 60s OTP
 * resend cooldown can never reject a login — even when the same file is
 * rerun against a reused server. Canonical form: 98 + 912 + 7 digits.
 */
const runSeed = Date.now() % 10_000_000;
let phoneCounter = 0;

export function uniquePhone(): string {
  phoneCounter += 1;
  const tail = String((runSeed * 10 + phoneCounter) % 10_000_000).padStart(7, "0");
  return `98912${tail}`;
}

/** What a Persian user types: 0912… (the API normalizes to 98…). */
export const localPhone = (full: string): string => `0${full.slice(2)}`;

/* ---------------------------- log parsing ---------------------------- */

function readLog(): string {
  return existsSync(API_LOG) ? readFileSync(API_LOG, "utf8") : "";
}

/** All codes captured so far for a pattern (first capture group). */
function codesFor(pattern: string): string[] {
  return [...readLog().matchAll(new RegExp(pattern, "g"))].map((m) => m[1]);
}

const otpPattern = (phone: string): string => `OTP for \\+${phone}: (\\d{6})`;

function adminPattern(email: string): string {
  const escaped = email.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return `Admin code for ${escaped}: (\\d{6})`;
}

/**
 * Waits for at least `min` codes of a pattern in the API log and returns the
 * latest. `min` is snapshotted by the caller BEFORE the request that logs
 * the code — snapshotting after it races the API's stdout.
 */
async function waitCodeAtLeast(page: Page, pattern: string, min: number, label: string): Promise<string> {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    const codes = codesFor(pattern);
    if (codes.length >= min) return codes[codes.length - 1];
    await page.waitForTimeout(250);
  }
  throw new Error(`No ${label} appeared in the API log (pattern: ${pattern})`);
}

/* ------------------------------- logins ------------------------------- */

/** Full student OTP login through the real UI. Resolves on /#/dashboard. */
export async function loginStudent(page: Page, phone: string): Promise<void> {
  const pattern = otpPattern(phone);
  await page.goto("/#/login");
  await page.getByPlaceholder("09123456789").fill(localPhone(phone));
  // Snapshot the code count BEFORE the click that triggers the SMS code.
  const before = codesFor(pattern).length;
  await page.getByRole("button", { name: "دریافت کد تأیید" }).click();
  const code = await waitCodeAtLeast(page, pattern, before + 1, `OTP for ${phone}`);
  await page.locator('input[maxlength="6"]').fill(code);
  await page.getByRole("button", { name: "تأیید و ورود" }).click();
  await page.waitForURL(/\/#\/dashboard/);
  await expect(page.locator("h1")).toContainText("داشبورد");
}

/**
 * Admin e-mail + password + TOTP login through the real UI. The API logs
 * the current TOTP code when a login attempt arrives without one; the 30s
 * window can expire mid-submit, so a stale code is retried (a fresh code is
 * only logged after a password-only attempt, which the retry performs).
 * Resolves on /#/admin.
 */
export async function loginAdmin(page: Page): Promise<void> {
  const pattern = adminPattern(ADMIN_EMAIL);
  await page.goto("/#/login");
  await page.getByRole("button", { name: "کارکنان", exact: true }).click();
  await page.getByPlaceholder("you@raderah.ir").fill(ADMIN_EMAIL);
  await page.getByPlaceholder("••••••••").fill(ADMIN_PASSWORD);

  const totpInput = page.locator('input[maxlength="6"]');
  const submit = page.getByRole("button", { name: "ورود کارکنان" });

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const before = codesFor(pattern).length;
    await submit.click();
    await expect(totpInput).toBeVisible();
    const code = await waitCodeAtLeast(page, pattern, before + 1, `admin code for ${ADMIN_EMAIL}`);
    await totpInput.fill(code);
    await submit.click();
    // Success navigates away; a window rollover lands back on the TOTP step.
    try {
      await page.waitForURL(/\/#\/admin/, { timeout: 4_000 });
      return;
    } catch {
      // The 30s TOTP window rolled over — retry with a freshly logged code.
    }
  }
  throw new Error("Admin TOTP login kept failing — see the API log");
}
