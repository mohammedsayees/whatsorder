# VAT tax invoices and credit notes (UAE)

For VAT-registered UAE restaurants, the customer receipt prints as a
**simplified tax invoice**. Cancelling an invoiced order, or removing items
from it, issues a **tax credit note** automatically.

## Rollout

1. Apply `supabase/migrations/20270105090000_vat_tax_invoices.sql` to
   production (`whatsorder-rehearsal`) **before** merging. It self-verifies
   (no browser write policies or grants, service-role-only functions).
   Nothing changes for any restaurant until an owner turns VAT on.
2. Owner or restaurant admin: **Settings → VAT & tax invoices**. Tick
   "We are registered for VAT" and enter the TRN (15 digits), legal name and
   registered address exactly as on the VAT certificate.
3. Print a receipt for a test order: it should say TAX INVOICE with
   INV-000001. Reprint it: same number, marked COPY.

## How it works

- **When a number is issued:** on the first print of the customer receipt
  (Orders list, or the punch screen's "Print customer bill"). Reprints return
  the same invoice marked COPY. Numbers are per restaurant and gapless
  (`INV-000001`, `CN-000001`): the counter is locked and incremented in the
  same transaction as the document.
- **VAT:** menu prices are VAT-inclusive, so VAT = total × 5/105, rounded to
  fils per document. Delivery fees are standard-rated like the food.
- **What prints** (simplified tax invoice): "Tax Invoice", the supplier's
  legal name, address and TRN, invoice number, date of issue (and date of
  supply if it was a different day), the items with unit prices, discounts,
  delivery fee, the VAT-inclusive total, the amount excluding VAT and the VAT.
- **Snapshots:** each document stores the seller details and the order
  lines as issued. Later changes to settings or the order never alter an
  issued document. Documents can't be edited or deleted (database trigger);
  the only exception is a super admin's permanent restaurant deletion.
- **Credit notes** come from a trigger on `orders`, so every path is covered:
  - cancelled → credit note for everything still invoiced ("Order cancelled")
  - total lowered (items removed) → credit note for the difference
  - total raised after invoicing (items added to an unpaid order) → on the next
    receipt print, the old invoice is credited in full and a replacement
    invoice is issued for the new total
- **Where to find them:** each order card → **Tax invoices & credit notes**
  lists the documents. Credit notes can be printed from there.
- **Offline / errors:** if the invoice can't be issued, a plain receipt
  ("not a tax invoice") prints and staff see a message to reprint from
  Orders once online. Offline-queued orders print a "PROVISIONAL BILL" (not a
  tax invoice); issue the invoice from Orders after they sync.

## Not covered yet

- Full tax invoices for VAT-registered business customers (recipient name,
  address and TRN). The simplified invoice is valid for sales to consumers and
  for supplies up to AED 10,000.
- Customer-facing invoices on the order confirmation page (staff print or
  share them).
- Arabic on invoices, and a VAT report or export (sales VAT per period).
- India (GST): this is for UAE restaurants only.
