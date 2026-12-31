import "server-only";

import { friendlyDate } from "@/lib/finance-simple";
import { getUnbilledPaidOuts, type PaidOutKind } from "@/lib/finance-paid-out-data";
import { getSupabaseAdmin } from "@/lib/supabase";
import { getPaidOutVendors } from "@/lib/vendor-data";
import type { PayableBill, SimilarPayment } from "@/lib/vendor-payments";

export const billName = (bill: { invoice_number: unknown; description: unknown }) =>
  bill.invoice_number ? `Invoice ${bill.invoice_number}` : String(bill.description);

/** A vendor's bills that still need money, oldest first. Callers must have checked Finance access. */
export async function getPayableBills(restaurantId: string, vendorId: string): Promise<PayableBill[]> {
  const { data, error } = await getSupabaseAdmin()?.from("finance_expenses")
    .select("id,description,invoice_number,incurred_on,total_fils,paid_amount_fils")
    .eq("restaurant_id", restaurantId).eq("vendor_id", vendorId)
    .eq("status", "approved").in("payment_status", ["unpaid", "partial"])
    .order("incurred_on").order("created_at").order("id").limit(100) ?? { data: null, error: true };
  if (error || !data) throw new Error("Bills could not be loaded.");
  return data.map((row) => ({
    id: String(row.id),
    name: billName(row),
    billDate: String(row.incurred_on),
    totalFils: Number(row.total_fils),
    leftFils: Number(row.total_fils) - Number(row.paid_amount_fils ?? 0)
  }));
}

/** This vendor's recent payments, and shift payments without a bill, to warn about entering one twice. */
export async function getSimilarPayments(restaurantId: string, vendorId: string): Promise<SimilarPayment[]> {
  const admin = getSupabaseAdmin();
  if (!admin) return [];
  const unmatched = async (kind: PaidOutKind) => {
    const rows = await getUnbilledPaidOuts(restaurantId, 500, kind);
    const vendors = await getPaidOutVendors(restaurantId, rows.map((row) => row.paidOutId), kind);
    return rows.filter((row) => vendors.get(row.paidOutId)?.id === vendorId).map((row) => ({
      fils: row.openFils,
      paidOn: row.businessDate,
      text: `paid ${kind === "card" ? "by card in a shift" : "from the till"} on ${friendlyDate(row.businessDate)}`,
      paidOutId: row.paidOutId
    }));
  };
  const [cash, card, { data }] = await Promise.all([
    unmatched("cash"),
    unmatched("card"),
    admin.from("finance_payments")
      .select("id,amount_fils,paid_on,finance_payment_bills!inner(finance_expenses!inner(vendor_id))")
      .eq("restaurant_id", restaurantId).is("voided_at", null).not("paid_on", "is", null)
      .eq("finance_payment_bills.finance_expenses.vendor_id", vendorId)
      .order("paid_on", { ascending: false }).limit(100)
  ]);
  return [...cash, ...card, ...(data ?? []).map((row) => ({
    fils: Number(row.amount_fils),
    paidOn: String(row.paid_on),
    text: `already entered for ${friendlyDate(String(row.paid_on))}`,
    paidOutId: null
  }))];
}

export type BillPayment = {
  kind: PaidOutKind | "payment";
  id: string;
  fils: number;
  paidOn: string | null;
  method: string | null;
  /** The whole payment; more than `fils` when it also paid other bills. */
  wholeFils: number;
  reference: string | null;
  recordedBy: string | null;
  alsoPaid: { id: string; name: string }[];
};

/** Newest first. Callers must have checked Finance "view". */
export async function getBillPayments(restaurantId: string, expenseId: string): Promise<BillPayment[]> {
  const { data, error } = await getSupabaseAdmin()?.rpc("get_finance_bill_payments", {
    target_restaurant_id: restaurantId, target_expense_id: expenseId
  }) ?? { data: null, error: true };
  if (error || !data) throw new Error("Payments could not be loaded.");
  const text = (value: unknown) => value === null || value === undefined ? null : String(value);
  return (data as Array<Record<string, unknown>>).map((row) => ({
    kind: row.kind as BillPayment["kind"],
    id: String(row.id),
    fils: Number(row.fils),
    paidOn: text(row.paid_on),
    method: text(row.method),
    wholeFils: Number(row.whole_fils),
    reference: text(row.reference),
    recordedBy: text(row.recorded_by),
    alsoPaid: (row.also_paid as Array<{ id: string; invoice_number: string | null; description: string }>)
      .map((bill) => ({ id: bill.id, name: billName(bill) }))
  }));
}
