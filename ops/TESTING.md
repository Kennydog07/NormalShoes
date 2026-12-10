# Testing Phase 1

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

## Reporting back

For each problem, say which scenario it was, what you expected and what happened. A screenshot helps.
