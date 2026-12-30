# Vendors on paid-outs: product spec (phase 1)

Status: built (30 Dec 2026). The migration is on production; the code is not merged yet.
Path: staff/admin only. Nothing in the customer path or customer bundle changes.

## 1. Problem

A shift paid-out stores an amount and a free-text reason. "Milk Ahmed" and
"ahmed milk shop" are the same supplier, but nothing in the app knows that, so
an owner cannot answer "how much did we pay Ahmed this month?". Finance bills
have the same gap: the supplier is typed text on each bill.

## 2. Goal and non-goals

**Goal:** every payment to a supplier from a shift, by cash or business card,
is recorded against a named vendor, with no more work for the cashier than today.

**Later phases, not in this one:**
- Phase 2: bills use the vendor list, a page per vendor, merging duplicates.
- Phase 3: balances, opening balances, credit terms, one payment for several
  bills, bank transfers, statements.

**Never changes:** expected cash, the card terminal total, close and correction
rules, and the text and totals in report versions that already exist.

## 3. Decisions

Built this way.

| Question | Decision |
|---|---|
| Can cashiers add a vendor? | Yes, by name only. It is marked "New" until a manager checks it. |
| Which plans? | Every plan with shifts (`pos`). Finance is not required. |
| Is a vendor compulsory? | No. The cashier chooses Vendor or Other. |
| Countries | All. The Finance hand-over stays AED-only, as today. |

## 4. Who can do what

| Action | Staff | Manager, owner, admin |
|---|---|---|
| See active vendor names in the picker | Yes | Yes |
| Record a paid-out to a vendor | Own open shift | Any open shift |
| Add a vendor by name while recording a paid-out | Own open shift | Yes |
| Change the vendor on a paid-out | Own open shift | Also after close |
| See phone, tax number, notes and monthly totals | No | Yes |
| Add, edit, confirm, deactivate, reactivate vendors | No | Yes |

The usual expense category is shown only to people with Finance access.

## 5. Screens

### 5.1 Paid-out form (Shifts, cash and card)

1. **Amount**, as now.
2. **Paid to:** `Vendor` | `Other`. Starts on Vendor.
3. If **Vendor**: a search box. Before typing, it shows up to 6 vendors most
   recently paid by this restaurant, then the rest A to Z.
   - No exact match: `Add "Al Noor Vegetables" as a new vendor`.
   - Similar names are listed above the add option, so "Al Noor Veg" is seen first.
   - **Note (optional):** e.g. "invoice 1043".
4. If **Other**: **Reason**, required, exactly as today. Help text: "For anything
   that isn't a vendor, such as petrol or parking. Pay salary advances from Staff."

All values, including the vendor, survive the existing "same amount already
recorded" warning. The form stays usable with a keyboard and on a phone.

A new vendor is created only when the paid-out itself is saved. An abandoned or
rejected form leaves no vendor behind.

### 5.2 Paid-out lists

- The line reads "Al Noor Vegetables: invoice 1043", or just the vendor name.
- **Change vendor** opens the same picker. Not offered on a voided paid-out or a
  salary advance.
- An untagged "Other" paid-out has **Set vendor**, so old entries can be tagged.
  Nothing is tagged automatically from old text.
- After the shift is closed, managers do this in a "Vendors paid" section on the
  shift report page. It is not printed.

### 5.3 Vendors page (`/admin/shifts/vendors`, managers)

Reached from a "Vendors" link on the Shifts page.

- **New, to check** at the top: name, who added it, and Confirm / Edit / Deactivate.
- **Active vendors:** name, phone, last paid, and paid this month (cash, card, total).
- **Inactive vendors:** collapsed, with Reactivate.
- **Edit:** name (required), phone, tax number (TRN), usual expense category, notes.

"Paid this month" uses the restaurant's time zone and the date the paid-out was
recorded, and leaves out voided paid-outs. It is labelled "Paid from shifts", as it does not
include bank transfers or bills paid outside a shift.

### 5.4 Finance, "Paid-outs without a bill"

- Each row shows its vendor.
- "Save it as a bill" pre-fills the supplier with the vendor's name and the
  category with the vendor's usual category. The approver can change both.

### 5.5 Reports

Shift report, business day report, printouts and the WhatsApp summary show the
vendor inside the paid-out line, with no layout change (see 6.2).

## 6. Data

One new migration, applied to production before the code is merged.

### 6.1 Table `vendors`

| Column | Rule |
|---|---|
| `id`, `restaurant_id` | Unique together, for tenant-consistent foreign keys |
| `name` | 1 to 120 characters after trimming |
| `name_key` | Generated: lower case, trimmed, repeated spaces collapsed |
| `phone`, `tax_number`, `notes` | Optional, with length limits |
| `default_category_id` | Optional; `(id, restaurant_id)` foreign key to `finance_categories` |
| `is_active` | Default true |
| `reviewed_at`, `reviewed_by` | Null means "New, to check" |
| `created_by`, `updated_by`, `created_at`, `updated_at` | As on other tables |

- Unique on `(restaurant_id, name_key)`, active and inactive together.
- Row-level security: read for `restaurant_admin`, `owner` and `manager` of that
  restaurant. Staff get **no** direct read, because row rules can't hide the phone
  and tax number columns. The server sends the picker only `id` and `name`.
- No insert, update or delete policy. Writes use service-role functions.
- Vendors are deactivated, never deleted.

### 6.2 Paid-outs

Add to both `shift_cash_paid_outs` and `shift_card_paid_outs`:
- `vendor_id`, nullable, with a `(vendor_id, restaurant_id)` foreign key to
  `vendors`. Use the default `NO ACTION`, not `RESTRICT`, so permanently deleting
  a restaurant still works.
- An index on `(restaurant_id, vendor_id, recorded_at)` where `vendor_id` is set.
- `vendor_note`, nullable, up to 170 characters.

**`reason` stays required and holds readable text:** `<vendor>` or
`<vendor>: <note>`, always within the 300-character limit. Paying a bill from the
till and salary advances already write `reason` this way. Report snapshots,
printing, sharing and Finance all read `reason`, so none of them need changing.

`vendor_id` is what totals use; `reason` is the text as recorded.

### 6.3 Functions

All are service-role only, with execute revoked from `public`, `anon` and `authenticated`.

- **`add_shift_vendor_paid_out`**: kind, shift, amount, note, and either an
  existing vendor or a new vendor name. In one transaction it finds or creates
  the vendor, calls the existing `add_shift_cash_paid_out` or
  `add_shift_card_paid_out`, then sets `vendor_id` and `vendor_note`.
  The existing functions are not redefined or given new parameters: Finance and
  salary advances call the cash one, and an overload could make those calls ambiguous.
- **`set_shift_paid_out_vendor`**: sets, changes or clears the vendor under the
  rules in section 7.
- **`save_vendor`** and **`set_vendor_status`** (confirm, deactivate, reactivate): managers only. The role is
  checked inside the function as well as in the server action.
- **Unbilled lists:** the vendor is loaded in the app with a second query scoped by
  restaurant. The two `get_finance_unbilled_*` functions keep their return shape.
- **`finance_pay_expense_from_till`** is redefined with one addition: if the bill's
  supplier exactly matches an active vendor's `name_key`, the new paid-out gets
  that `vendor_id`. It never creates a vendor. Without this, those payments would
  be missing from the vendor's monthly total.

### 6.4 Audit

Reuse `finance_audit_events`, adding entity types `vendor` and `paid_out_vendor`
to its check. Start from the live constraint, because several migrations have
replaced it. Record the person and the before and after state for vendor
create, edit, confirm, deactivate and reactivate, and for every vendor change on
a paid-out.

## 7. Rules for edge cases

| Case | What happens |
|---|---|
| Two cashiers add the same name at once | The unique key decides; the second paid-out uses the first vendor |
| New name differs only by case or spaces | Uses the existing vendor |
| New name matches an inactive vendor | Not saved. "This vendor is inactive. Ask a manager, or record it as Other." |
| Vendor deactivated while the form is open | Same message; the amount and note are kept |
| Vendor ID from another restaurant | Rejected as "Vendor not found" |
| Cash count is locked | Staff can't add a cash paid-out or change its vendor, as today |
| Vendor changed while the shift is open | `vendor_id` and `reason` both change |
| Vendor changed after close | Managers only. Only `vendor_id` changes, so `reason` and existing reports stay as recorded. No new report version |
| Vendor changed after the business day is closed | Allowed for managers, same as above, because no total changes |
| Vendor changed after a bill is linked | Allowed. The bill's supplier is not changed, and the screen says so |
| "Set vendor" on an Other entry, shift open | The old reason becomes the note, cut to 170 characters if longer; the audit keeps the full text |
| Paid-out created by paying a bill from the till | Managers can set or change its vendor. Only `vendor_id` changes; `reason` keeps the bill details |
| Vendor cleared, shift open | The cashier must give a reason |
| Vendor cleared after close | `reason` stays as recorded |
| Vendor renamed | New name in the picker and totals; old `reason` text is unchanged |
| Paid-out voided | Keeps its vendor, leaves the totals, and can't be re-tagged |
| Page left open from before the release | A form without a "Paid to" value is saved as Other |

## 8. Code map

| Area | Files |
|---|---|
| Migration | `supabase/migrations/20270125090000_vendors_phase1.sql` |
| Vendor data and pure helpers | new `src/lib/vendor-data.ts`, `src/lib/vendors.ts` |
| Picker | new `src/components/admin/VendorPicker.tsx` |
| Paid-out form | `PaidOutForm` in `src/components/admin/ShiftForms.tsx`; saving and refreshing in `useStickyFormAction.ts` |
| Paid-out actions | `src/app/admin/shifts/actions.ts` |
| Lists | `src/app/admin/shifts/page.tsx`, `src/app/admin/shifts/[id]/report/page.tsx` |
| Vendors page | new `src/app/admin/shifts/vendors/` (gets the `pos` check from the Shifts layout) |
| Finance hand-over | `src/lib/finance-paid-out-data.ts`, `src/app/admin/finance/paid-outs/page.tsx` |

## 9. Tests

- **Database** (`supabase/tests/vendors_phase1.sql`): tenant isolation, staff can't
  read `vendors`, no browser writes, staff limited to their own open shift,
  duplicate names, rollback leaves no orphan vendor, restaurant deletion still works.
- **Money safety:** the shift summary is identical for the same paid-out recorded as
  Vendor and as Other, for cash and card. Changing a vendor after close leaves
  the report snapshot and version unchanged.
- **Unit:** name normalising, reason text and length limits, every row in section 7.
- **Existing flows:** salary advance from the till, bill paid from the till, receipt
  attached to a paid-out, void before and after close.
- **Browser, phone size:** pick a vendor, add a new one, duplicate warning, Other.
  Run by hand against a local database for this build; not in the repo's browser suite.

## 10. Rollout

1. Confirm the production project, then apply the migration. It only adds a table,
   nullable columns and functions, plus the two replacements named in section 6.
   The current app keeps working on it.
2. Merge the code.
3. Before the first shift, a manager adds Chai Xpress's regular vendors.
4. Check one real shift: totals, print, WhatsApp summary, Finance list.

**Rollback:** revert the code. The new columns can stay, as older code ignores them
and `reason` still reads correctly.

## 11. How we know it works

After 4 weeks at Chai Xpress:
- At least 80% of paid-outs, excluding salary advances, have a vendor.
- Fewer than 1 in 10 vendors added by cashiers are duplicates.
- The owner can read each vendor's monthly paid total without a spreadsheet.

If most entries are still "Other", fix the picker before starting phase 2.

## 12. Build order

1. Migration and database tests.
2. Vendors page.
3. Picker, paid-out form and Change vendor.
4. Finance pre-fill.

Release 1 to 3 together. Step 4 can follow separately.
