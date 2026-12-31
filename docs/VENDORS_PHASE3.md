# Vendor payments and balances: product spec (phase 3)

Status: 3A built, not released. 3B proposed, not built.
Builds on `docs/VENDORS_PHASE2.md`, released 31 Dec 2026.
Path: staff/admin only. Nothing in the customer path or customer bundle changes.

## 1. Problem

After phase 2, a vendor's page shows its bills and its shift payments side by side.
An owner still can't answer "how much do we owe this vendor, and when is it due?"

- **A bill has room for one payment.** Paying it in two parts loses the first date
  and method, so partly paid bills can't be finished in the app.
- **One payment can't cover several bills.** A single transfer for a month of
  invoices has to be entered bill by bill.
- **Debt from before the app is unknown.**
- **Nothing says when a bill is due.**
- **Most shift payments have no bill.** Many vendors are paid on the spot. "Bills
  minus payments" for every vendor would show most of them as overpaid.

The last point decides the design: **a balance exists only for vendors the
restaurant pays later**, and someone turns it on for each of them.

## 2. Goal and non-goals

**Goal:** for each vendor paid later, the app shows what is owed, how it got there
and what is due, and it agrees with the vendor's own statement.

**Two releases, each useful alone:**
- **3A, payments:** every payment is its own record. A bill can have several
  payments and a payment can cover several bills.
- **3B, accounts:** opening amount, balance, due dates, credits and statements.

**Not in phase 3:** sending money or connecting to a bank, sending statements or
reminders to vendors, purchase orders, stock, credit limits, other currencies,
reading a vendor's statement from a photo.

**Never changes:** expected cash, card terminal totals, close and correction
rules, text in closed reports, bill amounts and VAT, and profit. Profit counts a
bill when it is for, not when it is paid.

## 3. Decisions to confirm

The spec is written as if each recommendation is accepted.

| # | Question | Recommendation |
|---|---|---|
| 1 | Which vendors get a balance? | Only those marked **We pay this vendor later**. The rest stay as they are today |
| 2 | Are payments used on bills automatically? | No. The app fills in the oldest bills first and a person confirms. The balance is right either way (6.2) |
| 3 | Do cashiers see what is owed? | No. The till stays as it is |
| 4 | Does undoing a match make the bill unpaid again? | Yes. **This changes today's behaviour**, where the bill stays paid |
| 5 | Do returns and discounts from a vendor lower costs in reports? | Not in this phase. They lower only the balance, and the form says so |
| 6 | Build both releases together? | No. Release 3A and use it for a few weeks first |

## 4. Who can do what

| Action | Staff | Manager | Owner, admin |
|---|---|---|---|
| Record a paid-out to a vendor at the till | Yes, as today | Yes | Yes |
| See payments, balances, due bills, statements | With Finance "view" | With Finance "view" | Yes |
| Record or undo a payment, use a payment on bills | With Finance "approve" | With Finance "approve" | Yes |
| Turn an account on or off, set opening amount and terms, add a credit | With Finance "approve" | With Finance "approve" | Yes |

The vendor page itself stays closed to staff. All of phase 3 needs the `finance`
plan and AED, like the rest of Finance. Without them, phases 1 and 2A keep working.

## 5. Release 3A: payments

### 5.1 Pay a vendor

**Pay this vendor** on a vendor's page, or **Pay** on a bill, opens one form:

1. **Bills to pay:** the vendor's unpaid and partly paid bills, oldest first, with
   what is left on each. From a bill, only that bill is ticked.
2. **Amount:** starts as the total of the ticked bills and can be lowered.
3. **How each bill is covered:** oldest first; each amount can be changed.
4. **Date**, not in the future, and **method**: bank transfer, card, cash not from
   the till, or other. **Reference** is optional, e.g. a transfer number.

"Pay AED 1,500 to Al Noor Vegetables by bank transfer. Covers invoices 1029 and
1033, and AED 300 of invoice 1041."

**Cash from the till** and **business card in a shift** are still recorded as shift
paid-outs, so the till stays correct. The form links there.

A bill without a vendor can still be paid, on its own.

### 5.2 Using a shift payment on bills

"Link a bill" on the Paid-outs page becomes **Use on bills**, with several bills
allowed.

- Less than the bill: the bill becomes partly paid. No reason is needed any more.
- More than the bills chosen: choose another bill, or give a reason, as today.
- A bill already marked as paid by hand with the same money can be chosen: the shift
  payment takes that payment's place, so it isn't counted twice.
- "Save it as a bill", dismissing, and the receipt flow stay.

### 5.3 Bills and their payments

- A bill lists its payments: date, method, amount, who recorded it.
- Status comes from the payments: nothing used is **Not paid yet**, less than the
  total is **Partly paid** with "AED 200 left", the total is **Paid**.
- **Undo** acts on one payment and asks for a reason. A payment covering several
  bills is undone as a whole, and the message lists them.
- A shift payment is only taken off the bill here. The paid-out itself is voided on
  the shift, as today.

### 5.4 Reports

"Cash paid" on the Finance overview counts each payment on its own date, instead of
the whole bill on one date. Paid-outs not used on any bill are still left out, as
today. Profit does not change.

## 6. Release 3B: accounts

### 6.1 Turning it on

**We pay this vendor later** on the vendor page asks for:

- **Start date**, today by default.
- **Unpaid bills already here** are listed and always count: "2 bills, AED 620".
- **Anything else owed from before?** One amount, 0 by default. It can also be "we
  paid ahead", for a deposit.
- **Pay within:** e.g. 30 days. Optional.

The opening amount can be corrected later with a reason. It is not a cost: it never
appears in profit.

### 6.2 The balance

> **Balance** = opening amount still unpaid
> + what is left on every approved bill
> − payments and credits since the start date that are not used on anything yet

A payment lowers the balance as soon as it is recorded, even before anyone chooses
the bills. Choosing bills changes which are open, never the balance.

| Date | What happened | Balance |
|---|---|---|
| 1 Feb | Start: AED 2,000 from before, plus one unpaid bill of AED 420 | 2,420 |
| 5 Feb | Bill, AED 680 | 3,100 |
| 8 Feb | Cash from the till, AED 500 | 2,600 |
| 12 Feb | Bank transfer, AED 1,500 | 1,100 |
| 15 Feb | Return, AED 80 | 1,020 |

The page says **You owe AED 1,020**, or **You have paid AED 80 ahead** when it is
below zero. Below it:

- "1 bill waiting to be checked is not counted."
- "AED 500 paid but not used on a bill yet", with **Use on bills**. If this is more
  than all open bills: "A bill may be missing."
- "May be the same payment", as in phase 2. Matters more here: the same money
  entered twice makes the balance too low.

Vendors without an account show no balance. The phase 2 text "This is not a
balance" stays for them.

### 6.3 Paying old debt, credits

- "Owed from before 1 Feb" is listed first in the Pay form, like an oldest bill.
- For an account, a payment may be more than the open bills. The rest waits as "not
  used yet".
- **Add a credit:** goods returned, discount, or difference let go. Amount, date and
  note. Used on bills like a payment, but never counted as cash paid.

### 6.4 Bills to pay

- With terms, a new bill gets a due date from its bill date. It can be changed on
  the bill. Changing the terms affects new bills; open bills are updated only if the
  person ticks that.
- New page **Finance → Bills to pay**: Overdue, Due in 7 days, Later, No due date.
  It lists every unpaid or partly paid bill, with or without an account.
- Finance home shows "3 bills overdue" under To do.

### 6.5 Vendors list and statement

- The Vendors page gets **You owe** for accounts, sorted by highest, and one total.
  Vendors who were paid ahead are shown apart, not subtracted from the total.
- **Statement** for a period: owed at the start, then every bill, payment and credit
  with a running balance, and owed at the end. Print and CSV. The end of today's
  statement always equals the balance.

## 7. Data

### 7.1 Release 3A

**New `finance_payments`**: payments made outside a shift. `id`, `restaurant_id`,
`amount_fils`, `paid_on`, `method`, `reference`, `request_id` (one per opened form),
who and when, and void fields. Its vendor is the vendor of its bills; 3B adds
`vendor_id` and `kind` for credits. Rows are
voided, never deleted or edited.

**New `finance_payment_bills`**: which bills it covers, and `applied_fils` for each.

**`finance_paid_out_links` is extended** for shift payments: `applied_fils`,
`unused_fils` (explained by the reason, or dismissed) and `paid_on`. Its two "one
active match" indexes become one per payment and bill pair.

The view `finance_bill_payments` joins the two, and every total reads it. Payments
outside a shift have their own table, not a third kind of match, so everything that
already reads matches keeps meaning "shift payment", in the released app too.

**Shift paid-outs are not copied.** They stay the only record of that money.

**The bill's own payment fields stay as a summary**: `payment_status`,
`paid_amount_fils`, `paid_on` (latest) and `payment_method` (`other` when mixed).
Only the database writes them, with triggers on the payments, so older screens and an older
version of the app keep reading correct values.

**Rules the database enforces**, with the payment and bills locked:
- used amounts never exceed the payment or the bill;
- payment and bills belong to one restaurant;
- without an account, a payment outside a shift must be fully used.

**Functions:** `record_finance_payment`, `void_finance_payment`,
`apply_paid_out_to_bills`, `get_finance_bill_payments`, `get_finance_cash_paid`. The existing link, unlink,
convert, receipt, pay-from-till, `mark_finance_expense_paid` and
`undo_finance_expense_paid` functions keep their names and arguments and use the new
rules. **Changed:** undoing a match, or voiding a paid-out, makes its bills not paid
again. Before, they stayed paid.

**Bills already marked paid** get one payment row each with the same date, method
and amount; matched ones get `applied_fils`. The migration compares cash paid per
restaurant and day before and after, and stops if any day differs. It also stops if a
partly paid bill has a date but no amount, so check that none exist first.

### 7.2 Release 3B

- **New `vendor_accounts`**, one per vendor: `starts_on`, `opening_fils` (negative
  when paid ahead), `terms_days` (0 to 180, or empty), `is_active`.
- `finance_paid_out_links` can point to an account's opening amount instead of a bill.
- `finance_expenses.due_on`, nullable.
- `finance_payments` gains `vendor_id` and `kind` (`payment` or `credit`).
- `get_vendor_account`, `get_vendor_statement` and `get_bills_to_pay` calculate in
  the database. **No balance is stored**, so it can't go stale.
- `merge_vendors` also handles accounts (section 8).

### 7.3 Security and audit

As in earlier phases: read-only, tenant-scoped RLS with `has_finance_permission(…,
'view')`, writes only through service-role functions that check the person's Finance
permission, and `(id, restaurant_id)` foreign keys. Every payment, undo, credit,
opening amount and change of terms is written to `finance_audit_events`.

## 8. Rules for edge cases

| Case | What happens |
|---|---|
| Two people pay the same bill at once | The second sees "This bill was just paid" and nothing is saved |
| Save is pressed twice | One payment. The form sends an id that can be used once |
| Same amount, vendor and date as a recent payment | Warn before saving; the person may continue |
| Paid-out is voided | It comes off its bills, which open again. The balance goes back up |
| Paid-out is dismissed as not needing a bill | Leaves the balance |
| Spot purchase from a vendor with an account | "Save it as a bill" adds a bill of the same amount, already paid. The balance doesn't move |
| Bill deleted, its payment covers only this bill | A shift payment is released. A payment outside a shift is voided too, after a confirmation |
| Bill deleted, its payment covers others | Refused: "Undo the payment first" |
| Bill still to be checked | Can't be paid from the Pay form and isn't in the balance |
| Bill dated before the start date is added later | Asks "Is this already in the AED 2,000 from before?" If yes, the opening amount goes down by the bill |
| Payment dated before the start date | Counts only for the part used on bills |
| Opening amount lowered below what is already paid of it | Refused |
| Payment and bill have different vendors | Tick as today, but refused if either vendor has an account: correct the vendor first |
| Vendor changed on a bill that has payments | Refused if either vendor has an account. Take the payment off first |
| Merge, one or both have accounts | Opening amounts are added and the kept vendor's terms stay. Payments that didn't count before are listed, and the manager chooses whether they count. The confirmation shows the balance before and after |
| Vendor with a balance is deactivated | Allowed with a warning. It stays in Bills to pay until settled |
| Account is turned off | Balance is hidden; nothing is deleted. Asks for confirmation if it isn't zero |
| Turned on again | New start date and opening amount |
| Salary advance | Never a vendor payment, as today |
| Finance is turned off | Everything here disappears; data stays |

## 9. Code map

| Area | Files |
|---|---|
| Pay form | `PayBillsForm.tsx`, `BillShares.tsx`, `src/app/admin/finance/pay/` |
| A bill's payments | `BillPayments.tsx`, `src/app/admin/finance/bills/[expenseId]/` |
| Use on bills | `PaidOutMatchForms.tsx`, `finance/paid-outs/` |
| Bill lists and payments | `BillActions.tsx`, `VendorBillsSection.tsx`, `SimpleFinanceHome.tsx`, `finance/page.tsx` |
| Cash paid | `src/lib/finance-report-data.ts`, `src/lib/finance-report.ts` |
| Accounts, statement | `src/app/admin/shifts/vendors/[vendorId]/`, new `.../statement/` |
| Bills to pay | new `src/app/admin/finance/to-pay/` |
| Vendors list, merge | `src/app/admin/shifts/vendors/`, `MergeVendorsForm.tsx` |
| Money rules | `src/lib/vendor-payments.ts`, `src/lib/vendor-payment-data.ts`: covering bills oldest first, statement lines |

## 10. Tests

- **Money safety:** cash paid and profit for every past month, shift summaries and
  closed reports are identical before and after each migration.
- **Balance:** for random sequences of bills, payments, credits, undos, voids and
  merges, the balance equals the end of the statement, and choosing bills never
  changes it.
- **Database:** tenant isolation, permissions, two payments at once, nothing used
  twice, every existing way of paying a bill, undo restores the exact earlier state.
- **Old app on the new database:** the released version still adds, matches, pays
  and undoes between the migration and the release.
- **Unit:** oldest-first covering, due dates over month ends, statement lines.
- **Browser, phone size:** pay three bills at once, pay one bill in two parts, use a
  shift payment on two bills, turn on an account, read the statement.

## 11. Rollout

1. **Before 3A:** phase 2 in use for four weeks, with most new bills having a vendor.
2. Build 3A. Confirm the production project, apply its migration, then merge.
3. **Before 3B:** the owner names the vendors they really pay later, and their bills
   have been entered for a month. If there are none, stop after 3A.
4. Build and release 3B. Start with one or two vendors, using their latest statement
   for the opening amount.
5. After a month, compare with those vendors' statements before adding more.

**Rollback:** revert the app; new tables and columns stay. The bill's summary fields
keep the older app correct. After 3B, amounts paid on old debt would no longer be
visible, but nothing is lost.

## 12. How we know it works

Six weeks after 3B, for vendors with an account:
- The balance agrees with the vendor's own statement, or the difference is explained,
  for at least 9 in 10 checks.
- Less than 10% of the money paid is "not used on a bill yet" for over two weeks.
- No bill is paid twice.
- The owner uses Bills to pay at least once a week.

If balances don't agree, the usual cause will be bills that were never entered. Fix
that habit before building more.
