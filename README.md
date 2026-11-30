# Chandra Prakash — Portfolio

A cinematic red-and-black portfolio with a responsive Owner Studio CMS. This is the existing dependency-free Node.js (20+) app; there is no build step.

## Features

- Existing intro animation, navigation, responsive portfolio design, and original photographs are retained.
- Server-side owner authentication: scrypt password verification, HttpOnly/SameSite session cookie, CSRF validation, login rate limiting, and logout.
- Owner Studio content management for profile/about/contact/social links, projects and galleries, certifications, internships, skills/categories, education, achievements, resume, and media.
- Draft/publish controls, CRUD, search, filters, sorting, drag ordering, upload progress/previews, and delete confirmation.
- Public sections render published content only, with empty states when no entries are published.
- Uploads are server-controlled. PDFs (15 MB max) and JPEG/PNG/WebP/GIF images (8 MB max) are type/signature checked.
- Supabase mode stores collections and media metadata in the `portfolio` schema and file objects in the public-read `portfolio-public` bucket. The service-role key stays on the server. Local mode uses `data/content.json` and `data/uploads/`.

## Limitations

- Contact-form email delivery is not configured; the form remains a preview.
- Video is linked through an external demo URL; video-file uploads are not supported.
- No version history or GitHub activity widget.
- A live Supabase project and hosting credentials are not included. Complete the real project setup and health check before launch.

## Run and test locally

```bash
node -v # Node 20+
export SESSION_SECRET="$(node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))")"
export OWNER_PASSWORD="choose-a-long-local-password"
node server.js
npm test
```

Node does not load `.env` automatically; use environment variables or `node --env-file=.env server.js`. Never commit `.env` or Supabase secrets. The tests use throwaway credentials and mocked Supabase endpoints.

## Supabase and deployment

See [START_HERE.md](START_HERE.md) for the exact ordered migration steps, Vercel/server environment variables, health checks, and backup/rollback instructions. Run `supabase/migrations/001_portfolio_owner_tables.sql` first if needed, followed by `supabase/migrations/002_portfolio_cms.sql`. Expose the `portfolio` schema in Supabase API settings.

For Vercel, use the existing serverless API entry at `api/[...path].js`; configure `OWNER_PASSWORD_HASH`, `SESSION_SECRET`, `SUPABASE_URL`, and `SUPABASE_SERVICE_ROLE_KEY` in server environment settings. Never put the service-role key in browser code. Vercel without Supabase refuses persistent saves instead of returning a success-shaped response.

For a Node host with local file storage, configure a persistent disk for `DATA_DIR`; ephemeral serverless filesystems are not persistent. Keep the existing deployment and Git history when applying the update.
