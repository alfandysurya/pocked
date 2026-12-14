# Pockéd

Payday budgets for you and your household: a private, installable web app (PWA) on GitHub Pages, backed by Supabase.

- **Stack:** React 19, Vite, Tailwind 4, vite-plugin-pwa, Dexie, Supabase (Postgres, Auth, Realtime). Same setup as nihongo-dojo.
- **Spec:** the PRD and the technical spec (Claude Docs) are the source of truth. This repo is at milestone **M0** (foundation).

## What M0 contains

| Area | Where |
| --- | --- |
| App shell: bottom tabs on phones, sidebar from 1024 px, floating add button, design tokens | `src/features/shell`, `src/styles/tokens.css` |
| Sign-in: Google (when enabled) and a 6-digit email code, behind an allowlist | `src/features/auth`, `src/data/auth.ts` |
| Period maths (payday, weekend to Friday, payday changes) and IDR money parsing | `src/domain` |
| Dexie schema (used from M1) | `src/data/db.ts` |
| Schema, allowlist, invariants, RLS, period and carry functions, RPCs | `supabase/migrations/0001` to `0004` |
| pgTAP tests: isolation, privileges, triggers, periods and carries, sync and invites | `supabase/tests` |
| CI (lint, typecheck, unit tests, build, pgTAP), Pages deploy, manual migrations | `.github/workflows` |

## Local development

```bash
npm install
npm run dev            # open shell, no sign-in (no Supabase env vars)
```

With a local Supabase (needs Docker):

```bash
npm run db:start       # starts Postgres, Auth, the API and Mailpit; applies migrations
npm run db:test        # pgTAP tests
npx supabase status -o env   # copy API_URL and ANON_KEY into .env.local:
# VITE_SUPABASE_URL=http://127.0.0.1:54321
# VITE_SUPABASE_ANON_KEY=...
```

Allow yourself locally with `insert into public.allowed_emails (email) values ('you@example.com');` (Studio or `psql`), sign in with your email, and read the code at http://127.0.0.1:54324 (Mailpit).

## One-time setup (owner)

1. **Pages.** Repository Settings > Pages > Source: **GitHub Actions**.
2. **Supabase project.** Create a free project at supabase.com (region Singapore is closest). Keep the database password.
3. **Secrets for migrations.** Repository Settings > Secrets and variables > Actions > Secrets:
   - `SUPABASE_PROJECT_REF`: the project ref (the `xxxx` in `https://xxxx.supabase.co`)
   - `SUPABASE_DB_PASSWORD`: the database password
   - `SUPABASE_ACCESS_TOKEN`: a personal token from supabase.com/dashboard/account/tokens
   Then Actions > **Apply database migrations** > Run workflow.
4. **First allowed email.** Supabase SQL editor: `insert into public.allowed_emails (email) values ('you@example.com');` (never in the repo).
5. **Auth settings.** The migrations workflow also sets the Site URL, Redirect URLs and 6-digit code length through the Management API (the token needs auth config and project admin permissions). On the free tier with Supabase's built-in mailer the email template can't be changed, so the email carries a sign-in link, which the app accepts; once custom SMTP is set up (Authentication > Emails > SMTP), the same workflow switches the email to the code. The built-in mailer only sends to members of your Supabase organisation, so invited household members need custom SMTP.
6. **Google (optional, can come later).** Google Cloud Console > APIs & Services > Credentials > Create OAuth client (Web). Authorized redirect URI: `https://<ref>.supabase.co/auth/v1/callback`. Paste the client id and secret in Supabase Authentication > Providers > Google.
7. **Repository variables.** Settings > Secrets and variables > Actions > Variables:
   - `VITE_SUPABASE_URL` = `https://<ref>.supabase.co`
   - `VITE_SUPABASE_ANON_KEY` = the anon (publishable) key from Project Settings > API. Public by design: RLS and the allowlist protect the data.
   - `VITE_GOOGLE_AUTH` = `true` once step 7 is done (hides the Google button until then)
   Then Actions > **Deploy to GitHub Pages** > Run workflow.

Realtime for the synced tables is switched on by migration 0004. The free tier pauses after 7 idle days; resume it from the Supabase dashboard.
