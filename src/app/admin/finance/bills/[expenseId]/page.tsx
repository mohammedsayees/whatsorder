import Link from "next/link";
import { notFound } from "next/navigation";

import { BillPayments } from "@/components/admin/BillPayments";
import { billPayment, formatFils, type FinanceExpense } from "@/lib/finance";
import { requireFinancePermission } from "@/lib/finance-data";
import { friendlyDate } from "@/lib/finance-simple";
import { getShiftStaffNames } from "@/lib/shift-data";
import { getSupabaseAdmin } from "@/lib/supabase";
import { billName, getBillPayments } from "@/lib/vendor-payment-data";
import { UUID } from "@/lib/vendors";

export const dynamic = "force-dynamic";

export default async function BillPage({ params, searchParams }: {
  params: Promise<{ expenseId: string }>;
  searchParams: Promise<{ success?: string | string[] }>;
}) {
  const [{ session, access }, { expenseId }, query] = await Promise.all([
    requireFinancePermission("view"), params, searchParams
  ]);
  if (!UUID.test(expenseId)) notFound();
  const [{ data: bill }, payments] = await Promise.all([
    getSupabaseAdmin()?.from("finance_expenses")
      .select("id,description,supplier_name,invoice_number,incurred_on,total_fils,paid_amount_fils,status,payment_status,source_document_id,vendors(id,name)")
      .eq("restaurant_id", session.restaurantId).eq("id", expenseId).maybeSingle() ?? { data: null },
    getBillPayments(session.restaurantId, expenseId)
  ]);
  if (!bill) notFound();
  const names = await getShiftStaffNames(payments.flatMap((payment) => payment.recordedBy ? [{ opened_by_user_id: payment.recordedBy }] : []));
  const vendor = bill.vendors as unknown as { id: string; name: string } | null;
  const { paidFils, leftFils, canPay } = billPayment(bill as unknown as FinanceExpense);
  const totalFils = Number(bill.total_fils);
  const status = bill.status === "void" ? "Deleted"
    : bill.status === "draft" ? "Not checked yet"
      : bill.payment_status === "paid" ? "Paid" : bill.payment_status === "partial" ? "Partly paid" : "Not paid yet";
  return (
    <main className="mx-auto max-w-xl px-4 py-6">
      <Link className="focus-ring text-sm font-bold text-leaf" href="/admin/finance">← Back to Finance</Link>
      <h1 className="mt-3 break-words text-3xl font-black text-ink">{billName(bill)}</h1>
      <p className="mt-1 break-words text-stone-600">
        {vendor
          ? <Link className="font-bold text-leaf" href={`/admin/shifts/vendors/${vendor.id}`} prefetch={false}>{vendor.name}</Link>
          : bill.supplier_name ?? "No vendor"} · {friendlyDate(String(bill.incurred_on))}
        {bill.source_document_id ? (
          <> · <Link className="font-bold text-leaf" href={`/admin/finance/documents/${bill.source_document_id}`} prefetch={false}>See bill</Link></>
        ) : null}
      </p>
      {typeof query.success === "string" ? (
        <p className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-800" role="status">✓ {query.success}</p>
      ) : null}

      <section className="mt-5 rounded-xl border border-stone-200 bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <p className="text-2xl font-black">{formatFils(totalFils)}</p>
          <span className={`rounded-full px-3 py-1 text-xs font-bold ${
            status === "Paid" ? "bg-emerald-100 text-emerald-800" : bill.status === "approved" ? "bg-amber-100 text-amber-900" : "bg-stone-100 text-stone-700"
          }`}>{status}</span>
        </div>
        {bill.status !== "void" ? (
          <>
            <div aria-hidden className="mt-3 h-2.5 overflow-hidden rounded-full bg-stone-200">
              <div className="h-full bg-leaf" style={{ width: `${Math.floor(paidFils / totalFils * 100)}%` }} />
            </div>
            <div className="mt-2 flex justify-between gap-3 text-sm font-bold">
              <span className="text-stone-700">{formatFils(paidFils)} paid</span>
              <span className={leftFils ? "text-amber-900" : "text-stone-500"}>{formatFils(leftFils)} left</span>
            </div>
          </>
        ) : null}
        {access.approve && canPay ? (
          <Link className="focus-ring mt-4 block rounded-xl bg-leaf px-4 py-3 text-center font-black text-white" href={`/admin/finance/pay?bill=${bill.id}`}>
            Pay {formatFils(leftFils)}
          </Link>
        ) : null}
      </section>

      <h2 className="mt-6 text-xl font-black">Payments</h2>
      {payments.length ? (
        <BillPayments
          billId={String(bill.id)}
          canUndo={access.approve && bill.status !== "void"}
          payments={payments.map((payment) => ({ ...payment, who: payment.recordedBy ? names.get(payment.recordedBy) ?? null : null }))}
        />
      ) : (
        <p className="mt-2 rounded-xl border border-dashed border-stone-300 bg-white px-4 py-6 text-center text-sm text-stone-500">No payments yet.</p>
      )}
    </main>
  );
}
