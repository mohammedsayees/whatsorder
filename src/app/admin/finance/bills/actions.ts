"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { isIsoDate } from "@/lib/finance";
import { requireFinancePermission } from "@/lib/finance-data";
import { friendlyDate } from "@/lib/finance-simple";
import type { FormState } from "@/lib/form-error";
import { getSupabaseAdmin } from "@/lib/supabase";
import { billSupplierFromForm, friendlyBillError, UUID } from "@/lib/vendors";

const unavailable = "Finance is unavailable. Try again later.";

const methodWords: Record<string, string> = {
  bank_transfer: "by bank transfer", card: "by card", cash: "in cash", other: "another way"
};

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

export async function markBillPaidAction(_previousState: FormState, formData: FormData): Promise<FormState> {
  const { session } = await requireFinancePermission("approve");
  const admin = getSupabaseAdmin();
  if (!admin) return { error: unavailable };
  const expenseId = String(formData.get("expense_id") ?? "");
  const paidOn = String(formData.get("paid_on") ?? "");
  const method = String(formData.get("payment_method") ?? "");
  if (!UUID.test(expenseId)) return { error: "Refresh the page and try again." };
  if (!isIsoDate(paidOn)) return { error: "Enter the date it was paid." };
  if (!Object.hasOwn(methodWords, method)) return { error: "Choose how it was paid." };
  const { error } = await admin.rpc("mark_finance_expense_paid", {
    target_restaurant_id: session.restaurantId,
    target_expense_id: expenseId,
    requested_paid_on: paidOn,
    requested_payment_method: method,
    event_actor_user_id: session.userId
  });
  if (error) return { error: friendlyBillError(error.message) };
  const message = encodeURIComponent(`Marked as paid ${methodWords[method]} on ${friendlyDate(paidOn)}.`);
  const vendorId = String(formData.get("return_vendor_id") ?? "");
  revalidatePath("/admin/finance");
  redirect(UUID.test(vendorId)
    ? `/admin/shifts/vendors/${vendorId}?success=${message}`
    : `/admin/finance?success=${message}`);
}

export async function undoBillPaidAction(_previousState: FormState, formData: FormData): Promise<FormState> {
  const { session } = await requireFinancePermission("approve");
  const expenseId = String(formData.get("expense_id") ?? "");
  if (!UUID.test(expenseId)) return { error: "Refresh the page and try again." };
  const { error } = await getSupabaseAdmin()?.rpc("undo_finance_expense_paid", {
    target_restaurant_id: session.restaurantId,
    target_expense_id: expenseId,
    event_actor_user_id: session.userId
  }) ?? { error: { message: "" } };
  return error ? { error: friendlyBillError(error.message) } : { success: "Undone. This bill is back to not paid yet." };
}
