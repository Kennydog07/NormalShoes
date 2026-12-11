# Testing Phases 1 to 4

About 15 minutes to set up, then about 30 minutes to work through. Use a laptop **and** a phone. Note anything that's wrong, confusing or slow, along with the screen it was on.

## Set up (once)

1. **Supabase**: create a project (London region). In the **SQL editor**, run `supabase/migrations/20261210000001_core.sql`, then `20261210000002_storage.sql`.
2. **Authentication → Sign In / Providers → Email**: turn off "Allow new users to sign up".
3. **Authentication → Users → Add user**: create Callum's login (tick "Auto confirm").
4. **Netlify**: Add new site → Import from Git → `NormalShoes`. Set:
   - Branch: `claude/funny-ramanujan-lsvjn1`
   - Base directory: `ops`
   - Environment variables: `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`, from Supabase → Project Settings → API

   Deploy.
5. Back in Supabase: **Authentication → URL configuration**: set the Site URL to the new Netlify URL.

## Scenarios

Tick each one. "Expect" is what should happen.

### A. Sign-in and privacy
- [ ] Open the site signed out. Expect: you're sent to Sign in, and there's no sign-up link.
- [ ] Sign in with the wrong password. Expect: "Email or password is wrong."
- [ ] Sign in correctly on the phone and on the laptop.
- [ ] Phone: Share → Add to Home Screen. Expect: it opens like an app.

### B. Demo data
- [ ] Settings → **Load demo data**. Expect: you land on Today with visits, follow-ups and alerts.
- [ ] Today shows alerts for **Downsview Court**: no signed contract, licence copy missing, and provisional bookings that can't be confirmed.

### C. Leads
- [ ] Laptop, Leads: six columns, one lead in each.
- [ ] Drag **Cedar Lodge** from New to Contacted. Expect: it moves and stays there after a refresh.
- [ ] Move a lead to **Lost**. Expect: you're asked for a reason; cancelling leaves it where it was.
- [ ] Phone, Leads: tap the stage chips to filter the list.
- [ ] Open **Hollybank**: log a call with a follow-up date of today. Expect: it appears in "Follow-ups due" on Leads and on Today. Tap **Done** and it disappears.
- [ ] Open **Meadowbrook House** (Won) → **Convert to client**. Expect: you land on the client page, with its contact and activity history still there.

### D. Contract
- [ ] Meadowbrook → Contract tab → Create draft. Open **Download PDF**. Check that the licensing clause is the standard "The Client confirms it holds a valid Public Video Screening Licence…" text.
- [ ] Create another draft choosing **Normal Shoes arranges it**. Expect: the PDF swaps in the Normal Shoes clause with the recharge terms.
- [ ] **Mark as sent**, then **Record signed copy**: on the phone, take a photo as the signed copy. Expect: status Signed, and "View signed copy" opens the photo.

### E. Licences
- [ ] Meadowbrook → Licence tab → + Licence. Expect: group size is pre-filled (it uses beds when residents are unknown), with a suggested band and price.
- [ ] Change the group size to 300. Expect: the band changes to 250–749 at £250.00.
- [ ] Choose **Managed by Normal Shoes**: fill in applied date, amount paid (e.g. 176.00) and reference, with recharge at cost. Upload a PDF as the copy and save.
- [ ] Licences → **Normal Shoes** tab. Expect: The Laurels and Meadowbrook listed, with totals for paid and still to recharge.
- [ ] Licences → **Tariff** tab: change the 1–249 price. Expect: new licences suggest the new price.
- [ ] Licences → **Renewals** tab. Expect: "Next renewal season opens 01/03/2027", with licences split by Normal Shoes and Home.

### F. The booking rule (the important one)
- [ ] + Booking → **Downsview Court**. Expect: **Confirmed** is greyed out, with a box explaining why (contract not yet signed; licence copy not on file) and that it can be saved as provisional.
- [ ] Downsview → Contract tab → **Record signed copy** (a photo or PDF of the signed copy is required). Downsview → Licence → **Mark copy received today**. Then open one of its provisional bookings. Expect: **Confirm booking** is now available and works.
- [ ] Set a booking date after 30/04/2027 for The Laurels. Expect: confirmation is blocked because the PVSL expires before the visit.
- [ ] + Booking → **Orchard View (lead)**: free taster. Expect: it can't be confirmed (no contract). Settings → untick "Free tasters also need a signed contract". Expect: the taster can now be confirmed, but only because Orchard View's own PVSL is on file.
- [ ] Try booking two homes at overlapping times on the same day. Expect: "This clashes with another booking…"

### G. Calendar and visit day
- [ ] Laptop: Calendar, month view and week view, previous/next arrows, and hiding/showing cancelled bookings.
- [ ] Phone: Calendar shows today, this week and next as a list.
- [ ] Phone, Today: **Directions** opens Maps at the home, and **Call home** rings it. The booking page has the same as **Open in Maps** and **Call home**.

### H. Expiry alerts
- [ ] Edit Seaview House's licence expiry to about 25 days from today. Expect: an amber "expires in 25 days" alert saying to chase the home.
- [ ] Change it to 5 days. Expect: a red/urgent alert.
- [ ] Add a renewal licence (the "Add renewal" link). Expect: the alert disappears.

### I. Poor signal
- [ ] Phone: start a new lead and type a few fields, then turn on **Airplane mode** and press Create lead. Expect: a message saying you're offline and that nothing was lost.
- [ ] Turn signal back on, close the tab, then reopen Leads → + New lead. Expect: "Restored unsaved entries" with what you typed. Save it.

### J. Tidy up
- [ ] Settings → **Clear demo data**. Expect: all demo homes and bookings are gone, and anything you created yourself on a non-demo home stays.

## Phase 2: visits and films

First, upgrading from Phase 1: in Supabase → **SQL editor**, run `supabase/phase2.sql` once. Then **Load demo data** again (clear it first if it's loaded).

### K. Films and studios
- [ ] Films → **Studios**: the 14 PVSL studios, all "On the PVSL list". Add "Disney" marked **No**.
- [ ] Films → **Library**: seven demo films. Calendar Girls shows "Not set" for studio, with an amber note above the list.
- [ ] Add a film (title, year, Disney). Expect: it shows a red "Not on PVSL list" badge.
- [ ] Open a film that has been shown. Expect: where and when it was shown, and no Delete button. Open one that hasn't: Delete works.

### L. Logging a visit (phone)
- [ ] Today: The Laurels' visit (if today is a Wednesday) or any past confirmed visit shows **Log visit**. Today's Alerts include "visit not logged" for the most recent past demo visit.
- [ ] Open it → **Log visit**. Step 1: tap **✓ All OK** → Next.
- [ ] Step 2: with the search empty, "Shown here recently" lists films already shown at this home with "shown here dd/mm/yyyy". Type "padd", tap Paddington 2, set Blu-ray.
- [ ] Type a title that isn't in the library → **+ Add "…" as a new film**, give a year and pick Disney. Expect: a red warning that the studio isn't on the PVSL list.
- [ ] Step 3: audience and miles are pre-filled from the last visit; times from the booking. Use − and +.
- [ ] Step 4: note the reminder about resident names. **Save visit log**. Expect: back on the booking, status Completed, with the visit log card.
- [ ] Laptop: the same page shows all four sections at once, with one Save button.
- [ ] Try a problem safety check with no note. Expect: "Say what was wrong with the safety check."
- [ ] A provisional or future booking: the Log visit page explains why it can't be logged.
- [ ] A logged booking: **Cancel this booking** has gone, and moving its date fails with "This visit has been logged…". **Delete** the visit log puts it back to Confirmed.

### M. No signal at the home
- [ ] Phone: open Log visit, fill it in, turn on **Airplane mode**, then Save. Expect: "Saved on this phone", and Today shows a blue "1 visit log waiting to send" banner.
- [ ] Close the app. Turn signal back on and reopen it. Expect: the banner disappears within a few seconds, and the visit shows as logged.

### N. Filmbank return
- [ ] Films → **Filmbank return**: this quarter's screenings with licence holder, licence number, studio, format and audience. Calendar Girls, Downsview (no licence number) or a Disney film are flagged under "Check".
- [ ] Any unlogged visits in the quarter are listed above the table, with links.
- [ ] **Download CSV**: opens in Excel with UK dates and £/accents intact. **Download PDF**: landscape A4.
- [ ] Settings → Filmbank return quarters → **Licence year**. Expect: the quarter list becomes "Q3 2026/27 (Nov–Jan)" etc.

### O. Client view
- [ ] Client → **Visits** tab: logged visits with films and audience, and "Films shown here" with counts and last dates.

## Phase 3: invoices and expenses

Run `supabase/phase3.sql` in Supabase first (once). Then **Clear demo data** and **Load demo data** again, so the demo includes invoices and expenses.

### P. Invoices from the demo
- [ ] **Invoices**: Outstanding shows **DEMO-0001** for The Laurels as **Overdue** (a visit plus the licence recharge, £315.00). **DEMO-0002** for Seaview House shows as **Paid**.
- [ ] **To bill**: Seaview House and The Laurels list their recent completed visits. Downsview Court's visits and the free taster are not listed.
- [ ] Today shows alerts for the overdue invoice and for homes to invoice.

### Q. Draft → issue → send → paid (laptop)
- [ ] To bill → The Laurels → **Create draft**. Expect: one line per visit at £139.00. The licence recharge is not added again (it's on DEMO-0001).
- [ ] **+ Add another item**, e.g. "Christmas special", qty 1, £50. Edit a line's price, then remove a line. The total follows each change.
- [ ] **Preview PDF**: it says "DRAFT – not yet issued", shows "No VAT is charged", and has your bank details from Settings.
- [ ] **Issue invoice** with today's date. Expect: it becomes **DEMO-0003** (demo homes use the demo series), due in 14 days, and the lines can no longer be edited.
- [ ] If SMTP is set up: **Email the invoice** to yourself. The email arrives with the PDF and a copy is in the Normal Shoes inbox. Otherwise **Download PDF**, then **Mark as sent**.
- [ ] **Record payment**, then **Undo payment**, then record it again.
- [ ] On another issued invoice, **Void** it with a reason. Expect: its visits are back under To bill.

### R. A real invoice number (test project only)
- [ ] **Skip this on Callum's live data**: an issued number is used for good, and a home with invoices can't be deleted. On a spare Supabase project, add a real (non-demo) client with a completed visit, create a draft, **delete** it, then create another and issue it. Expect: **INV-0001**, with no gap. (The database tests check the same thing automatically.)

### S. Licence recharge
- [ ] On The Laurels, open a draft (create one if needed). Then add a new Normal Shoes-managed licence with an amount paid and "recharge at cost". Expect: "The recharge has been added to the open draft invoice".

### T. Expenses (phone)
- [ ] **More → Expenses** (or **+ Expense** on Today). Add one with **Receipt → take a photo**. Expect: it saves, and **View receipt** opens the photo.
- [ ] Add one with no receipt. Expect: a "No receipt" tag.
- [ ] Turn on Airplane mode, fill in an expense and save. Expect: an error saying nothing was lost. Turn signal back on and save again (choose the photo again).
- [ ] **Mileage** tab: the recent demo visits are listed with 45p/mile amounts. **Claim** one, then **Claim all**. They move into the expenses list.
- [ ] **Licence payments** tab: The Laurels' £176.00 payment to Filmbank. **Record** it; it appears under "Normal Shoes – licence".
- [ ] The category totals and the **tax year** switch (2026-27, 2025-26…) add up.

### U. Tidy up
- [ ] **Clear demo data**. Expect: all DEMO invoices and demo expenses are gone; your own records stay.

## Phase 4: equipment and compliance

Run `supabase/phase4.sql` in Supabase first (once). Then **Clear demo data** and **Load demo data** again.

### V. Equipment and PAT
- [ ] **More → Equipment**: Demo kit 1 lists six items. The Blu-ray player shows **PAT overdue**, the extension reel **Failed / repair**, the projector **PAT due**, and the screen and HDMI cable **No PAT needed**.
- [ ] Today shows urgent alerts for the Blu-ray player and the extension reel, because the kit is booked in the next fortnight.
- [ ] Open an upcoming Seaview booking. Expect: a red box saying 2 items in the kit aren't safe to take.
- [ ] **PAT** tab → **Record a PAT session**: tick the Blu-ray player, choose a certificate photo, save. Expect: it shows PAT OK, and its alert goes.
- [ ] Open the extension reel and record a **Pass**. Expect: it goes back in service. Record a **Fail** without notes. Expect: "Say what failed."
- [ ] **+ Add** an item; untick "Needs PAT" for a cable. **Retire** an item, then show retired items.
- [ ] On the projector, **Add £899.00 purchase to expenses**. It appears in Expenses under Equipment, and the button goes.

### W. Insurance and DBS
- [ ] **Compliance → Insurance**: the demo public liability policy (£5m, current) and the equipment policy ending in 25 days, which also shows on Today.
- [ ] Edit the public liability policy and upload its certificate. Expect: the "certificate not uploaded" alert goes.
- [ ] Add a policy with cover "2m". Expect: it saves as £2m. (Delete it afterwards.)
- [ ] **DBS**: the demo enhanced check, renew by about six months from now. Edit it, tick the Update Service without a renewal date. Expect: an error asking for it.

### X. Compliance pack
- [ ] Open The Laurels client → **Compliance pack**. With the defaults, **Download pack**. Expect: a PDF with insurance, DBS details (number and date), Demo kit 1's PAT dates with the failed or overdue items marked, The Laurels' licence and agreement, then copies of the certificates you uploaded.
- [ ] Tick **DBS certificate**, but don't upload a DBS copy. Expect: the pack lists it as not attached.
- [ ] Phone: make a pack and open it from the download.

### Y. Tidy up
- [ ] **Clear demo data**. Expect: the demo equipment, PAT tests, policies and DBS check are gone; anything you added yourself stays.

## Phase 5: reports, settings and exports

No SQL to run. **Load demo data** first, so the reports have something to show.

### Z1. Reports
- [ ] **More → Reports → Profit and loss**: this tax year's months, with income, expenses and profit, a chart, and a yellow "Includes demo data" banner.
- [ ] Switch between **Cash basis** and **Invoiced**. Expect: unpaid demo invoices count only under Invoiced.
- [ ] **Download P&L (CSV)** and **Every transaction (CSV)**; open both in Excel. Expect: £ signs and amounts read correctly, with the SA103 summary at the bottom of the P&L.
- [ ] Hover a chart column to see its amount. Open **Show the numbers** under a chart.
- [ ] **Visits** tab: visits by month and by home. **Licences** tab: counts by status and manager, costs, and the CSV.

### Z2. Today (desktop)
- [ ] Under the usual cards: **This month**, **Tax year so far**, **Clients**, and the two 12-month charts. On a phone none of this shows.

### Z3. Settings
- [ ] **Logo**: the Normal Shoes logo shows on the sign-in page, in the sidebar (phone: top bar), and at the top of an invoice PDF, a booking agreement, a compliance pack and the Filmbank return. Upload a different PNG in Settings: it replaces the built-in one everywhere. **Use the built-in logo** puts Normal Shoes back.
- [ ] **Download all data (.zip)**: unzip it. Expect: one CSV per table and a README.txt with row counts.

### Z4. Tidy up
- [ ] **Clear demo data**. Expect: Reports show only your own figures and the banner goes.

## Pop-up cinema, Part 1: venues, screenings and the rules

First, in Supabase → SQL Editor, run `supabase/popups.sql` once. Then **Load demo data** (Settings).

### P1. Venues
- [ ] **More → Pop-up cinema → Venues**: two demo venues. Steyning Centre shows "Licensed for films"; The Old Barn Garden shows "Needs a TEN" and "Risk assessment due".
- [ ] Add a venue of your own. Open it: an amber box says screenings there need a TEN until you tick that its premises licence covers films.
- [ ] Fill in its **risk assessment** and save. **Download PDF**: it lists every check, ticked or not, with your notes and the review date.

### P2. Screenings and the checklist
- [ ] **Screenings**: the demo Steyning screening is **Confirmed**; the Old Barn one is a **Draft** with things to do.
- [ ] Open the draft. Expect: a checklist with amber marks for the film licence, the TEN, the agreement and the risk assessment, and no **Confirm** button.
- [ ] Edit it: set the licence to Confirmed with a reference, write some agreement terms, and enter dates the TEN was given and acknowledged. The list at the bottom of the form shrinks as you go. Only the venue's risk assessment is left: do it on the venue page, come back, and **Confirm screening**.
- [ ] **Mark on sale**. Expect: a **Listing text** box to copy for posters.
- [ ] On the confirmed Steyning screening, edit the tickets to more than 120. Expect: it refuses to save, saying there are more tickets than the venue holds.
- [ ] New screening at The Old Barn with **Temporary Event Notice**, about 10 days ahead. Expect: the form says the last day to give the notice; within a week of it, Today shows an alert.

### P3. One diary
- [ ] Book a care-home visit at the same time as a screening's get-in to clear-out. Expect: it refuses, saying it clashes with a pop-up screening (and the other way round).
- [ ] **Calendar**: screenings show in purple with a ★, next to the care-home visits. **Today**: a "Pop-up screenings, next two weeks" card.

### P4. Tidy up
- [ ] Cancel a screening (a reason is needed), then delete it. Expect: only drafts and cancelled screenings can be deleted.
- [ ] **Clear demo data**. Expect: the demo venues and screenings go; your own stay.

## Pop-up cinema, Part 2: tickets, costs and profit

First, in Supabase → SQL Editor, run `supabase/popup-money.sql` once. Then **Clear demo data** and **Load demo data** again (Settings) to get the demo ticket sales.

### P5. Tickets
- [ ] Open the confirmed Steyning screening. **Tickets and money**: 14 tickets sold of 100, one order struck through as refunded, ticket-site fees counted as a cost, a £24 posters cost, and the profit.
- [ ] **Record sales by hand**: On the door, 3 tickets, £24. Expect: 17 sold.
- [ ] **Import from ticketing site**: upload a TicketSource or Eventbrite orders export (CSV or Excel). Expect: a message with how many new orders and tickets. Import the same file again: nothing new, "already recorded".
- [ ] Mark an order **Refunded**: the tickets and income drop. **Not refunded** puts it back.
- [ ] Record a door sale bigger than the tickets on offer. Expect: a red "Too many tickets" warning (the sale is still kept: it happened).
- [ ] On a hired screening, there's no tickets section: only the fee and the invoice.

### P6. Costs and profit
- [ ] **Record film fee** and **Record venue hire**: each adds an expense linked to the screening, worked out from the takings. Pressing again says it's already recorded.
- [ ] **Expenses → Add an expense**: pick a **Pop-up screening**. Expect: it shows in that screening's costs.
- [ ] **Reports → Pop-ups**: each screening with income, costs and profit, then tables by venue and by film.
- [ ] **Reports → Profit and loss**: switch between **Whole business**, **Care homes** and **Pop-up cinema**. Expect: a blue note with the shared costs left out of the split, and a **Pop-up tickets** column. **Self Assessment** stays the whole business.

### P7. Invoicing a venue
- [ ] The demo has a **hired** Steyning screening from last month, marked done. Expect: **Invoices → To bill** lists it under "Pop-up screenings to invoice", and Today has an alert.
- [ ] **Create invoice**: a draft to the venue opens, with one line at the agreed fee. Its PDF is addressed to the venue. (Don't issue it on real data: delete the draft.)
- [ ] With the draft still there, try to move the screening's date. Expect: it refuses until the invoice is voided or deleted.

### P8. Tidy up
- [ ] **Clear demo data**. Expect: the demo sales and screenings go; your own stay.

## Reporting back

For each problem, say which scenario it was, what you expected and what happened. A screenshot helps.
