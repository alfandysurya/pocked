<p align="center"><img src="public/favicon.svg" alt="Pockéd budgeting app logo" width="96" height="96"></p>
<h1 align="center">Pockéd: household budgeting app</h1>
<p align="center"><strong>Payday budgets for you and your household.</strong><br>
A private, installable budgeting web app (PWA) to plan income by payday, track shared expenses and save toward
goals. Offline-first, on GitHub Pages, backed by Supabase. <a href="https://alfandysurya.github.io/pocked/">Live app</a></p>
<p align="center">
  <a href="https://github.com/alfandysurya/pocked/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/alfandysurya/pocked/actions/workflows/ci.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-blue"></a>
  <img alt="Node 22" src="https://img.shields.io/badge/node-22-339933">
</p>
<p align="center"><a href="#quick-start">Quick start</a> · <a href="#setup">Setup</a> · <a href="#deploy-your-own">Deploy your own</a> · <a href="#whats-built">What's built</a></p>

- **Stack:** React 19, Vite, Tailwind 4, vite-plugin-pwa, Dexie, Supabase (Postgres, Auth, Realtime). Same setup as nihongo-dojo.
- **Spec:** the PRD and the technical spec (Claude Docs) are the source of truth. This repo is at milestone **M1** (first usable release, online only).

## Quick start

```bash
git clone https://github.com/alfandysurya/pocked.git
cd pocked
npm ci
npm run dev            # http://localhost:5173
```

With no Supabase settings the app opens the shell only, with no sign-in and no data. To sign in and save budgets, point
it at a Supabase project: a local one ([below](#local-supabase)) or your own hosted one ([Deploy your own](#deploy-your-own)).

## Setup

### Prerequisites

| Tool | Version | Needed for |
| --- | --- | --- |
| [Node.js](https://nodejs.org/) and npm | 22 (what CI uses) | everything |
| [Docker](https://docs.docker.com/get-docker/) | any recent | only the local database and its pgTAP tests |
| A [Supabase](https://supabase.com) account | free tier | only to deploy your own copy |

The Supabase CLI is a dev dependency, so `npm ci` installs it; there is nothing to install globally.

### Configure

Copy [`.env.example`](.env.example) to `.env.local` and fill in what you need. `.env.local` is git-ignored.

| Variable | What it is | Without it |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | Supabase API URL, e.g. `http://127.0.0.1:54321` locally or `https://<ref>.supabase.co` | shell only, no sign-in |
| `VITE_SUPABASE_ANON_KEY` | Supabase anon (publishable) key. Public by design: row level security and the allowlist protect the data | shell only, no sign-in |
| `VITE_GOOGLE_AUTH` | `true` shows the Google sign-in button | email sign-in only |

### Run and check

| Command | What it does |
| --- | --- |
| `npm run dev` | dev server at http://localhost:5173 |
| `npm test` | unit tests (Vitest), including the MCP server tests |
| `npm run lint` | oxlint |
| `npm run typecheck` | TypeScript, no output |
| `npm run build` | production build in `dist/` |
| `npm run preview` | serve the built `dist/` |

CI runs `npm ci`, lint, typecheck, test and build on every pull request, plus the database tests below.

### Local Supabase

Needs Docker running.

```bash
npm run db:start       # starts Postgres, Auth, the API and Mailpit; applies migrations
npm run db:test        # pgTAP tests in supabase/tests
npm run db:reset       # wipe the local database and apply the migrations again
npx supabase status -o env   # copy API_URL and ANON_KEY into .env.local:
# VITE_SUPABASE_URL=http://127.0.0.1:54321
# VITE_SUPABASE_ANON_KEY=...
```

Allow yourself to sign in by adding your email to the allowlist (Studio is not started, so use `psql`):

```bash
psql postgresql://postgres:postgres@127.0.0.1:54322/postgres \
  -c "insert into public.allowed_emails (email) values ('you@example.com');"
```

Then restart `npm run dev`, sign in with that email, and read the sign-in email at http://127.0.0.1:54324 (Mailpit).

## Deploy your own

Do this once, in order, in your own fork of this repository. It puts the app on GitHub Pages and the database on a
hosted Supabase project.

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
   - `VITE_GOOGLE_AUTH` = `true` once step 6 is done (hides the Google button until then)
   Then Actions > **Deploy to GitHub Pages** > Run workflow.

Realtime for the synced tables is switched on by migration 0004. The free tier pauses after 7 idle days; resume it from the Supabase dashboard.

## What's built

### M0: foundations

| Area | Where |
| --- | --- |
| App shell: bottom tabs on phones, sidebar from 1024 px, floating add button, design tokens | `src/features/shell`, `src/styles/tokens.css` |
| Sign-in: Google (when enabled) and a 6-digit email code, behind an allowlist | `src/features/auth`, `src/data/auth.ts` |
| Period maths (payday, weekend to Friday, payday changes) and IDR money parsing | `src/domain` |
| Dexie schema (used from M1) | `src/data/db.ts` |
| Schema, allowlist, invariants, RLS, period and carry functions, RPCs | `supabase/migrations/0001` to `0004` |
| pgTAP tests: isolation, privileges, triggers, periods and carries, sync and invites | `supabase/tests` |
| CI (lint, typecheck, unit tests, build, pgTAP), Pages deploy, manual migrations | `.github/workflows` |

### M1: first usable release

| Area | Where |
| --- | --- |
| Budgets: create with payday, amount and end rule (carry over or move to another budget); edit with "this period only" or "this and following"; archive (move or close the remainder) and restore | `src/features/budgets` |
| Repeat: a budget lasts just this period, every period, or every N periods with an optional end; when it ends it is archived and Home asks where leftover money goes | `src/domain/repeat.ts`, `src/features/budgets/RepeatField.tsx`, `supabase/migrations/0010_repeat_budgets.sql` |
| Subscriptions: an expense with Repeat on; the server records each charge once on its date (`record_charges`), the Bills page shows them on a calendar and Home shows the next one | `src/domain/schedule.ts`, `src/features/bills/`, `src/ui/services.ts`, `supabase/migrations/0011_subscriptions.sql` |
| Members: invite by email with privileges, change privileges, remove, leave, cancel an invite | `src/features/members` |
| Expenses and top-ups: add, edit, delete with restore; period list with budget, type and text filters | `src/features/tx` |
| Category lists (budget, expense, top-up): add, rename, archive, restore; profile name and usual payday | `src/features/categories`, `src/features/settings` |
| Home: remaining, top-ups and spent this period, budget cards, notices | `src/features/home` |
| Remainder maths (amount, carries, provisional carry until a period closes) | `src/domain/summary.ts` |
| Sync for M1: every table is pulled into Dexie (start, focus, reconnect, every minute, after a write); writes go straight to `push_changes`; ended periods are closed with `close_period` | `src/data/sync.ts`, `src/data/hooks.ts` |
| `push_row` updates existing rows with UPDATE, so own-profile, notice and shared-budget edits pass RLS | `supabase/migrations/0005_push_row_update.sql`, `supabase/tests/06_push_updates.test.sql` |

Writes need a connection in M1; M2 adds the outbox and offline writes without changing the screens.

**Inviting household members needs custom SMTP.** An invite puts the email on the allowlist, and the person joins the next time they sign in with that address. Google sign-in works without email; the email-link sign-in only reaches members of your Supabase organisation until you set up SMTP (Supabase > Authentication > Emails > SMTP, with Resend or Brevo).

## Home Screen widget

Settings › Home Screen widget makes a read-only widget key and a ready script for the free
[Scriptable](https://apps.apple.com/app/scriptable/id1405459188) app on iPhone. The widget shows what is left in each
budget this period (and goals in the large size), and opens Pockéd when tapped.

- Feed: `POST /rest/v1/rpc/widget_summary` with the public anon key as `apikey` and `{"key": "pkw_…", "today": "YYYY-MM-DD"}`.
  It returns the person's active budgets and goals with `available`, `spent` and `remaining` for the period containing
  `today` (Jakarta date if left out), worked out as on Home, plus totals for budgets.
- Keys (migration 0009): only a SHA-256 of each key is stored, at most 5 working keys per person, each one can be
  turned off in Settings. A key only reads.
- The script template is `src/features/widget/scriptable/pocked-widget.js`; the app fills in the addresses and the key.

## Claude connector (MCP)

`supabase/functions/mcp` is a remote MCP server, so Claude can answer "what's left in Food?" or "I spent 45k on lunch"
for the signed-in person. Tools: `get_budget_summary`, `list_budgets`, `list_transactions`, `add_expense`, `add_topup`,
`delete_transaction`. Every call runs with the person's own token, so row level security applies as in the app.

- Sign-in: Supabase Auth's OAuth 2.1 server with dynamic client registration. Supabase sends people to the app's
  consent page (`/oauth/consent`, `src/features/oauth/ConsentPage.tsx`), where they allow or deny.
- Deploy: the **Apply database migrations** workflow turns the OAuth server on and deploys the function
  (`--no-verify-jwt`: the server answers the sign-in challenge itself and checks each token with Supabase Auth).
- Connect: in Claude, Settings › Connectors › Add custom connector, with the address shown in Pockéd › Settings ›
  Claude (`https://<project-ref>.supabase.co/functions/v1/mcp`).
- Tests: `supabase/functions/mcp/server.test.ts` (Vitest, fake database).

## More projects

Other open-source projects by [@alfandysurya](https://github.com/alfandysurya):

- [Nihongo Dojo](https://github.com/alfandysurya/nihongo-dojo): JLPT N5/N4 Japanese study app (kana, kanji, vocabulary) with spaced repetition ([live](https://alfandysurya.github.io/nihongo-dojo/)).
- [clam](https://github.com/alfandysurya/clam): run two Claude Code accounts on one computer and move chats between them.
- [finaci-trading-bot](https://github.com/alfandysurya/finaci-trading-bot): paper-first US stock screener and trading assistant in Python.
- [Inside the Digit Machine](https://github.com/alfandysurya/digit-machine-explainer): interactive CNN explainer: draw a digit and watch a neural network read it ([live](https://alfandysurya.github.io/digit-machine-explainer/)).

## License

[MIT](LICENSE)
