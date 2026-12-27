# Chandra Prakash — Portfolio

A cinematic red-and-black portfolio with a responsive Owner Studio CMS. Node.js (20+) app with no runtime npm dependencies and no build step (`playwright-core` is used only by the browser tests).

## Features

- Existing intro animation, navigation, responsive portfolio design, and original photographs are retained.
- Server-side owner authentication: scrypt password verification, HttpOnly/SameSite session cookie, CSRF validation, login rate limiting, and logout.
- Owner Studio content management for profile/about/contact/social links, projects and galleries, certifications, internships, skills/categories, education, achievements, resume, and media.
- Draft/publish controls, CRUD, search, filters, sorting, drag ordering, upload progress/previews, and delete confirmation.
- Public sections render published content only. A section and its menu entry stay hidden until something is published in it.
- Links are validated on the server (`lib/validation.js`): `github.com/me` becomes `https://github.com/me`; `javascript:`, `http:` and malformed addresses are refused with a message next to the field.
- Certificate carousel and resume section with real PDF/image previews (self-hosted pdf.js in `public/vendor/pdfjs`), full-size viewer and downloads.
- Contact form stored in the Owner Studio inbox (unread count, read/unread, reply, archive, delete). Even a one-word message is accepted. Optional email alerts through Resend, with the status shown on each message and a retry button. Protected by validation, a honeypot and a limit of 5 messages per hour per connection.
- CP brand assets in `public/assets/brand` (`cp-mark-*.webp` for dark backgrounds, `cp-monogram.svg` for any size or background), `public/favicon.svg`; the untouched source is `originals/cp-logo-original.png`.
- `public/assets/portrait-hd.webp` is cut out again from `originals/original-photo.jpeg`; the earlier `portrait.webp` had lost part of the shoulder, collar and sleeve.
- Skills are drawn as IC packages, grouped by category. Until skills are published, the profile focus areas fill the board without levels.
- Interactive processor floorplan, neural network and a walkthrough of how an LLM works. These are illustrations; no AI service is called.
- Uploads are server-controlled. PDFs (15 MB max) and JPEG/PNG/WebP/GIF images (8 MB max) are type/signature checked.
- Supabase mode stores collections and media metadata in the `portfolio` schema and file objects in the public-read `portfolio-public` bucket. The service-role key stays on the server. Local mode uses `data/content.json` and `data/uploads/`.

## Limitations

- Skills are calculated from published projects plus your own skill entries every time they are read (`lib/skills.js`); nothing is copied. Known technologies, spelling variants and categories are in `lib/technologies.json`.
- Uploaded photos keep their original. The page uses resized WebP copies made in the browser. The original's address is never included in public content.
- `POST /api/preview` returns the public page with unsaved changes applied and stores nothing.
- A message is stored first; only then is the email alert tried, separately. Each submission has an ID, so a repeat after a lost answer is never stored or emailed twice. Alerts need `RESEND_API_KEY` (see START_HERE.md); a failed alert is recorded on the message and can be retried.
- Messages use the `owner_messages` table from migration 004 (it includes 003). Until it is applied they are kept in a private storage bucket, `portfolio-private`; afterwards the server copies them into the table by itself and keeps the old files under `moved/`. `/api/health` reports which one is in use and whether writing works.
- Uploaded files that are not part of published content (drafts, original photos) are available only to the signed-in owner.
- Video is linked through an external demo URL; video-file uploads are not supported.
- No version history or GitHub activity widget.

## Run and test locally

```bash
node -v # Node 20+
export SESSION_SECRET="$(node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))")"
export OWNER_PASSWORD="choose-a-long-local-password"
node server.js
npm test          # unit, API, email-failure, Vercel-routing and real-PostgreSQL migration tests (needs npm install)
npm install && npm run test:e2e   # browser tests; needs Chrome or Edge
```

Node does not load `.env` automatically; use environment variables or `node --env-file=.env server.js`. Never commit `.env` or Supabase secrets. The tests use throwaway credentials and mocked Supabase endpoints.

## Supabase and deployment

See [START_HERE.md](START_HERE.md) for the exact ordered migration steps, Vercel/server environment variables, health checks, and backup/rollback instructions. Run `supabase/migrations/001_portfolio_owner_tables.sql` first if needed, followed by `supabase/migrations/002_portfolio_cms.sql` and, optionally, `supabase/migrations/004_portfolio_message_delivery.sql`. Expose the `portfolio` schema in Supabase API settings.

For Vercel, every `/api/*` request is rewritten to `api/index.js` by `vercel.json`. Do not replace this with a catch-all filename such as `api/[...path].js`: outside Next.js it matches a single path segment only, so `/api/items/...` and `/api/media/...` return a plain-text 404. In Vercel, configure `OWNER_PASSWORD_HASH`, `SESSION_SECRET`, `SUPABASE_URL`, and `SUPABASE_SERVICE_ROLE_KEY` in server environment settings. Never put the service-role key in browser code. Vercel without Supabase refuses persistent saves instead of returning a success-shaped response.

For a Node host with local file storage, configure a persistent disk for `DATA_DIR`; ephemeral serverless filesystems are not persistent. Keep the existing deployment and Git history when applying the update.
