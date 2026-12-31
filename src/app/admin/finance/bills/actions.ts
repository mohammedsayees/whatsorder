"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { isIsoDate, requiredText } from "@/lib/finance";
import { requireFinancePermission } from "@/lib/finance-data";
import type { FormState } from "@/lib/form-error";
import { getSupabaseAdmin } from "@/lib/supabase";
import { billSharesFromForm, paidMessage, paymentError, PAYMENT_METHODS } from "@/lib/vendor-payments";
import { billSupplierFromForm, friendlyBillError, UUID } from "@/lib/vendors";

/** Set or change the vendor of a saved bill. Nothing else on the bill changes. */
export async function setBillVendorAction(_previousState: FormState, formData: FormData): Promise<FormState> {
  const { session } = await requireFinancePermission("approve");
  const expenseId = String(formData.get("expense_id") ?? "");
  const vendor = billSupplierFromForm(formData);
  if (vendor.type === "invalid") return { error: vendor.error };
  if (vendor.type !== "vendor") return { error: "Choose a vendor, or add a new one." };
  if (!UUID.test(expenseId)) return { error: "Refresh the page and try again." };
  const { data, error } = await getSupabaseAdmin()?.rpc("set_finance_expense_vendor", {
    target_restaurant_id: session.restaurantId,
    target_expense_id: expenseId,
    requested_vendor_id: vendor.vendorId,
    requested_vendor_name: vendor.vendorName,
    event_actor_user_id: session.userId
  }) ?? { data: null, error: { message: "" } };
  return error ? { error: friendlyBillError(error.message) } : { success: `Vendor set to ${data}.` };
}

/** One payment outside a shift, for one or more bills of a vendor. */
export async function recordPaymentAction(_previousState: FormState, formData: FormData): Promise<FormState> {
  const { session } = await requireFinancePermission("approve");
  const admin = getSupabaseAdmin();
  if (!admin) return { error: "Finance is unavailable. Try again later." };
  const bills = billSharesFromForm(formData.get("bills"));
  const paidOn = String(formData.get("paid_on") ?? "");
  const method = String(formData.get("payment_method") ?? "");
  const reference = String(formData.get("reference") ?? "").trim();
  const requestId = String(formData.get("request_id") ?? "");
  if (!bills) return { error: "Choose the bills, and how much was paid for each." };
  if (!isIsoDate(paidOn)) return { error: "Enter the date it was paid." };
  if (!PAYMENT_METHODS.some(([value]) => value === method)) return { error: "Choose how it was paid." };
  if (reference.length > 100) return { error: "The reference can be up to 100 characters." };
  if (!UUID.test(requestId)) return { error: "Refresh the page and try again." };
  const { error } = await admin.rpc("record_finance_payment", {
    target_restaurant_id: session.restaurantId,
    requested_bills: bills,
    requested_paid_on: paidOn,
    requested_method: method,
    requested_reference: reference || null,
    requested_request_id: requestId,
    event_actor_user_id: session.userId
  });
  if (error) return { error: paymentError(error.message) };
  const total = bills.reduce((sum, bill) => sum + bill.applied_fils, 0);
  const message = encodeURIComponent(paidMessage(total, method, paidOn, bills.length));
  const vendorId = String(formData.get("return_vendor_id") ?? "");
  revalidatePath("/admin/finance");
  redirect(UUID.test(vendorId)
    ? `/admin/shifts/vendors/${vendorId}?success=${message}`
    : `/admin/finance/bills/${bills[0].expense_id}?success=${message}`);
}

/** Undo a payment, or take a shift payment off this bill. */
export async function undoBillPaymentAction(_previousState: FormState, formData: FormData): Promise<FormState> {
  const { session } = await requireFinancePermission("approve");
  const paymentId = String(formData.get("payment_id") ?? "");
  const billId = String(formData.get("bill_id") ?? "");
  const reason = requiredText(formData.get("reason"), 300);
  if (!UUID.test(paymentId) || !UUID.test(billId)) return { error: "Refresh the page and try again." };
  if (!reason) return { error: "Say why, in up to 300 characters." };
  const common = {
    target_restaurant_id: session.restaurantId, requested_reason: reason, event_actor_user_id: session.userId
  };
  const fromShift = formData.get("kind") !== "payment";
  const admin = getSupabaseAdmin();
  if (!admin) return { error: "Finance is unavailable. Try again later." };
  const { data, error } = fromShift
    ? await admin.rpc("unlink_finance_paid_out", { ...common, target_link_id: paymentId })
    : await admin.rpc("void_finance_payment", { ...common, target_payment_id: paymentId });
  if (error) return { error: paymentError(error.message) };
  if (data === false) return { error: "This payment was already undone. Refresh the page." };
  const message = fromShift ? "Taken off this bill. The payment is back on the Paid-outs page."
    : Number(data) > 1 ? `Payment undone on ${data} bills.` : "Payment undone.";
  revalidatePath("/admin/finance");
  redirect(`/admin/finance/bills/${billId}?success=${encodeURIComponent(message)}`);
}
