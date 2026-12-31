# Vendor history, merging and bills: product spec (phase 2)

Status: 2A released 30 Dec 2026. 2B built, its migration applied to production 31 Dec 2026, not released.
Builds on `docs/VENDORS_PHASE1.md`, released 30 Dec 2026.
Path: staff/admin only. Nothing in the customer path or customer bundle changes.

## 1. Problem

Phase 1 records new paid-outs against a vendor. Three gaps remain:

- **No history.** The Vendors page shows this month's total, but not the payments
  behind it. Paid-outs from before phase 1 have no vendor.
- **Duplicates stay.** If a cashier adds "Al Noor Veg" beside "Al Noor
  Vegetables", a manager can only deactivate one, and the totals stay split.
- **Bills are separate.** A Finance bill still has a typed supplier name, so an
  owner can't see a vendor's bills and payments together.

What this means for the order of work:

- The pilot has far more paid-outs than bills, so history comes first and bills second.
- Most old paid-outs repeat a small set of texts, so they can be given a vendor in
  groups instead of one by one.
- A bill can be "paid, cash" without being matched to a paid-out. Adding bills and
  paid-outs together could count one payment twice.
- Finance has no way to mark a saved bill as paid, except by matching a paid-out.

## 2. Goal and non-goals

**Goal:** a manager opens one vendor and sees every payment and bill for it, with
no duplicates and no amount counted twice.

**Two releases, each useful alone:**
- **2A, history and tidying:** vendor page, vendors for old paid-outs, merging.
- **2B, bills:** bills use the vendor list and appear on the vendor page.

**Later (phase 3):** balances owed, opening balances, credit terms, one payment
for several bills, several payments for one bill, statements.

**Never changes:** expected cash, card terminal totals, close and correction
rules, bill amounts and VAT, Finance report totals (except when someone marks a
bill as paid), and the text in closed reports.

## 3. Decisions to confirm

The spec is written as if each recommendation is accepted.

| # | Question | Recommendation |
|---|---|---|
| 1 | Give old paid-outs a vendor in groups? This is **new**; it wasn't in the phase 1 plan. | Yes. Without it, every vendor's history starts on 30 Dec 2026 |
| 2 | Add "Mark as paid" to unpaid bills? Also **new**. | Yes. Without it, "Not paid yet" is wrong as soon as a bill is paid by bank transfer |
| 3 | Who can merge vendors? | Owners, admins and managers, as for editing |
| 4 | Is a vendor compulsory on a bill? | No. Rent or a government fee may not need one |
| 5 | Can a merge be undone in the app? | No. A confirmation shows what will move, and the audit log keeps enough to reverse it by hand |

## 4. Who can do what

| Action | Staff | Manager | Owner, admin |
|---|---|---|---|
| Open a vendor's page and see paid-outs | No | Yes | Yes |
| See that vendor's bills | No | With Finance "view" | Yes |
| Set vendors on old paid-outs, merge vendors | No | Yes | Yes |
| Pick or add a vendor while adding a bill | With Finance "create" | With Finance "create" | Yes |
| Change a saved bill's vendor, mark it as paid | With Finance "approve" | With Finance "approve" | Yes |

A vendor added from a bill by staff is marked "New, to check", as at the till.
Staff still receive only vendor names. The Finance rows also need the `finance` plan.

## 5. Release 2A: history and tidying

### 5.1 Vendor page (`/admin/shifts/vendors/[vendorId]`)

Opened by tapping a vendor's name on the Vendors page.

1. **Header:** name, phone, tax number, notes, status, and Edit, Merge and
   Deactivate.
2. **Paid from shifts:** this month, last month and this year, each split into
   cash and card. Uses the restaurant's time zone and leaves out voided paid-outs.
3. **Payments:** newest first, 50 at a time, with a month filter. It
   opens on this month, or the latest month with payments. Each row shows
   the date, cash or card, amount, text as recorded, who recorded it, and a link to
   the shift report.
4. **Bills:** added in 2B.

A voided paid-out is shown crossed out and is not in any total. A merged vendor's
address opens the vendor it was merged into.

### 5.2 Vendors for old paid-outs (`/admin/shifts/vendors/untagged`)

Linked from the Vendors page as "Payments without a vendor (N)".

- Paid-outs with the same text are one row, ignoring case and extra spaces:
  text, number of payments, total amount, first and last date. Biggest groups first.
- For each group: pick a vendor, add a new one, or choose **Not a vendor**.
- Before saving, it shows the count and total, and lets the manager open the list
  and untick payments that don't belong.
- **Not a vendor** hides that text for this restaurant, for example "petrol". A
  "Show hidden" switch brings it back. It changes no paid-out.
- Included: closed shifts only. Left out: voided paid-outs, salary advances and
  paid-outs that already have a vendor. Open shifts use **Set vendor** as today.
- Only `vendor_id` changes. The recorded text and every closed report stay the same.
- Nothing is guessed or saved automatically. A similar vendor name may be offered
  first in the picker.

### 5.3 Merging duplicates

From a vendor's page: **Merge into another vendor**.

1. Choose the vendor to keep. Only active vendors are offered.
2. The confirmation shows both names and what moves: "42 payments, AED 6,310 and
   3 bills will move to Al Noor Vegetables. This can't be undone here."
3. After saving:
   - Every paid-out and bill moves to the kept vendor, voided ones included.
   - The kept vendor's own details win. Its empty phone, tax number and usual
     category are filled from the other vendor. Notes are not combined.
   - The other vendor leaves all lists and can't be reactivated. Its name becomes
     another name for the kept vendor, so typing it at the till finds the right one.
   - Recorded texts and supplier names on bills stay as written.

The confirmation also offers "Keep the other one instead". The kept vendor's page
lists the merged names as "Also written as".

The Vendors page shows "Possible duplicates", at most five pairs, when every word of
the shorter name matches a word of the other. This is stricter than the picker, so
"City Gas" and "City Bakery" are not reported. It is a hint only.

## 6. Release 2B: bills

### 6.1 Adding a bill

"Who is it from?" becomes the vendor picker in every place that has a supplier:
the simple form, the full form, scanned bill review, and "Save it as a bill" on
Finance paid-outs.

- **Scanned bill:** if the name read from the bill is a vendor's name or other
  name, that vendor is chosen. If it is only similar, the vendor is suggested and
  the person decides.
- **No match:** `Add "…" as a new vendor`, or **Save without a vendor**, which
  keeps the typed text as today.
- **Pre-fill:** category in this order: the vendor's usual category, then the one
  used last time. A category the person already chose is never replaced.
- The bill keeps `supplier_name` as text, filled with the vendor's name when
  saved. Existing screens and reports that read it keep working.

- If a save is refused, the form shows why and keeps everything typed.

Supplier names on ingredient prices stay as text in this phase.

### 6.2 Saved bills

- **Set / Change vendor** on any bill that isn't void. It changes the vendor only,
  not the supplier text, amounts, category or status.
- **Mark as paid** on an approved, unpaid bill: date (not in the future) and method:
  bank transfer, card, cash not from the till, or other. Cash from the till is not
  offered; the help text says to use Paid-outs so the till stays correct.
- **Undo paid** puts any approved, paid bill back to unpaid, unless it is matched to
  a paid-out. It is not limited to bills paid with the button.
- Finance home also lists older unpaid bills under the latest ten, so they can still
  be marked as paid.
- Partly paid bills have no button in this phase. Marking one as fully paid would
  move the earlier payment to the new date in the cash report. Phase 3 solves this
  by storing each payment.

### 6.3 Matching a bill to a paid-out

- If only one side has a vendor, the other side gets it.
- If both have different vendors, the page warns and the approver must tick "Yes,
  this is the right bill". The server checks this too. Neither side is changed.
- Bills of the same vendor are listed first among the suggested matches.
- Paying a bill from the till uses the bill's vendor. Phase 1 matched by name.

### 6.4 Bills on the vendor page

Shown above Payments, only to people with Finance "view":

- **Paid other ways:** payments on approved bills that are not matched to a paid-out,
  for this year.
- **Not paid yet:** number and total of approved unpaid bills. Partly paid bills are
  listed with total and paid so far, or "amount paid not recorded".
- **Bills:** date, invoice number, total, status, and a link to the scanned file.

**Counting rule.** "Paid from shifts" counts paid-outs. "Paid other ways" counts
bills with no active match. A matched bill is never added again. The two figures
have separate labels and are **not** added into one total, because an unmatched
cash bill may be the same money as a paid-out.

When an unmatched paid bill and an unmatched paid-out of one vendor have the same
amount within 3 days, both show "May be the same payment", with a link to match
them. Nothing is matched automatically.

This is not a balance: there are no opening balances yet, and the page says so.

## 7. Data

Each release has its own migration, applied to production before its code is merged.

### 7.1 Release 2A

**`vendors`**: add `merged_into_id` (nullable), `merged_at` and `merged_by`.
- `(merged_into_id, restaurant_id)` is a foreign key to `vendors`, `NO ACTION`, so
  deleting a restaurant still works.
- Checks: a vendor can't be merged into itself; a merged vendor is always inactive.

**`vendor_ignored_texts`**: `restaurant_id`, `text_key`, `created_by`, `created_at`,
unique on the first two. Manager read, no browser writes, like `vendors`.

**Functions** (service role only; role checked inside, as in phase 1):

| Function | Does |
|---|---|
| `get_vendor_history` | Totals and one page of payments |
| `get_untagged_paid_out_groups` | Groups by `vendor_name_key(reason)` |
| `get_untagged_paid_outs_for_text` | The newest 500 payments of one group, to tick or untick |
| `set_vendor_for_paid_outs` | Up to 500 paid-out ids, one vendor. Re-checks every rule in 5.2 and reports how many were skipped |
| `set_vendor_text_ignored` | Hide or show a text |
| `merge_vendors` | Everything in 5.3, in one transaction |
| `resolve_paid_out_vendor` (redefined) | Follows `merged_into_id`, by id and by name |
| `save_vendor`, `set_vendor_status` (redefined) | Refuse changes to a merged vendor. Renaming to a merged name swaps the two |
| `finance_pay_expense_from_till` (redefined) | A bill under a merged name counts for the kept vendor |

Migration: `supabase/migrations/20270126090000_vendor_history_and_merge.sql`.

`merge_vendors` locks both vendors in id order. A paid-out saved at the same moment
waits, then lands on the kept vendor. `set_shift_paid_out_vendor` locks the paid-out
before the vendor, so the two can deadlock; Postgres cancels one safely, and the
app shows "Someone else is changing this vendor. Try again."

If X was already merged into Y, merging Y into Z also points X to Z, so there is
never a chain.

### 7.2 Release 2B

**`finance_expenses`**: add nullable `vendor_id` with a `(vendor_id, restaurant_id)`
foreign key, `NO ACTION`, and an index on `(restaurant_id, vendor_id, incurred_on)`
where it is set.

**How new bills get their vendor.** Bills are created through several functions
and one direct insert, all of which already pass `supplier_name`. Instead of
redefining them all:
- The server looks up the chosen vendor and passes its current name.
- A trigger on insert sets `vendor_id` from that name within the restaurant,
  following merges. It never creates a vendor or replaces a given `vendor_id`.
- A new vendor is created just before the bill, after all other input is checked.
  If the bill then fails, the vendor stays as "New, to check". This is looser than
  the paid-out rule and is accepted here to leave the bill functions unchanged.

**Other changes:**
- A trigger on new `finance_paid_out_links` rows fills the missing vendor (6.3).
- `finance_pay_expense_from_till` uses `vendor_id`.
- New `set_finance_expense_vendor`, `mark_finance_expense_paid` and
  `undo_finance_expense_paid`.
- New `get_vendor_bills` (vendor page) and `resolve_bill_vendor` (the name to save).
- `merge_vendors` also moves bills.
- `getSupplierMemory` looks up by vendor first, then by name.
- **Existing bills** get a vendor in the migration only on an exact name match.
  The rest use Set vendor.

### 7.3 Audit

Reuse `finance_audit_events`. Bill changes are already recorded by a trigger. Add:
- one `vendor` / `merge` event with both vendors before the merge and the ids of
  every row moved, so it can be reversed by hand;
- one `paid_out_vendor` event for each paid-out given a vendor in bulk.

## 8. Rules for edge cases

| Case | What happens |
|---|---|
| Vendor id from another restaurant | "Vendor not found", in every function |
| Vendor merged while a cashier has the form open | The paid-out saves to the kept vendor |
| Cashier types a merged vendor's old name | The kept vendor is used; no duplicate is created |
| Two managers merge A into B and B into A at once | The first wins; the second sees that the vendor was already merged |
| Kept vendor is deactivated during the merge | Not merged; nothing moves |
| Kept vendor is renamed to the merged one's name | Allowed; the two names swap |
| Merge involves an open shift | Its paid-outs move too; their text is unchanged |
| Old paid-out gets a vendor from someone else first | It is skipped and counted in the message |
| Old paid-out is voided before saving | Skipped and counted |
| Same text was used for two suppliers, e.g. "milk" | The manager unticks some and saves the group in two parts |
| New "Other" paid-out uses a hidden text | It stays hidden |
| Scanned supplier name is over 120 characters | Kept as text; shorten it to add a vendor |
| Vendor deactivated while a bill form is open | Not saved with that vendor; other fields are kept |
| Bill approved from a draft | Keeps its vendor |
| Bill is voided | Keeps its vendor, leaves all totals, and its paid-out is released as today |
| Match is removed | Both keep their vendors. The bill stays paid, as today, so it moves to "Paid other ways" and may show the "same payment" hint |
| Paid bill has no paid date | Counted on the bill date |
| Restaurant without Finance, or not in AED | Gets all of 2A. No bills section |
| Finance is turned off later | Bills section disappears; data stays |

## 9. Code map

| Area | Files |
|---|---|
| Vendor page, old paid-outs | new `src/app/admin/shifts/vendors/[vendorId]/`, `.../untagged/` |
| Merge | new `src/app/admin/shifts/vendors/merge/`, `src/components/admin/MergeVendorsForm.tsx`, `src/app/admin/shifts/vendors/actions.ts` |
| Old paid-outs form | `src/components/admin/UntaggedPaidOuts.tsx` |
| Slow page changes | `src/components/admin/RedrawAfterNavigation.tsx`: without it, a page with a long list could stay undrawn for up to 15 seconds |
| Data and helpers | `src/lib/vendor-data.ts`, `src/lib/vendors.ts` |
| Picker | `src/components/admin/VendorPicker.tsx`, shared; bills may also keep plain text |
| Bill forms | `SimpleBillForm.tsx`, `FinanceBillReviewForm.tsx`, `finance/new/page.tsx`, `finance/documents/[documentId]/page.tsx`, `finance/paid-outs/page.tsx` |
| Bill actions | `finance/actions.ts`, `finance/documents/actions.ts`, `finance/paid-outs/actions.ts` |
| New bill parts | `BillVendorField.tsx`, `FullBillForm.tsx`, `BillActions.tsx`, `MarkBillPaidForm.tsx`, `PaidOutMatchForms.tsx`, `VendorBillsSection.tsx`, `finance/bills/`, `src/lib/bill-vendor.ts`, `src/lib/form-error.ts` |
| Bill lists | `finance/page.tsx`, `SimpleFinanceHome.tsx`, `src/lib/finance-data.ts` |

## 10. Tests

- **Database, 2A:** tenant isolation, staff refused, merge moves everything once,
  no chains, old name resolves after a merge, merge during a paid-out, bulk rules,
  restaurant deletion still works.
- **Money safety:** shift summaries, closed report snapshots and Finance report
  totals are identical before and after a merge and a bulk change.
- **Database, 2B:** every way of creating a bill gets the right vendor, including
  scan, from the till, receipt and convert; matching fills only an empty side; no
  payment is in both figures.
- **Mark as paid:** the cash report changes only on the chosen date, and Undo
  restores it exactly.
- **Unit:** grouping, hints, pre-fill order, access table in section 4.
- **Browser, phone size:** old paid-outs, merge, add a bill with a vendor. Add
  these to the repo's browser suite, along with the phase 1 vendor checks.

## 11. Rollout

1. Build 2A. Confirm the production project, apply its migration, then merge.
2. A manager works through "Payments without a vendor" at the pilot. This also
   fills the vendor list with the names staff really use.
3. Two weeks later, check the phase 1 measures. If most new paid-outs are still
   "Other", fix the picker before 2B.
4. Build and release 2B the same way.

**Rollback:** revert the code; new columns can stay. The code must be reverted
before any function is restored. Merges and vendors given to old paid-outs stay in
place. After reverting 2A, the merged vendor simply appears as inactive.

## 12. How we know it works

Four weeks after 2A at the pilot:
- At least 80% of all paid-outs, old ones included, have a vendor or a text marked
  "Not a vendor". Salary advances are left out.
- No pair of active vendors is the same supplier.
- The owner can name the five biggest vendors of the year from the app.

Four weeks after 2B:
- At least 90% of new bills with a supplier have a vendor.
- No "May be the same payment" hint is older than a week.

If few bills are being added by then, find out why before starting phase 3.
Balances are only as good as the bills behind them.
