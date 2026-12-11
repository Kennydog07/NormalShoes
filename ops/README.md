# Care Home Cinema Club Management System

(Formerly "Normal Shoes Ops". The app is called Care Home Cinema Club; invoices and packs use the business name set in Settings, Normal Shoes by default.)

Private business app for Normal Shoes' big-screen film afternoons in care homes. It lives in the `ops/` folder of the Normal Shoes website repository and is deployed as its **own** Netlify site. The public website's `netlify.toml` returns 404 for `/ops/*`, so this code is never served from the public site. It has one user (Callum). It works on a phone at visits (quick actions, big buttons) and on a laptop for admin (tables, kanban, PDFs).

**Built so far:**
- **Phase 1:** sign-in, leads pipeline, clients and contacts, booking agreements (PDF), licences (including Normal Shoes-managed PVSLs), bookings and calendar, and the booking rule.
- **Phase 2:** the visit log (works with no signal), the film library and studios, and the Filmbank quarterly return (CSV and PDF).
- **Phase 3:** invoices (draft → issued → paid, PDF, email or mark as sent), licence recharges, expenses with receipt photos, and mileage at the HMRC rates.
- **Phase 4:** equipment and kits, PAT tests (one item or a whole session), insurance, DBS, a compliance pack PDF for care homes, and alerts for all of them.

Still to come: reports, settings and exports (5).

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
| Invoices are numbered **INV-0001** onwards, only when issued, with no gaps and no repeats. Deleting a draft never uses up a number. Demo invoices use a separate DEMO-0001 series | `invoices/[id]` Issue button | RPC `issue_invoice` with a locked per-owner `invoice_counter` |
| An issued invoice can't be edited or deleted, only voided (the number stays used). Moves allowed: issued → paid ⇄ issued, and issued/paid → void | buttons shown per status | trigger `guard_invoice` |
| A visit or a licence recharge can only be on one live invoice. Only completed visits at that home can be billed, and free tasters never are. An invoiced booking can't be cancelled or moved. Voiding frees its lines to be billed again | "To bill" list | triggers `check_invoice_line`, `protect_invoiced_booking` |
| Not VAT registered: invoices show "No VAT is charged" and carry no VAT line | invoice PDF | |
| Mileage at 45p a mile for the first 10,000 business miles in the UK tax year (6 April to 5 April), then 25p. Rates are in Settings | `src/lib/domain/invoicing.ts` (`priceMileage`) | one claim per visit (`expenses_one_mileage_per_visit`) |
| PAT: an item is due a set number of months after its last **pass** (12 by default, or its own interval). The newest test decides: a fail puts it in for repair, and a later pass puts it back in service. Failed, overdue or never-tested items are flagged on the booking that takes their kit, and are urgent on Today when the kit is booked in the next fortnight | `src/lib/domain/kit-compliance.ts` | triggers `check_pat_test`, `pat_fail_to_repair` |
| Insurance: no current public liability is urgent; cover below the amount in Settings (£5m by default), a missing certificate, or a policy ending within the alert days is flagged. A policy is renewed when one of the same type starts by the day after it ends | same | |
| DBS: current for 36 months from issue (Settings), or while the Update Service subscription is renewed | same | |
| The compliance pack is a PDF made on demand: insurance, DBS details, each kit's PAT dates, and the home's licence and agreement, with copies of the certificates added (PDFs and JPEG/PNG photos). The DBS certificate copy is only added if ticked | `src/lib/compliance-pack.ts` | |
| Leads can be imported from a spreadsheet (.xlsx or .csv, such as a CQC directory export) at **Leads → Import**. Homes not registered for older people are left out unless ticked; homes already in the app (same CQC location, or same name and postcode) are skipped | `src/lib/domain/lead-import.ts` | unique index `homes_one_per_cqc_location` |
| **Phone only**: sole traders and partnerships must not get marketing emails (PECR). They're highlighted in red on Leads, with a filter, and their email is struck through. Charities, councils and companies in doubt are marked "Check before emailing" | same; `RouteBadge` | `homes.contact_route` |
| **Pop-up cinema** (public screenings at hired venues) is a separate section, **More → Pop-up cinema**. A screening can only be **confirmed** (or put on sale) when: a film is chosen; its single-title **film licence is confirmed** with a reference; there's a **venue agreement** (file or written terms); the venue's **premises licence covers films**, or a **Temporary Event Notice** has been acknowledged (at most 499 people); tickets are within the venue's **capacity**; an **age rating** is set; the venue has a **risk assessment** from the year before; and **public liability insurance** covers the date. Edits to a confirmed screening, or to its venue, are re-checked | `src/lib/domain/popups.ts` | `event_blockers()`, constraint triggers `events_checklist`, `venues_recheck` |
| TEN timing: a standard TEN needs 10 clear working days (not counting the day the council gets it, the event day, weekends or bank holidays); 5 to 9 is a late TEN; under 5 isn't valid. Today warns a week before the deadline | same (`tenTiming`) | |
| **One diary**: a care-home booking and a pop-up screening can't overlap (get-in to clear-out), and nor can two screenings | form error | exclusion constraint `no_double_event`, triggers `bookings_no_event_clash`, `events_no_booking_clash` |
| Only ticketed screenings go **on sale**, and listing text is only offered once the film licence is confirmed. Care-home visits are never advertised | `popups/[id]` | constraint `event_on_sale_ticketed` |
| **Ticket sales** are entered by hand (door, card reader) or imported from a TicketSource or Eventbrite orders export on the screening page. Only order references, dates, numbers of tickets and amounts are kept, never buyers' names or emails. Re-importing a file skips orders already recorded. Sales are only for confirmed ticketed screenings; a cancelled one takes refunds only; a screening with sales can't be deleted. Red warning if tickets sold go over the tickets offered, the venue's capacity or the 499 TEN limit | `src/lib/domain/ticket-import.ts`, `popups/money-actions.ts` | trigger `check_ticket_sale`, `events_protect_sold`, unique index `ticket_sales_one_per_order` |
| **Profit per screening**: ticket income (refunds left out) or the hire fee, less ticket-site fees and the expenses linked to it (film fee, venue hire, posters…). **Reports → Pop-ups** adds it up by venue and by film. **Reports** can show the whole business, care homes or pop-ups; costs not tied to either (insurance, phone…) are left out of both and shown separately. The **Self Assessment summary is always the whole business** | `src/lib/domain/popups.ts` (`eventMoney`), `reports.ts` (`forVenture`) | `expenses.event_id` |
| A **hired** screening is invoiced to the venue through Invoices, once it's marked done, at most once on a live invoice. Invoiced screenings can't be moved, cancelled or reopened until the invoice is voided | `popups/money-actions.ts` (`invoiceVenue`) | `invoices.venue_id`, check `invoice_one_customer`, triggers `check_invoice_line`, `events_protect_invoiced` |
| Only Callum can read or write anything | | RLS on every table: `owner_id = auth.uid()`; storage limited to his own folder |
| Nothing public | every route needs sign-in (`src/proxy.ts`); `noindex` headers and `robots.txt` | private bucket; files only via 60-second signed URLs |

Bookings and licences belong to the **home**, not the client record. A free taster can therefore be booked, and the home's own PVSL recorded, while the home is still a lead. Converting the lead keeps everything.

## 1. Create the Supabase project

1. Create a project at supabase.com and choose the **London (eu-west-2)** region.
2. Apply the migrations in `supabase/migrations/`, in filename order. Use either:
   - the **SQL editor**: paste `supabase/setup.sql` (all migrations in one file) and run it. **Upgrading an existing project?** Run only the upgrades you haven't run yet, once each, in order: `supabase/phase2.sql`, `supabase/phase3.sql`, `supabase/phase4.sql`, `supabase/lead-import.sql`, `supabase/popups.sql`, then `supabase/popup-money.sql`; or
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

### Email (optional, for sending invoices)

Invoices are emailed from the Normal Shoes mailbox over SMTP, so any provider works. Set these in **Netlify → Site configuration → Environment variables** (and in `.env.local` to test locally). **Never** put them in the database or in the code.

| Variable | Example |
|---|---|
| `SMTP_HOST` | `smtp.gmail.com` (Google Workspace), `smtp.office365.com` (Microsoft 365), or your provider's server |
| `SMTP_PORT` | `465` (SSL) or `587` (STARTTLS) |
| `SMTP_USER` | the mailbox login, e.g. `hello@normalshoes.co.uk` |
| `SMTP_PASS` | an **app password** for that mailbox, not the normal password |
| `SMTP_FROM` | `Normal Shoes <hello@normalshoes.co.uk>` |

Each email attaches the PDF, goes to the home's billing contact, and BCCs the mailbox, so a copy shows up in its own inbox. Every attempt is logged on the invoice. Without these variables the app still works: issue the invoice, download the PDF, send it yourself, then press **Mark as sent**.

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

For a hands-on walkthrough of every Phase 1 to 4 feature on phone and laptop, see [TESTING.md](TESTING.md).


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
- PAT status (intervals, due soon, overdue, the newest test deciding), insurance and DBS validity, insurance cover parsing, every compliance alert
- the compliance pack: the summary PDF, and attaching PDFs and photos while reporting files that can't be attached
- invoicing: overdue status, due dates, which visits are billable, line totals, recharge lines, the invoice email text, mileage across the 10,000-mile threshold and tax years, expense totals

```bash
npm run test:db
```
Spins up a throwaway local Postgres (needs Postgres 15+ binaries; set `PG_BIN` if they aren't in `/usr/lib/postgresql/*/bin`). It stubs the parts of Supabase the migrations use, applies the migrations, and checks:
- the booking-rule trigger, including tasters for leads
- the double-booking constraint
- lead conversion
- RLS (another user and anonymous visitors see nothing)
- the visit log: only confirmed, past bookings; safety note required; resending a queued visit updates it rather than duplicating it; new films are matched by title and year; logged bookings are pinned; shown films can't be deleted; RLS on visits, films and studios
- invoices: totals kept in step, nothing billed twice, issuing only through `issue_invoice`, gap-free numbering per user, issued invoices locked, allowed status moves, voiding freeing recharges, one mileage claim per visit, RLS
- equipment and PAT: a fail needs a note and sends the item for repair, a later pass restores it, an older fail entered late doesn't, one test per day, none in the future; insurance dates; Update Service renewal; one expense per premium; RLS, including tests on someone else's equipment
- that the demo data (including films, logged visits, invoices, expenses, equipment and insurance) loads and clears without breaking any constraint, and without using up a real invoice number

```bash
npm run lint
```
Type-checks the project.

## Poor signal

Every form autosaves to the phone (localStorage) as you type. Drafts survive closing the tab and are only cleared once the server confirms the save. If there's no signal, the form says so and keeps everything. Uploaded files are the exception: they have to be re-picked.

The **visit log** goes further, because it's filled in at the home where signal is often worst. If it can't reach the server, the log is put in a **send-later queue** on the phone (`src/lib/outbox.ts`). It sends by itself as soon as there's signal: when the app is opened, when the phone comes back online, and every 30 seconds. A banner shows what's waiting. Each queued log is keyed by its booking and the server upserts on the booking, so a resend can never create a second visit. The queue posts to a fixed URL (`/api/visits`), not a server action, so a log queued before a redeploy still sends after it. If the server refuses a queued log (for example, the booking was un-confirmed in the meantime), it stays on the phone with the reason and a link to fix it.

## Reports

**More → Reports** (desktop first, works on a phone):

- **Profit and loss** by month for a UK tax year (6 April to 5 April), on the **cash basis** (income when an invoice is paid: the default for sole traders' Self Assessment) or the **invoiced basis** (income when issued). Income is split into visits, licence recharges and other; expenses by category, with the Normal Shoes licence costs on their own line. A **For your Self Assessment (SA103)** box groups expenses under the self-employment headings (`SA103_HEADINGS` in `src/lib/domain/reports.ts`: a guide, not tax advice).
- Downloads: **P&L (CSV)** (months, totals and the SA103 summary) and **Every transaction (CSV)** (each invoice and expense, with its SA103 heading). CSVs open in Excel with £ intact and spreadsheet formulas neutralised.
- **Visits**: by month and by home, with films shown and average audience (head count only).
- **Licences**: counts by status and manager (home / Normal Shoes), licence costs, what Normal Shoes paid, recharged and has still to recharge, plus a CSV.
- **Today** (desktop) shows this month and the tax year so far (visits, income, expenses, profit), active clients, and charts of income vs expenses and visits for the last 12 months.

A yellow banner warns when demo data is in the figures. Clear it before using them for a tax return.

## Backups

1. **Settings → Backup and export → Download all data (.zip)**: one CSV per table, every row and column (`src/lib/backup.ts`), plus a README listing the row counts. Good for records and your accountant. Take one monthly and before any big change.
2. **Uploaded files** (contracts, licences, receipts, certificates, the logo) aren't in the zip. Download the `documents` bucket from Supabase → **Storage**.
3. **Full database backup** for an exact restore. Supabase's paid plans include daily backups; on the free plan, take your own:
   ```bash
   npx supabase db dump --linked -f backup-$(date +%F).sql --data-only
   ```
   Keep the dump with a copy of `supabase/setup.sql` (the schema). To restore, follow Supabase's guide to backing up and restoring with the CLI, and test a restore into a spare project once, before you need it. The dump includes the invoice counter, so numbering carries on without gaps.

## Logo

The **Normal Shoes logo** (`public/logo.png`, also built into `src/lib/default-logo.ts` for PDFs) shows on the sign-in page, in the sidebar and phone top bar, and at the top of invoices, booking agreements, compliance packs and the Filmbank return. To use a different one, upload a PNG or JPEG under 1 MB in **Settings → Logo** (`src/lib/logo.ts`); **Use the built-in logo** goes back. The app icon (browser tab, phone home screen) is `public/icon.svg`, a square disc drawn after the logo, with PNG copies `icon-192.png`, `icon-512.png`, `icon-maskable-512.png` and `apple-touch-icon.png` rendered from it. To change the built-in logo itself, replace `public/logo.png` and regenerate `src/lib/default-logo.ts` (base64 of the same file).

## Project layout

```
supabase/migrations/   schema, RLS, booking rule, storage bucket
supabase/tests/        SQL tests + local Supabase stub
src/lib/domain/        pure business logic (dates, money, licences, booking rule, contract text)
src/lib/               Supabase clients, data helpers, alerts, demo data, PDFs
src/app/(app)/         signed-in screens (dashboard, leads, clients, licences, calendar, bookings, visits, invoices, expenses, equipment, compliance, reports, settings)
src/components/        UI kit, draft-saving forms, navigation
tests/                 Vitest tests (tests/db needs `npm run test:db`)
```
