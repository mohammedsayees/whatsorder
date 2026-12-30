import Link from "next/link";
import { notFound } from "next/navigation";

import { MarkBillPaidForm } from "@/components/admin/MarkBillPaidForm";
import { getRestaurantDateKey } from "@/lib/date-time";
import { formatFils } from "@/lib/finance";
import { requireFinancePermission } from "@/lib/finance-data";
import { getSupabaseAdmin } from "@/lib/supabase";
import { UUID } from "@/lib/vendors";

export const dynamic = "force-dynamic";

export default async function MarkBillPaidPage({ params, searchParams }: {
  params: Promise<{ expenseId: string }>;
  searchParams: Promise<{ vendor?: string | string[] }>;
}) {
  const [{ session }, { expenseId }, query] = await Promise.all([
    requireFinancePermission("approve"), params, searchParams
  ]);
  if (!UUID.test(expenseId)) notFound();
  const { data: bill } = await getSupabaseAdmin()?.from("finance_expenses")
    .select("id,description,supplier_name,invoice_number,total_fils,status,payment_status")
    .eq("restaurant_id", session.restaurantId).eq("id", expenseId).maybeSingle() ?? { data: null };
  if (!bill) notFound();
  const vendorId = typeof query.vendor === "string" && UUID.test(query.vendor) ? query.vendor : null;
  return (
    <main className="mx-auto max-w-xl px-4 py-6">
      <Link className="focus-ring text-sm font-bold text-leaf" href={vendorId ? `/admin/shifts/vendors/${vendorId}` : "/admin/finance"}>← Back</Link>
      <h1 className="mt-3 text-3xl font-black text-ink">Mark as paid</h1>
      <p className="mt-1 break-words text-stone-600">
        {bill.supplier_name ?? bill.description}{bill.invoice_number ? ` · invoice ${bill.invoice_number}` : ""}
      </p>
      <p className="mt-1 text-2xl font-black">{formatFils(Number(bill.total_fils))}</p>
      {bill.status === "approved" && bill.payment_status === "unpaid" ? (
        <MarkBillPaidForm billId={String(bill.id)} returnVendorId={vendorId} today={getRestaurantDateKey(new Date(), session.restaurant)} />
      ) : (
        <p className="mt-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-bold text-amber-950">
          {bill.status === "void" ? "This bill was deleted."
            : bill.status === "draft" ? "Check this bill first, then mark it as paid."
              : bill.payment_status === "paid" ? "This bill is already marked as paid."
                : "This bill is partly paid, so it can’t be marked as paid here yet."}
        </p>
      )}
    </main>
  );
}
