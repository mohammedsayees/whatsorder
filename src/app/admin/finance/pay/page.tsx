import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PayBillsForm } from "@/components/admin/PayBillsForm";
import { getRestaurantDateKey } from "@/lib/date-time";
import { requireFinancePermission } from "@/lib/finance-data";
import { getSupabaseAdmin } from "@/lib/supabase";
import { getVendor } from "@/lib/vendor-data";
import { billName, getPayableBills, getSimilarPayments } from "@/lib/vendor-payment-data";
import type { PayableBill } from "@/lib/vendor-payments";
import { UUID } from "@/lib/vendors";

export const dynamic = "force-dynamic";

/** `?vendor=` pays a vendor and returns there; `?bill=` starts with one bill ticked. */
export default async function PayBillsPage({ searchParams }: {
  searchParams: Promise<{ vendor?: string | string[]; bill?: string | string[] }>;
}) {
  const [{ session }, query] = await Promise.all([requireFinancePermission("approve"), searchParams]);
  const id = (value: string | string[] | undefined) => typeof value === "string" && UUID.test(value) ? value : null;
  const billId = id(query.bill);
  const returnVendorId = id(query.vendor);
  if (!billId && !returnVendorId) notFound();

  const { data: bill } = billId
    ? await getSupabaseAdmin()?.from("finance_expenses")
      .select("id,description,supplier_name,invoice_number,incurred_on,total_fils,paid_amount_fils,status,payment_status,vendor_id")
      .eq("restaurant_id", session.restaurantId).eq("id", billId).maybeSingle() ?? { data: null }
    : { data: null };
  if (billId && !bill) notFound();
  const vendorId = bill ? bill.vendor_id as string | null : returnVendorId;
  const [vendor, vendorBills, payments] = await Promise.all([
    vendorId ? getVendor(session.restaurantId, vendorId) : null,
    vendorId ? getPayableBills(session.restaurantId, vendorId) : [],
    vendorId ? getSimilarPayments(session.restaurantId, vendorId) : []
  ]);
  if (!bill && !vendor) notFound();

  const payable = bill?.status === "approved" && bill.payment_status !== "paid";
  // A bill without a vendor is paid on its own.
  const bills: PayableBill[] = bill && payable && !vendorBills.some(({ id }) => id === bill.id)
    ? [{
      id: String(bill.id),
      name: billName(bill),
      billDate: String(bill.incurred_on),
      totalFils: Number(bill.total_fils),
      leftFils: Number(bill.total_fils) - Number(bill.paid_amount_fils ?? 0)
    }, ...vendorBills]
    : vendorBills;
  const problem = bill && !payable
    ? bill.status === "void" ? "This bill was deleted."
      : bill.status === "draft" ? "Check this bill first, then pay it."
        : "This bill is already paid."
    : bills.length === 0 ? "No bills from this vendor are waiting to be paid." : null;

  return (
    <main className="mx-auto max-w-xl px-4 py-6">
      <Link className="focus-ring text-sm font-bold text-leaf" href={returnVendorId ? `/admin/shifts/vendors/${returnVendorId}` : "/admin/finance"}>← Back</Link>
      <h1 className="mt-3 break-words text-3xl font-black text-ink">
        Pay {vendor?.name ?? bill?.supplier_name ?? bill?.description}
      </h1>
      {problem ? (
        <p className="mt-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-bold text-amber-950">{problem}</p>
      ) : (
        <>
          <p className="mt-1 text-stone-600">Paid by bank transfer, card or cash that didn’t come from the till.</p>
          <PayBillsForm
            bills={bills}
            chosenBillId={billId}
            payments={payments}
            requestId={randomUUID()}
            returnVendorId={returnVendorId}
            today={getRestaurantDateKey(new Date(), session.restaurant)}
          />
        </>
      )}
    </main>
  );
}
