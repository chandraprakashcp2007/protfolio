# START HERE — upload and deploy in 4 steps

You do **not** edit any code. Secrets (passwords/keys) are never inside this ZIP, so you type them once into Vercel's settings page.

> **Deploy bug fixed in this version:** the old `vercel.json` had a `functions` block that made the Vercel build fail ("pattern api/[...path].js doesn't match any Serverless Functions"). It is removed here. When uploading, make sure `vercel.json` is REPLACED with this version.

## Step 1 — Upload the files to GitHub
1. Unzip this file. Open the folder `chandra-prakash-portfolio`.
2. Open your repo `github.com/chandraprakashcp2007/protfolio` → **Add file → Upload files**.
3. Drag **everything inside** the folder (including the `api`, `lib`, `public`, `supabase`, `tests` folders and `vercel.json`) into the page → **Commit changes** (to `main`).
   (Tip: if the old repo has different old files, delete them first so they don't clash.)
Vercel will start a new Production deployment by itself.

## Step 2 — Make login work (2 variables)
Vercel → project **chandra-prakash-portfolio** → **Settings → Environment Variables** → add for **Production**:
| Name | Value |
|---|---|
| `OWNER_PASSWORD` | your owner password (typed only here) |
| `SESSION_SECRET` | any random text, 40+ characters (e.g. run `openssl rand -base64 48` in Terminal, or use a password-generator site) |

Then **Deployments → ⋯ on the latest → Redeploy**. Open `https://chandra-prakash-portfolio-blue.vercel.app/api/health` — you should see `"ok": true`. Now the lock icon + password signs you in.

## Step 3 — Make saving content work (Supabase, free)
Without this, you can sign in but "Save" will say it needs a database.
1. supabase.com → New project (free). Open **SQL Editor**, paste all of `supabase/migrations/001_portfolio_owner_tables.sql`, click **Run**.
2. **Project Settings → API → Exposed schemas** → add `portfolio` → Save.
3. In the same page copy the **Project URL** and the **service_role** key.
4. Vercel → Environment Variables (Production) add `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` (mark the key *Sensitive*). **Redeploy** again.
5. `/api/health` must now show `"storage": "supabase"` and `"storageReachable": true`.

## Step 4 — Test
Hard-refresh the site (Cmd/Ctrl+Shift+R) → intro plays → lock icon → wrong password is rejected → correct password opens the editor → change Department → Save → refresh: it stays.

## Good to know
- Your password is short. Replace it soon with a long passphrase.
- Never paste the service_role key or password into chat or GitHub.
- Not included in this version: uploads (resume PDF, certificates, videos), galleries manager, contact-form email. See README.md.
- Problems? Open `/api/health` — its `problems` line says exactly what is missing.
