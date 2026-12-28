# گزارش نهایی فاز صفر RadeRah — تکمیل، رفع نقص‌ها و راستی‌آزمایی

**تاریخ:** ۲۸ آذر / دسامبر ۲۰۲۶ — **شاخه:** `phase-0-foundation` — **کامیت نهایی:** `cb656e7`
**مخزن:** `ayysana/RadeRah-Site` (هنوز push نشده — طبق قید، هیچ push/merge/deploy انجام نشده است)

---

## تصمیم نهایی

# ✅ PHASE 0 READY FOR APPROVAL

تمام بررسی‌های قابل اجرا در این محیط **PASS** شده‌اند؛ تنها دو مورد به‌صورت صریح **UNVERIFIED** است (اجرا واقعی Docker Compose در این سندباکس و اجرای واقعی GitHub Actions روی گیت‌هاب) که هر دو مسیر دقیق و آمادهٔ تست برای آن‌ها فراهم شده است: job مخصوص `compose` در CI (بعد از push اجرا می‌شود) و دستورات دقیق ویندوز در بخش ۷.

---

## ۱. هر موردی که پیدا شد و نحوهٔ رفع آن

### ۱.۱. ساختار شاخه — چرا GitHub اکشن‌ها را پیدا نمی‌کرد (مهم‌ترین یافته)

**مشکل:** شاخهٔ `phase-0-foundation` به‌جای پروژه، **کل پوشهٔ خانگی محیط کاری** را در git نگه می‌داشت (۲۶۱ فایل):

| مسیر در شاخه | تعداد فایل | ماهیت |
| --- | --- | --- |
| `raderah/` | ۸۴ | پروژهٔ واقعی (تودرتو زیر `raderah/`) |
| `.env` | ۱ | فایل محلی سندباکس (فقط مسیر sqlite محلی — بدون هیچ رمز/اعتبارنامه) |
| `download/` ، `upload/` ، `upload_extracted/` ، `scripts/` ، `tool-results/` | ۱۴۲ | خروجی‌ها و ابزارهای محلی سندباکس |
| `.zcode-site.json` ، `.zcode-site/` ، `raderah-dev.log` | ۲۱ | فایل‌های پلتفرم/لاگ |

نتیجه: `.github/workflows/ci.yml` در مسیر `raderah/.github/workflows/ci.yml` بود و **GitHub هرگز آن را کشف نمی‌کرد** (workflows فقط از ریشهٔ مخزن خوانده می‌شوند).

**بررسی مخزن گیت‌هاب (فقط خواندنی، بدون push):** با GitHub API بررسی شد — روی `ayysana/RadeRah-Site` اصلاً شاخهٔ `phase-0-foundation` وجود ندارد؛ فقط `main` (کامیت `0d8f553` — پروژهٔ اصلی Vite در ریشه) و `radio-road-website-c5121` (نامرتبط با این پروژه) موجود است. یعنی این شاخه هرگز push نشده و مشکل «عدم کشف workflow» به محض push نسخهٔ تودرتو رخ می‌داد.

**رفع (کامیت `2d2652e`):** به‌جای `git subtree split` (که تاریخچهٔ مصنوعی می‌سازد)، ساختار با **یک کامیت انتقالی** اصلاح شد:
- کل پروژه با `git mv` از `raderah/` به ریشهٔ مخزن منتقل شد (rename خالص — `git log --follow` تاریخچه را کامل نشان می‌دهد).
- ۱۷۷ فایل آثار سندباکس از version control حذف شدند (فقط از git؛ روی دیسک دست‌نخورده ماندند).
- ریشهٔ شاخه اکنون دقیقاً: `.env.example`, `.github/`, `.gitignore`, `README.md`, `apps/`, `docker-compose.yml`, `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`.
- `main` دست نخورد؛ تاریخچهٔ شاخه حفظ شد (`3008ad5` پدرِ کامیت جدید است).

**صحت‌سنجی round-trip:** از bundle کلون شد و `.github/workflows/ci.yml` در ریشه تأیید شد.

### ۱.۲. باگ اعتبارسنجی CORS — عبور wildcard با فاصله (مورد اصلی شما)

**مشکل:** در `env.validation.ts` چک production دقیقاً `CORS_ORIGIN === '*'` بود؛ یعنی مقدار `" * "` (با فاصله) از validation رد می‌شد، اما در `app.setup.ts` که قبل از استفاده trim می‌کند، به یک **سیاست wildcard کامل** تبدیل می‌شد. باگ امنیتی واقعی در production.

**رفع (کامیت `ffc2814`):**
- `CORS_ORIGIN` پیش از validation با `@Transform` نرمال (trim) می‌شود و مقدار نرمال‌شده همان چیزی است که برنامه استفاده می‌کند.
- تابع `parseCorsOrigins()` به‌عنوان **تنها منبع تجزیهٔ مشترک** بین validation بوت و `app.setup.ts` استخراج شد — لیست runtime هرگز از چیزی که validate شده واگرا نمی‌شود.
- در production رد می‌شود: `"*"`، `" * "` (padded)، و هر لیستی که **شامل** wildcard پدشده باشد (مثل `https://x.ir, * `).
- مقدار خالی/فقط‌فاصله هم رد می‌شود (در غیر این صورت CORS بی‌صدا غیرفعال می‌شد).
- در development مقدار `" * "` مجاز است و به‌درستی به wildcard تبدیل می‌شود (رفتار پیشین حفظ شد).
- ۸ تست جدید (مجموع ۲۴ تست unit).

**تست زنده (علاوه بر unit):** بوت API با `NODE_ENV=production CORS_ORIGIN=' * '` → فرآیند با پیام دقیق `CORS_ORIGIN="*" is not allowed in production` از راه خارج شد (fail-fast).

### ۱.۳. شکنندگی محیط تست‌های e2e

**مشکل:** `test/setup-env.ts` مقدارها را با `??=` تنظیم می‌کرد. اگر میزبان متغیر `DATABASE_URL` را از قبل export کرده باشد (در همین سندباکس: `file:/home/z/my-project/db/custom.db`)، آن مقدار به validation بوت نشت می‌کرد و کل مجموعه e2e قبل از تست اول کرش می‌کرد (عملاً همین اتفاق افتاد).

**رفع (کامیت `cb656e7`):** تخصیص قطعی placeholder ها؛ مجموعه تست‌ها نسبت به محیط میزبان hermetic شد. (مجموعه e2e همان‌طور که در طراحی است PrismaService را mock می‌کند و placeholder فقط shape-validate می‌شود.)

### ۱.۴. آسیب‌پذیری HIGH در `effect` (بستهٔ انتقالی Prisma CLI)

- مسیر: `apps/api > @prisma/client > prisma > @prisma/config > effect` — ReDoS در `Schema.TemplateLiteral` (GHSA).
- نسخهٔ آسیب‌پذیر `<=3.22.0`، اصلاح‌شده `>=3.22.1`. `@prisma/config@7.10.1` دقیقاً `3.20.0` را pin کرده — و بررسی نشان داد **حتی Prisma 8.0.1 هم همان 3.20.0 را pin کرده است**؛ پس upgrade عادی ممکن نیست.
- **رفع:** override با `effect: ^3.22.1` → نسخهٔ `3.22.6` نصب شد. فقط ابزار dev (پارس config در CLI پراسیما) — در runtime API استفاده نمی‌شود.

### ۱.۵. آسیب‌پذیری HIGH در `mysql2` (بستهٔ انتقالی Prisma CLI)

- مسیر: `apps/api > @prisma/client > prisma > mysql2` — تزریق SQL در حالت `NO_BACKSLASH_ESCAPES` (GHSA).
- `prisma@7.10.1` دقیقاً `3.24.4` را pin کرده. **رفع:** override با `mysql2: ^3.25.0` → نسخهٔ `3.27.0` نصب شد. این بسته فقط برای کانکتور MySQL پراسیما است؛ **runtime این پروژه فقط PostgreSQL است** و mysql2 هرگز connect نمی‌شود.

### ۱.۶. `pnpm.overrides` در package.json نادیده گرفته می‌شد

- pnpm 12 دیگر فیلد `pnpm` در `package.json` را نمی‌خواند (هشدار واقعی هنگام نصب: *“The 'pnpm' field in package.json is no longer read by pnpm”*). خانهٔ جدید تنظیمات `pnpm-workspace.yaml` است (همان‌جا که `allowBuilds` هست).
- **رفع:** overrides به `pnpm-workspace.yaml` منتقل شد (با کامنت توضیحی شامل دلیل و یادآوری حذف پس از انتشار نسخهٔ اصلاح‌شدهٔ Prisma) و lockfile بازتولید شد.

### ۱.۷. موارد بررسی‌شده و عمداً دست‌نخورده (با دلیل)

| مورد | تصمیم | دلیل |
| --- | --- | --- |
| هشدار peer `chokidar ^6` از `@angular-devkit/core@22.3.0` (زیر `@nestjs/cli` — dev) | نگه‌داشتن | pre-existing است (روی lockfile قبلی هم بود — با آزمون واقعی تأیید شد)، فقط هشدار است، نصب را نمی‌شکند و override کردنش ریسک ناسازگاری با `c12/prisma` دارد. صرفاً ابزار dev. |
| ۴ آسیب‌پذیری `react-router` (۱ high + ۳ moderate) | نگه‌داشتن + برنامهٔ رفع | فقط در 7.18.x اصلاح شده‌اند = مهاجرت major v6→v7 که صریحاً خارج از فاز صفر است (بند ۴ همین گزارش). |
| ارتقای `@types/node` 24→26، `@vitejs/plugin-react` 4→6، `prisma` 7→8، `typescript` →7، `react` 18→19، `vite` 6→8، `tailwindcss` 4.3.3→4.3.5 | نگه‌داشتن | همه یا major هستند یا هیچ اثر امنیتی ندارند؛ ارتقای tailwind می‌توانست هش بایت‌به‌بایت CSS را تغییر دهد. |

### ۱.۸. تفاوت هش باندل JS (شفاف‌سازی، نه خطا)

خروجی build وب: `index-DoYQ-dDP.css` **بایت‌به‌بایت با baseline یکسان** است، اما JS الان `index-NK0eW0_L.js` است (قبلاً `index-CyCh69D4.js`). علت شفاف است: ارتقای امنیتی `react-router-dom` به 6.30.6 در کامیت `3008ad5` — که خودِ شما خواسته بودید. تمام ۲۸ فایل `apps/web/src` فقط rename صفردرصد هستند (با `git diff -M` تأیید شد)؛ هیچ سورس فرانت‌اندی تغییر نکرده.

---

## ۲. فایل‌های تغییریافته و هدف هرکدام

| کامیت | فایل | هدف |
| --- | --- | --- |
| `2d2652e` | کل درخت | انتقال پروژه از `raderah/` به ریشه (rename خالص، حفظ تاریخچه) + حذف ۱۷۷ فایل آثار سندباکس از git |
| `ffc2814` | `apps/api/src/config/env.validation.ts` | نرمال‌سازی trim، تابع `parseCorsOrigins`، رد wildcard پدشده/لیست شامل wildcard در production، رد مقدار خالی |
| `ffc2814` | `apps/api/src/app.setup.ts` | استفاده از همان `parseCorsOrigins` مشترک — هم‌ارزی runtime و validation |
| `ffc2814` | `apps/api/src/config/env.validation.spec.ts` | +۸ تست (جمع ۲۴) |
| `cb656e7` | `pnpm-workspace.yaml` | overrides امنیتی `effect`/`mysql2` + مستندسازی |
| `cb656e7` | `pnpm-lock.yaml` | بازتولید (effect 3.22.6، mysql2 3.27.0) |
| `cb656e7` | `apps/api/test/setup-env.ts` | محیط hermetic برای e2e |

فایل‌های `apps/web/src/**`، صفحات، محتوا و استایل‌ها: **صفر تغییر محتوا**.

---

## ۳. نتایج واقعی بررسی‌ها (PASS / FAIL / UNVERIFIED)

همهٔ دستورات در **کلون تازه** از شاخهٔ نهایی (`final-clone` از کامیت `cb656e7`) و همچنین در کلون کاری اجرا شده‌اند. خروجی‌ها عیناً:

| # | بررسی | وضعیت | شواهد (خروجی واقعی) |
| --- | --- | --- | --- |
| ۱ | `pnpm install --frozen-lockfile` | ✅ PASS | `Packages: +481 (100% downloaded)` / `Lockfile is up to date` — دو بار (کلون اول + کلون تازه نهایی) |
| ۲ | `pnpm --filter @raderah/api lint` (oxlint) | ✅ PASS | `Found 0 warnings and 0 errors.` |
| ۳ | `pnpm --filter @raderah/api typecheck` | ✅ PASS | `tsc --noEmit` بدون خطا |
| ۴ | تست‌های unit | ✅ PASS | `Test Files 3 passed (3)` — `Tests 24 passed (24)` |
| ۵ | تست‌های e2e | ✅ PASS | `Test Files 1 passed (1)` — `Tests 3 passed (3)` |
| ۶ | build کامل (`pnpm build`) | ✅ PASS | `apps/web build: Done` + `apps/api build: Done`؛ `dist/main.js` تولید شد |
| ۷ | `pnpm typecheck` (روت، هر دو پکیج) | ✅ PASS | خروجی ۰ |
| ۸ | `prisma validate` | ✅ PASS | `The schema at prisma/schema.prisma is valid 🚀` |
| ۹ | `prisma migrate deploy` (دستور CI) | ✅ PASS | `20261227214459_init … All migrations have been successfully applied.` |
| ۱۰ | drift check (دستور CI) | ✅ PASS | `prisma migrate diff --from-config-datasource --to-schema … --exit-code` → `No difference detected.` خروجی ۰ |
| ۱۱ | جداول پس از migration | ✅ PASS | `_prisma_migrations, audit_logs, users` — و `20261227214459_init [applied]` |
| ۱۲ | `prisma migrate dev` روی دیتابیس تازه (مسیر README) | ✅ PASS | `Your database is now in sync with your schema.` (شامل ساخت shadow DB) |
| ۱۳ | لایونس با دیتابیس واقعی | ✅ PASS | `GET /api/v1/health` → HTTP 200، `{"status":"ok","service":"raderah-api",…}` |
| ۱۴ | ردینس با دیتابیس واقعی | ✅ PASS | `GET /api/v1/health/ready` → HTTP 200، `checks.database: "up"` (اتصال واقعی PG) |
| ۱۵ | ردینس هنگام قطع دیتابیس | ✅ PASS | پس از توقف PostgreSQL: HTTP 503، `checks.database: "down"`؛ لایونس همچنان 200 |
| ۱۶ | fail-fast: production + `CORS_ORIGIN=' * '` | ✅ PASS | بوت رد شد: `CORS_ORIGIN="*" is not allowed in production…` |
| ۱۷ | fail-fast: `DATABASE_URL` خالی | ✅ PASS | بوت رد شد: `property DATABASE_URL has failed… matches, isNotEmpty` |
| ۱۸ | رفتار CORS در dev با `" * "` | ✅ PASS | هدر `Access-Control-Allow-Origin` با origin درخواست (allow-all نرمال‌شده) |
| ۱۹ | dev سرور وب | ✅ PASS | `http://localhost:3000 → HTTP 200` با عنوان فارسی سایت (bind روی localhost) |
| ۲۰ | هش باندل وب | ✅ PASS | CSS یکسان با baseline (`index-DoYQ-dDP.css`)؛ JS متفاوت به‌علت ارتقای امنیتی router (توضیح در ۱.۸) |
| ۲۱ | `pnpm audit --audit-level critical` (دروازهٔ CI) | ✅ PASS | **کد خروج 0** (بدون critical) |
| ۲۲ | اعتبار YAML دو فایل | ✅ PASS | parse موفق با PyYAML |
| ۲۳ | نسخهٔ اکشن‌های CI روی GitHub | ✅ PASS | `actions/checkout@v7` (وجود دارد، آخرین v7.0.1)، `actions/setup-node@v7` (v7.2.0)، `pnpm/action-setup@v6` (v6.1.1) |
| ۲۴ | فلاگ‌های `prisma migrate diff` در CI | ✅ PASS | `--from-config-datasource` و `--exit-code` در پراسیما 7.10.1 موجود و اجرا شدند |
| ۲۵ | **اجرا واقعی `docker compose up --wait`** | ⚠️ UNVERIFIED | Docker در این سندباکس در دسترس نیست (`docker: command not found`). جبران: (الف) بررسی کامل فایل، (ب) job «Docker Compose — up --wait» در CI بعد از push اجرا می‌شود، (ج) دستورات ویندوز در بخش ۷. **ادعایی دربارهٔ اجرای Docker مطرح نشده است.** |
| ۲۶ | **اجرای واقعی GitHub Actions روی گیت‌هاب** | ⚠️ UNVERIFIED | نیازمند push است که بدون اجازهٔ شما انجام نمی‌شود. workflow در ریشه است، YAML معتبر است، اکشن‌ها موجودند و هر پنج job روی همان دستوراتی که محلی PASS شده‌اند بنا شده‌اند. شاخه برای تست فوری پس از تأیید شما آماده است. |

**دربارهٔ PostgreSQL:** به‌جای Docker، برای بندهای ۹ تا ۱۸ یک **PostgreSQL واقعی 18.7** (باینری‌های رسمی، همان نسخهٔ major کانتینر `postgres:18-alpine`) روی همان port 5432 و با همان اعتبارنامه‌های `.env.example` اجرا شد و همهٔ بررسی‌های دیتابیس/سلامت واقعاً روی آن انجام گرفت.

---

## ۴. آسیب‌پذیری‌های باقی‌مانده (بعد از اصلاحات: ۶ → ۴)

دو مورد HIGH (effect و mysql2) به‌طور کامل رفع شد (بند ۱.۴ و ۱.۵). باقی‌مانده — همگی در یک بسته، همگی فقط با مهاجرت major قابل رفع:

| شدت | بسته / نسخه | GHSA | شرح | اصلاح رسمی |
| --- | --- | --- | --- | --- |
| HIGH | `react-router 6.30.6` | GHSA-x8j4-g9rr-8j87 | ReDoS چندجمله‌ای در `matchPath`/`matchRoutes` (trailing-slash) | ≥7.18.3 |
| MODERATE | `react-router 6.30.6` | GHSA-wrjc-x8rr-h8h6 | Open redirect با backslash در `<Link>`/`useNavigate` | ≥7.18.0 |
| MODERATE | `react-router 6.30.6` | GHSA-337j-9hxr-rhxg | تزریق constructor از `deserializeErrors()` — فقط **SSR hydration** | ≥7.18.0 |
| MODERATE | `react-router 6.30.6` | GHSA-7m2v-44vx-v55w | Open redirect با تب در `redirect()` | ≥7.18.3 |

**ارزیابی ریسک فعلی (واقع‌بینانه):**
- این سایت یک SPA سمت کلاینت است؛ SSR ندارد → مورد سوم اساساً در این معماری قابل بهره‌برداری نیست.
- مسیرهای Router همگی استاتیک‌اند (۱۸ `<Route>` ثابت) و هیچ مسیری از ورودی کاربر ساخته نمی‌شود → سطح حملهٔ ReDoS/redirect بسیار محدود است.
- اینترنت‌روی‌فاز (auth و ورودی‌های کاربر) هنوز پیاده نشده و در فازهای بعد ساخته می‌شود.

**برنامهٔ رفع مشخص (پیشنهاد برای ابتدای فاز ۱ یا یک task مستقل پیش از آن):**
1. یک شاخهٔ مجزا `chore/react-router-v7`؛ ارتقای `react-router-dom` به `^7.18.8` (آخرین 7.x).
2. تغییر import ها طبق راهنمای رسمی v6→v7 (`react-router-dom` → `react-router`، حذف `BrowserRouter` و… — پروژه فقط Router/Link/Route استفاده می‌کند؛ حجم تغییر کم است).
3. اجرای typecheck + build + مقایسهٔ خروجی صفحات (اسکرین‌شات‌های موجود در `download/phase0-web-*.png` مرجع مقایسه‌اند).
4. بعد از merge، دروازهٔ CI را از `critical` به `high` ارتقا دهید تا این کلاس یافته‌ها به‌صورت خودکار مسدود شوند.

نکته: هشدار peer `chokidar` (بند ۱.۷) آسیب‌پذیری نیست و در شمار نمی‌آید.

---

## ۵. وضعیت Docker و GitHub Actions

**Docker Compose:**
- فایل `docker-compose.yml` در بازرسی کامل: ایمیج `postgres:18-alpine`، ولیوم در مسیر صحیح `/var/lib/postgresql` (رفع مشکل PGDATA نسخهٔ ۱۸ در کامیت قبلی)، پورت فقط `"127.0.0.1:5432:5432"` (غیرقابل‌دسترس از بیرون ماشین)، healthcheck با `pg_isready`، الزام `POSTGRES_PASSWORD` با خطای روشن.
- اجرای واقعی آن در این محیط ممکن نبود (Docker ندارد) → **UNVERIFIED محلی، صادقانه**. اما: job `compose` در CI دقیقاً `docker compose up -d --wait` + `pg_isready` را اجرا می‌کند؛ به‌محض push تأیید می‌شود.

**GitHub Actions:**
- ریشهٔ مشکل (workflow زیر `raderah/`) کاملاً رفع شد؛ `ci.yml` حالا در ریشهٔ شاخه است.
- YAML معتبر؛ هر سه اکشن با تگ‌های موجود (v7/v7/v6)؛ پنج job: `web`، `api`، `db` (PostgreSQL 18 + migrate deploy + drift check)، `compose`، `audit`.
- اجرای واقعی روی گیت‌هاب فقط بعد از push شما انجام می‌شود → **UNVERIFIED تا آن لحظه**.

---

## ۶. وضعیت نهایی Git

| مورد | مقدار |
| --- | --- |
| شاخهٔ کار | `phase-0-foundation` |
| کامیت سرِ شاخه | `cb656e7` — `fix(phase-0): pin vulnerable Prisma CLI transitives; make e2e env hermetic` |
| کامیت‌های جدید این دور | `2d2652e` (بازآرایی ساختار)، `ffc2814` (نرمال‌سازی CORS)، `cb656e7` (override ها + e2e) |
| `main` محلی | `c370b8f` — **دست‌نخورده** |
| وضعیت working tree | کلون‌های کاری: کاملاً clean. مخزن سندباکس روی `main` به‌همراه فایل‌های untracked (وضعیت همیشگی این محیط — فایل‌های پروژه در `raderah/` متعلق به شاخهٔ فاز صفرند؛ ربطی به شاخهٔ نهایی ندارد) |
| merge/push/deploy | **هیچ‌کدام انجام نشده** (طبق قید) |
| Bundle | `download/raderah-phase-0-round2.bundle` — شامل کل تاریخچهٔ `phase-0-foundation`؛ با `git bundle verify` و کلون آزمایشی صحت‌سنجی شد |

**نکتهٔ مهم دربارهٔ ادغام آینده (باید بدانید):** تاریخچهٔ این شاخه (که از snapshot های محلی ساخته شده) با `main` گیت‌هاب (کامیت `0d8f553`) **هم‌خانواده نیست** (unrelated histories). پس از تأیید و push، PR دیتابیلی درست نشان می‌دهد اما برای ادغام در `main` دو راه دارید: (۱) **squash-merge** در UI گیت‌هاب (پیشنهاد من — درخت نهایی تمیز و تک‌کامیت) یا (۲) merge محلی با `--allow-unrelated-histories`. تصمیم با شماست؛ در هر دو حالت فایل‌های نهایی ریشهٔ مخزن همان monorepo فاز صفر خواهد بود.

همچنین: در تاریخچهٔ قدیمی شاخه، فایل `.env` سندباکس (فقط با `DATABASE_URL=file:/home/z/my-project/db/custom.db` — بدون هیچ رمز یا اعتبارنامه) وجود دارد که در `2d2652e` از tracking حذف شد؛ با حفظ تاریخچه، در کامیت‌های قدیمی باقی می‌ماند. چون هیچ سِکریتی ندارد، چرخش رمز لازم نیست.

---

## ۷. دستورات دقیق ویندوز (برای موارد UNVERIFIED و تست محلی)

### ۷.۱. دریافت شاخه از bundle و push (فقط بعد از تأیید شما)

```powershell
# در کلون محلی‌تان از ayysana/RadeRah-Site
cd R:\RadeRah-Site
git fetch C:\path\to\raderah-phase-0-round2.bundle phase-0-foundation:phase-0-foundation
git checkout phase-0-foundation
git log --oneline -4          # باید cb656e7 را ببینید

# تست محلی (قبل از push هر چه می‌خواهید اجرا کنید):
corepack enable
pnpm install --frozen-lockfile
copy .env.example .env
copy apps\api\.env.example apps\api\.env
# در .env و apps\api\.env رمزها را یکسان تغییر دهید
pnpm --filter @raderah/api db:generate
pnpm typecheck; pnpm test; pnpm test:e2e; pnpm build
pnpm audit --audit-level critical     # باید کد 0 برگرداند

# پس از تأیید شما:
git push -u origin phase-0-foundation
```

### ۷.۲. تست واقعی Docker Compose (همان job سی‌آی، روی ماشین شما)

```powershell
cd R:\RadeRah-Site
copy .env.example .env         # و رمز POSTGRES_PASSWORD را عوض کنید
# در apps\api\.env هم همان رمز را بگذارید
docker compose up -d --wait
docker compose ps                          # STATUS باید healthy باشد
docker compose exec -T db pg_isready -U raderah -d raderah   # باید "accepting connections"
netstat -ano | findstr 5432                # باید فقط 127.0.0.1:5432 را ببینید

# migration روی کانتینر واقعی:
$env:DATABASE_URL="postgresql://raderah:رمز-شما@localhost:5432/raderah"
pnpm --filter @raderah/api db:generate
pnpm --filter @raderah/api db:migrate      # یا db:deploy

# در ترمینال دوم — اندپوینت‌های سلامت:
pnpm --filter @raderah/api start:prod
curl http://localhost:4000/api/v1/health
curl http://localhost:4000/api/v1/health/ready    # 200 و database:"up"

docker compose down
```

### ۷.۳. پس از push — لینک اجرای CI

به `https://github.com/ayysana/RadeRah-Site/actions` بروید؛ پنج job باید سبز شوند. اگر job `compose` یا `db` خطا داد، همان لحظه خروجی‌اش را برایم بفرستید تا رفعش کنم.

---

## ۸. جمع‌بندی

- **۸ یافتهٔ این دور** شناسایی و مدیریت شد: ۶ مورد رفع کامل، ۱ مورد (chokidar peer) با دلیل نگه داشته شد، ۱ مورد (۴ آسیب‌پذیری react-router) با برنامهٔ رفع دقیق به فاز بعد منتقل شد.
- **هر ادعایی در این گزارش با خروجی واقعی دستور پشتیبانی می‌شود**؛ دو مورد UNVERIFIED با دلیل و دستور دقیق مشخص شده‌اند.
- شاخه برای push و تست فوری CI آماده است — فقط منتظر تأیید شما.

# ✅ PHASE 0 READY FOR APPROVAL
