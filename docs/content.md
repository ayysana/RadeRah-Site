# Educational Files & Articles (Phase 4)

RadeRah's content library exposes two public sections:

- **فایل‌های آموزشی** — `/files`
- **مقالات و محتوای آموزشی** — `/articles` and `/articles/:slug`

Both are backed by real database records, real object storage and
server-side authorization.

## Database models

| Model | Purpose |
|-------|---------|
| `ContentCategory` | Shared taxonomy for articles and files, separated by `kind` (`ARTICLE` / `FILE`) |
| `EducationalFile` | Uploaded file metadata, storage key, access policy, download count |
| `Article` | Article content (sanitized HTML), cover image, tags, SEO fields, status, view count |

Migration: `apps/api/prisma/migrations/*_phase4_content_files_articles`.

## Storage

`apps/api/src/storage/storage.service.ts` is an object-storage facade:

- **`STORAGE_DRIVER=s3`** — any S3-compatible bucket via `@aws-sdk/client-s3`
  (ArvanCloud, AWS, MinIO). Configure `S3_ENDPOINT`, `S3_REGION`,
  `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`,
  `S3_FORCE_PATH_STYLE`.
- **`STORAGE_DRIVER=local`** — writes under `STORAGE_LOCAL_DIR` (development
  and tests only).

Uploads are written under generated keys (`files/YYYY/MM/<random>.<ext>`,
`articles/YYYY/MM/<random>.<ext>`). Client filenames are sanitized and never
used as storage paths.

### Secure, time-limited downloads

- `POST /api/v1/files/:id/download-link` enforces the access policy and
  returns `{ url, expiresAt, fileName, mimeType, sizeBytes }`.
- S3: the URL is a presigned `GetObject` URL (`STORAGE_DOWNLOAD_TTL_SECONDS`,
  default 120s) with `ResponseContentDisposition: attachment`.
- Local: the URL is `/api/v1/files/local-download?key=…&expires=…&sig=…`
  signed with HMAC-SHA256 using `APP_SECRET`; tampered or expired links are
  rejected with `403`.

### Upload validation

`apps/api/src/common/file-signature.ts` validates every upload by its real
magic bytes (never trusting the client MIME type alone):

- Educational files: `pdf`, `docx`, `xlsx`, `pptx`, `zip`, `png`, `jpg`,
  `jpeg`, `webp`, `mp4` (size ≤ `STORAGE_MAX_FILE_MB`).
- Article images: `png`, `jpg`, `jpeg`, `webp` (size ≤ `STORAGE_IMAGE_MAX_MB`).

## Access policies

`EducationalFile.access`:

- `PUBLIC` — anyone can download.
- `ENROLLED` — requires an active enrollment in the linked course (or any
  active enrollment if the file has no linked course). Guests and unenrolled
  students receive `403`.

## Articles

- Content is HTML authored by staff and sanitized on write **and** on read
  (`apps/api/src/common/sanitize.ts`) with a strict tag/attribute allowlist;
  scripts, event handlers and `javascript:` URLs are removed.
- Cover images are uploaded via `POST /api/v1/admin/articles/images` and
  served through `GET /api/v1/content/image?key=…` (local stream or S3
  presigned redirect).
- Tags are stored as a Postgres text array; filtering by tag uses `tags has`.
- Related articles are computed from shared category/tags.
- SEO metadata: `seoTitle`, `seoDescription`.
- Status lifecycle: `DRAFT` → `PUBLISHED` → `ARCHIVED`.

## API endpoints

### Public

| Method | Path | Notes |
|--------|------|-------|
| `GET` | `/api/v1/content/categories?kind=FILE\|ARTICLE` | Active categories |
| `GET` | `/api/v1/content/image?key=…` | Serves article images |
| `GET` | `/api/v1/files` | Published files (filters: `category`, `subject`, `courseId`, `search`, pagination) |
| `GET` | `/api/v1/files/:id` | File detail + `canDownload` |
| `POST` | `/api/v1/files/:id/download-link` | Signed download link |
| `GET` | `/api/v1/files/local-download` | Local signed download |
| `GET` | `/api/v1/articles` | Published articles (filters: `category`, `tag`, `search`, pagination) |
| `GET` | `/api/v1/articles/:slug` | Article detail + related |

### Admin (EDITOR+, `SessionGuard` + `RolesGuard`)

| Method | Path | Notes |
|--------|------|-------|
| `GET/POST` | `/api/v1/admin/files` | List / multipart upload (`file` field) |
| `GET/PATCH/DELETE` | `/api/v1/admin/files/:id` | Detail / update / delete (ADMIN) |
| `POST` | `/api/v1/admin/files/:id/publish` | Publish |
| `POST` | `/api/v1/admin/files/:id/archive` | Archive |
| `GET/POST` | `/api/v1/admin/articles` | List / create |
| `GET/PATCH/DELETE` | `/api/v1/admin/articles/:id` | Detail / update / delete (ADMIN) |
| `POST` | `/api/v1/admin/articles/:id/publish` | Publish |
| `POST` | `/api/v1/admin/articles/:id/archive` | Archive |
| `POST` | `/api/v1/admin/articles/images` | Upload image (`image` field) |
| `GET/POST` | `/api/v1/admin/content/categories` | List / create categories |
| `PATCH/DELETE` | `/api/v1/admin/content/categories/:id` | Update / delete (ADMIN) |

## Existing article content

The repository contained no pre-existing article records or uploaded files
(only the static course/seminar demo data in `src/lib/data.ts`, which is
unchanged). Nothing was replaced or overwritten; the CMS starts empty and
content is authored through the admin API/panel.

## Tests

- `apps/api/src/common/sanitize.spec.ts`
- `apps/api/src/common/file-signature.spec.ts`
- `apps/api/test/content.e2e-spec.ts` — upload/publish/download, magic-byte
  rejection, ENROLLED access, article CRUD/sanitization/related, RBAC, image
  upload, category management.
- `src/lib/content.spec.ts` — frontend API client.

## Importing existing articles (Phase 9)

Admins can select **بارگذاری ZIP** in the articles panel to create a draft from
an archive containing one `metadata.json` and its referenced HTML and images.
The archive may contain a single enclosing folder. Metadata requires `title`
and may specify `slug`, `description`, `file` (defaults to `index.html`), and
`cover`. Local PNG, JPEG, and WebP images are uploaded to article storage;
supported SVG illustrations are converted to PNG. SVGs with external references
or embedded active content are rejected. Interactive scripts are not imported. The HTML is sanitized using
the normal article rules. Review the draft and publish it from the panel.
The production API image configures font discovery and includes Noto Sans
Arabic for Persian text in SVGs.
After changing the runtime fonts, replace existing articles from their ZIPs to
regenerate previously converted images.
To refresh an existing article, use **جایگزینی با ZIP** on that article. This
replaces its title, body, description and supplied cover while keeping its URL,
publication status, author, category, tags and view count.
ZIP uploads are limited to 25 MiB compressed and 40 MiB uncompressed.

The owner's existing articles do not need to be re-typed into the editor. Put
one `.html` file per article in a folder and run:

```bash
cd apps/api
node dist/scripts/import-articles.js --dir ./content/articles --category "راهنمای مطالعه" \
  --author-email editor@raderah.ir --publish --dry-run   # preview first, then drop --dry-run
```

Each file may start with a front-matter comment (`title`, `slug`, `excerpt`,
`tags`, `category`, `seoTitle`, `seoDescription`, `published`); the rest is the
body. Bodies pass through the same HTML sanitizer as the admin editor, slugs
default to the file name, the category is created on first use, and re-running
skips articles whose slug already exists (`--overwrite` updates them). The
command never deletes anything.
