# Normal Shoes Ops

Private business app for Normal Shoes' big-screen film afternoons in care homes. It lives in the `ops/` folder of the Normal Shoes website repository and is deployed as its **own** Netlify site. The public website's `netlify.toml` returns 404 for `/ops/*`, so this code is never served from the public site. It has one user (Callum). It works on a phone at visits (quick actions, big buttons) and on a laptop for admin (tables, kanban, PDFs).

**Phase 1 (this version):** sign-in, leads pipeline, clients and contacts, booking agreements (PDF), licences (including Normal Shoes-managed PVSLs), bookings and calendar, and the booking rule.
Later phases add: the visit log and films with the Filmbank quarterly return (2), invoices and expenses (3), equipment/PAT/insurance/DBS and the compliance pack (4), and reports and exports (5).

## Stack

| | |
|---|---|
| App | Next.js 16 (App Router, TypeScript, Server Actions), Tailwind CSS 4 |
| Database, auth, files | Supabase: Postgres with row-level security, email + password auth, private storage bucket |
| PDFs | `@react-pdf/renderer` (server-side, no headless browser) |
| Hosting | Netlify (Next.js runtime is detected automatically) |
| Tests | Vitest (business rules), plus SQL tests against a throwaway Postgres |

UK formats throughout: £ (stored as integer pence), DD/MM/YYYY, and "today" in Europe/London.

## Key rules, and where they live

| Rule | App (friendly message) | Database (backstop) |
|---|---|---|
| A booking can only be **confirmed** when the home has a **signed contract** covering the date **and** a **PVSL (or flagged equivalent) covering the date with a copy on file** | `src/lib/domain/booking-rules.ts` | trigger `enforce_booking_rule` → `booking_blockers()` |
| Free tasters: the contract requirement can be switched off in Settings (the PVSL is always required) | same | `settings.taster_requires_contract` |
| No double-booking: Callum can only be at one visit at a time, so no overlapping live bookings on any kit | form error | exclusion constraint `no_double_booking` |
| A visit can only be **logged** against a **confirmed** booking (so the screening was covered), on or after the day. Logging it completes the booking, and a logged booking can't be cancelled, moved or un-confirmed | `bookings/[id]/visit` page | triggers `enforce_visit_rule`, `protect_logged_booking` |
| A film that has been shown can't be deleted (the Filmbank return needs it) | button hidden | foreign key `visit_films.film_id` (restrict) |
| Only Callum can read or write anything | | RLS on every table: `owner_id = auth.uid()`; storage limited to his own folder |
| Nothing public | every route needs sign-in (`src/proxy.ts`); `noindex` headers and `robots.txt` | private bucket; files only via 60-second signed URLs |

Bookings and licences belong to the **home**, not the client record. A free taster can therefore be booked, and the home's own PVSL recorded, while the home is still a lead. Converting the lead keeps everything.

## 1. Create the Supabase project

1. Create a project at supabase.com and choose the **London (eu-west-2)** region.
2. Apply the migrations in `supabase/migrations/`, in filename order. Use either:
   - the **SQL editor**: paste `supabase/setup.sql` (all migrations in one file) and run it. **Upgrading a Phase 1 project?** Run `supabase/phase2.sql` instead, once; or
   - the CLI (installed as a dev dependency):
     ```bash
     npx supabase login
     ```
     ```bash
     npx supabase link --project-ref <your-project-ref>
     ```
     ```bash
     npx supabase db push
     ```
3. **Authentication → Sign In / Providers → Email**: keep Email enabled and **turn off "Allow new users to sign up"**.
4. **Authentication → Users → Add user**: create Callum's account (email + password, tick "Auto confirm").
5. **Authentication → URL configuration**: set the Site URL to the Netlify URL (after step 3 below).
6. Storage: the migration creates a private `documents` bucket. Check under Storage that it shows as private.

## 2. Environment variables

Copy `.env.example` to `.env.local` and fill in both values from **Project Settings → API**:

| Variable | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `anon` public key. It's safe in the browser because RLS limits it to the signed-in user's own rows |

The service-role key is **not** used and must never be added to the app.

## 3. Run locally

All commands run from the `ops/` folder.

```bash
cd ops
```
```bash
npm install
```
```bash
npm run dev
```

Open http://localhost:3000, sign in, then go to **Settings → Load demo data** to explore. **Clear demo data** removes exactly the demo records (they're all tagged `is_demo`).

## 4. Deploy to Netlify

1. In Netlify: **Add new site → Import from Git** and pick the `NormalShoes` repository again. This creates a second site; the public website site is untouched.
2. Set **Base directory** to `ops`. The build settings then come from `ops/netlify.toml` (`npm run build`, Node 22).
3. **Site configuration → Environment variables**: add the two variables above.
4. Deploy, then put the site URL into Supabase's Site URL (step 1.5).
5. Optional: on a phone, open the site and choose **Add to Home Screen**. It installs as an app.

## Tests

For a hands-on walkthrough of every Phase 1 and 2 feature on phone and laptop, see [TESTING.md](TESTING.md).


```bash
npm test
```
Unit tests cover:
- the booking rule (contract/licence/copy/date boundaries, PVSL-equivalent licences, tasters)
- licence band suggestion
- expiry alerts at 60/30/7 days
- the renewal season
- Normal Shoes recharge totals
- UK date and money formats
- the contract clause swap
- rendering the contract PDF
- Filmbank quarters (calendar and licence-year, including the Nov–Jan wrap), return rows and their warnings, CSV escaping

```bash
npm run test:db
```
Spins up a throwaway local Postgres (needs Postgres 15+ binaries; set `PG_BIN` if they aren't in `/usr/lib/postgresql/*/bin`). It stubs the parts of Supabase the migrations use, applies the migrations, and checks:
- the booking-rule trigger, including tasters for leads
- the double-booking constraint
- lead conversion
- RLS (another user and anonymous visitors see nothing)
- the visit log: only confirmed, past bookings; safety note required; resending a queued visit updates it rather than duplicating it; new films are matched by title and year; logged bookings are pinned; shown films can't be deleted; RLS on visits, films and studios
- that the demo data (including films and logged visits) loads and clears without breaking any constraint

```bash
npm run lint
```
Type-checks the project.

## Poor signal

Every form autosaves to the phone (localStorage) as you type. Drafts survive closing the tab and are only cleared once the server confirms the save. If there's no signal, the form says so and keeps everything. Uploaded files are the exception: they have to be re-picked.

The **visit log** goes further, because it's filled in at the home where signal is often worst. If it can't reach the server, the log is put in a **send-later queue** on the phone (`src/lib/outbox.ts`). It sends by itself as soon as there's signal: when the app is opened, when the phone comes back online, and every 30 seconds. A banner shows what's waiting. Each queued log is keyed by its booking and the server upserts on the booking, so a resend can never create a second visit. The queue posts to a fixed URL (`/api/visits`), not a server action, so a log queued before a redeploy still sends after it. If the server refuses a queued log (for example, the booking was un-confirmed in the meantime), it stays on the phone with the reason and a link to fix it.

## Backups (fuller tooling in phase 5)

- Supabase's paid plans include daily backups. On the free plan, take your own:
  ```bash
  npx supabase db dump --linked -f backup-$(date +%F).sql --data-only
  ```
- Download the `documents` bucket from **Storage** in the dashboard.
- Phase 5 adds a one-click CSV export of every table.

## Project layout

```
supabase/migrations/   schema, RLS, booking rule, storage bucket
supabase/tests/        SQL tests + local Supabase stub
src/lib/domain/        pure business logic (dates, money, licences, booking rule, contract text)
src/lib/               Supabase clients, data helpers, alerts, demo data, PDFs
src/app/(app)/         signed-in screens (dashboard, leads, clients, licences, calendar, bookings, settings)
src/components/        UI kit, draft-saving forms, navigation
tests/                 Vitest tests (tests/db needs `npm run test:db`)
```
