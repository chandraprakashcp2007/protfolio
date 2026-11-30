# Start here — Portfolio CMS

This update extends the existing Node.js portfolio and keeps its design, navigation, intro, owner password/session flow, and original photographs. The CMS has no added npm dependencies.

## What the owner can manage

Use the lock icon to open Owner Studio. Manage profile/about/contact/social links, projects and galleries, certifications, internships, skills/categories, education, achievements, resume, and uploaded media. Entries can be drafted, published, edited, removed, searched, filtered, sorted, and reordered. Only published collection entries appear publicly. Profile edits are drafts until published.

Uploads accept PDF, JPEG, PNG, WebP, or GIF. PDFs are limited to 15 MB; images to 8 MB. Uploads use server-generated object names and MIME/signature checks. Original files under `originals/` are never written or replaced.

## Supabase setup (recommended for production and required for Vercel persistence)

1. **Back up first.** In Supabase, create/download a database backup and record any existing storage contents. This migration is additive and leaves `portfolio.owner_site_content` untouched, but keep a recoverable backup before applying schema changes.
2. Open the Supabase project's **SQL Editor** and run these files, in order:
   - `supabase/migrations/001_portfolio_owner_tables.sql` (if not already applied)
   - `supabase/migrations/002_portfolio_cms.sql`
3. In **Project Settings → API → Exposed schemas**, add `portfolio`. Save the change.
4. In your hosting provider's server-side environment settings, set:
   - `SUPABASE_URL` — the project URL
   - `SUPABASE_SERVICE_ROLE_KEY` — the service-role key, marked secret/sensitive
   - `OWNER_PASSWORD_HASH` (preferred) or `OWNER_PASSWORD`
   - `SESSION_SECRET` — a random secret of at least 32 characters
5. Redeploy/restart. Check `/api/health`. It must report `"ok": true`, `"storage": "supabase"`, and `"storageReachable": true`. The health check verifies the CMS tables and storage API as well as the existing content table.
6. Sign in with the existing owner login and verify a draft, published entry, and test upload. Remove the test entry/file before using real content.

The service-role key is used only by the Node server. Do not put it in `public/`, HTML, browser JavaScript, or a `NEXT_PUBLIC_*` variable. The `portfolio-public` bucket is public-read so published portfolio images/documents work for visitors; writes and deletes are server-side only. Private owner tables have RLS enabled and no browser-role policies.

## Local development

Node.js 20+ is required. With no Supabase variables, the server uses `data/content.json` and stores uploads beneath `data/uploads/`. Configure the owner password and session secret in the process environment or via `node --env-file=.env server.js`; never commit `.env`:

```sh
npm test
SESSION_SECRET="$(node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))")" \
OWNER_PASSWORD="choose-a-long-local-password" node server.js
```

Open `http://localhost:3000`. To use Supabase locally, configure `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in the same server environment. A Vercel deployment without Supabase deliberately refuses saves and displays the setup instructions; it does not pretend data was saved.

## Backup and rollback

- **Before upgrades:** take a Supabase backup (or a database dump including schema `portfolio`) and preserve any existing bucket objects. For local file mode, stop the server and back up `data/content.json` and `data/uploads/`.
- **App rollback:** redeploy the previous app release. The v2 database migration is additive; old code continues to use `owner_site_content`. Do not remove the new tables or bucket just to roll back application code.
- **Database rollback:** restore the pre-migration backup only if a full database rollback is necessary and after reviewing the data written since that backup. The migration intentionally has no automatic `DROP` rollback because that could erase newly entered CMS content. If cleanup is explicitly desired, first export CMS entries and media, then remove only `portfolio.owner_portfolio_items`, `portfolio.owner_media_assets`, and the dedicated `portfolio-public` bucket after confirming its objects are backed up. Do not drop the pre-existing owner tables or `portfolio` schema.

## Known pending production checks

The repository tests exercise local and mocked-Supabase CRUD, authentication, publishing, file signature checks, asset reads/deletes, and missing-database errors. A live Supabase project and hosting credentials are not present in this workspace, so you must still run the migration and confirm `/api/health` and a test upload against your own project before launch. The contact form remains a preview and does not send email.
