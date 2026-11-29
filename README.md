# Chandra Prakash — Portfolio (deployable build)

A cinematic red-and-black portfolio with a **real server-side owner login**. Zero npm dependencies (Node 20+).

## What is in this build
- Cinematic ~6-second intro on every fresh load or reload (portrait travels from the distance to the centre, then name and welcome text; auto-transition to the homepage; Skip button, Esc key, footer Replay; reduced-motion version). Navigating inside the page never restarts it.
- Transparent-background portrait cut from your **original photograph** (no retouching; `originals/` keeps untouched backups).
- Sections: Home, About, Projects, Certifications, Internships, Skills, Education, Resume, Contact (all empty states; nothing invented).
- **Owner login** (lock icon): password verified on the server (scrypt hash), HttpOnly SameSite=Strict session cookie (Secure in production), CSRF token, login rate limit (5 tries / 15 min / IP), logout, 8-hour sessions.
- **Owner panel** (after login): edit Department, headline, About introduction, GitHub and LinkedIn links. Saved to `data/content.json` and shown to visitors instantly.

## NOT built yet (be aware)
The full Control Center from the original brief is **not** in this build: no uploads (certificates, resume PDF, video), no galleries/cards manager, no drag-and-drop, no version history, no database, no working contact-form email, no GitHub widget, no code editor/terminal widgets. The contact form currently shows a preview message only. The 3D intro uses CSS perspective (not React Three Fiber). Fonts (Anton, Manrope) load from Google Fonts; they are not bundled, so offline the site falls back to system fonts. This is not a Next.js/TypeScript project and there is no build step.

## Run locally
```bash
node -v                      # must be 20+
cp .env.example .env         # then edit (or export the variables yourself)
export SESSION_SECRET="$(node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))")"
export OWNER_PASSWORD="your-initial-password"   # use the initial password you chose; change it before going public
node server.js               # open http://localhost:3000
npm test                     # 5 automated auth/security tests (uses a throwaway password)
```
Node does not read `.env` by itself: either export the variables as above, or run `node --env-file=.env server.js` (Node 20.6+).

## Owner password
- Set `OWNER_PASSWORD` (hashed at startup, never sent to the browser) **or** `OWNER_PASSWORD_HASH` (from `npm run hash -- "new-password"`).
- Your initial password is short and numeric, so **change it to a long, unique one before exposing the site publicly**: generate a hash with `npm run hash -- "a long passphrase"`, set it as `OWNER_PASSWORD_HASH`, and delete `OWNER_PASSWORD`.
- The password is intentionally NOT stored anywhere in this ZIP.
- Sessions live in server memory: restarting the server signs you out.

## Deploy (recommended: Render, Railway, Fly.io or any VPS/Docker host)
This app needs a **long-running Node server with a persistent disk** (sessions in memory, content in a file). That is why it does **not** fit Vercel or Cloudflare Pages/Workers as-is: their file systems are not persistent, and serverless instances would lose sessions. (Porting auth to a database/KV store would be needed for those.)

### Render (uses `render.yaml`)
1. Create a GitHub repository and push this folder (`.env` is git-ignored).
2. Render dashboard → New → **Blueprint** → select the repo. Render reads `render.yaml`.
3. When prompted, enter `OWNER_PASSWORD` (the initial password you chose). `SESSION_SECRET` is generated automatically.
4. Deploy. A paid instance is required for the persistent disk mounted at `/var/data` (stores `content.json`).
5. Open the URL, click the lock icon, sign in.
6. **Custom domain:** Render → Settings → Custom Domains → add your domain, then create the DNS records Render shows at your registrar. HTTPS is automatic.

### Docker / VPS
```bash
docker build -t portfolio .
docker run -d -p 3000:3000 -v portfolio-data:/app/data \
  -e SESSION_SECRET=... -e OWNER_PASSWORD_HASH='scrypt$...' -e TRUST_PROXY=1 portfolio
```
Put it behind HTTPS (Caddy/nginx/Cloudflare proxy). Without HTTPS the Secure cookie will not be sent in production mode.

### Accounts you must create yourself
A hosting account (Render/Railway/Fly/VPS), a Git host (GitHub) if using Blueprint deploys, and a domain registrar for a custom domain. No database or third-party API keys are needed in this build.

## Files
`server.js` server, auth and API · `lib/auth.js` scrypt hashing · `public/` site (index.html, style.css, app.js, assets/) · `originals/` untouched source photos + lossless cutout · `tests/auth.test.js` · `.env.example` · `Dockerfile` · `render.yaml`.
There is no database or migrations in this build (content is one JSON file); there is no lockfile because there are no dependencies.
