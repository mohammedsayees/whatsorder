"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { saveBillSupplier } from "@/lib/bill-vendor";
import { requiredText } from "@/lib/finance";
import { requireFinancePermission } from "@/lib/finance-data";
import { paidOutLinkingAvailable } from "@/lib/finance-paid-out-data";
import { FormError, formState, type FormState } from "@/lib/form-error";
import { getSupabaseAdmin } from "@/lib/supabase";
import { getPaidOutVendors } from "@/lib/vendor-data";
import { billSharesFromForm, paymentError } from "@/lib/vendor-payments";
import { billSupplierFromForm } from "@/lib/vendors";

const PATH = "/admin/finance/paid-outs";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function fail(message: string): never {
  redirect(`${PATH}?error=${encodeURIComponent(message)}`);
}

function refuse(message: string): never {
  throw new FormError(message);
}

function done(message: string): never {
  revalidatePath(PATH);
  revalidatePath("/admin/finance");
  revalidatePath("/admin/shifts");
  redirect(`${PATH}?success=${encodeURIComponent(message)}`);
}

function uuidField(formData: FormData, name: string) {
  const value = String(formData.get(name) ?? "").trim();
  return UUID.test(value) ? value : null;
}

// Card paid-outs (business card) use their own RPCs; anything else is cash.
function cardKind(formData: FormData) {
  return formData.get("kind") === "card";
}

// Map database guard messages to staff-friendly text; never echo raw errors.
function friendlyError(message: string | undefined) {
  const text = message ?? "";
  if (text.includes("already linked or dismissed")) return "This paid-out already has a bill or was dismissed.";
  if (text.includes("Invalid finance category")) return "Choose an active expense category.";
  if (text.includes("only available for AED")) return "Paid-out linking is only available for AED restaurants.";
  return "The change could not be saved. Try again.";
}

async function guard() {
  const { session } = await requireFinancePermission("approve");
  if (!(await paidOutLinkingAvailable(session))) fail("Paid-out linking is not available for this restaurant.");
  const admin = getSupabaseAdmin();
  if (!admin) fail("Finance is unavailable. Try again later.");
  return { session, admin };
}

/** The vendors of a paid-out and of its bills, to compare them. */
async function matchVendors(restaurantId: string, card: boolean, paidOutId: string, billIds: string[]) {
  const [payments, bills] = await Promise.all([
    getPaidOutVendors(restaurantId, [paidOutId], card ? "card" : "cash"),
    getSupabaseAdmin()!.from("finance_expenses").select("id,vendors(id,name)")
      .eq("restaurant_id", restaurantId).in("id", billIds)
  ]);
  return {
    payment: payments.get(paidOutId) ?? null,
    bills: new Map((bills.data ?? []).map((bill) =>
      [String(bill.id), bill.vendors as unknown as { id: string; name: string } | null]))
  };
}

export async function payBillsFromPaidOutAction(_previousState: FormState, formData: FormData): Promise<FormState> {
  return formState(() => payBillsFromPaidOut(formData));
}

async function payBillsFromPaidOut(formData: FormData): Promise<never> {
  const { session, admin } = await guard();
  const paidOutId = uuidField(formData, "paid_out_id");
  const bills = billSharesFromForm(formData.get("bills"));
  if (!paidOutId || !bills) refuse("Tick the bills, and enter how much went to each.");
  const reason = String(formData.get("unused_reason") ?? "").trim();
  if (reason.length > 300) refuse("The reason can be up to 300 characters.");
  const card = cardKind(formData);
  const billIds = bills.map((bill) => bill.expense_id);
  const before = await matchVendors(session.restaurantId, card, paidOutId, billIds);
  const other = [...before.bills.values()].find((vendor) => vendor && before.payment && vendor.id !== before.payment.id);
  if (other && formData.get("confirm_vendor") !== "on") {
    refuse(`The payment is for ${before.payment!.name}, but a bill is from ${other.name}. Tick “Yes, this is right” to save.`);
  }
  const { error } = await admin.rpc("apply_paid_out_to_bills", {
    target_restaurant_id: session.restaurantId,
    requested_kind: card ? "card" : "cash",
    target_paid_out_id: paidOutId,
    requested_bills: bills,
    requested_unused_reason: reason || null,
    event_actor_user_id: session.userId
  });
  if (error) refuse(paymentError(error.message));
  const saved = bills.length > 1 ? `Used on ${bills.length} bills.` : "Used on the bill.";
  // The database gives the vendor to the side that had none.
  const after = await matchVendors(session.restaurantId, card, paidOutId, billIds);
  const filled = billIds.find((billId) => !before.bills.get(billId) && after.bills.get(billId));
  done(!before.payment && after.payment
    ? `${saved} The payment had no vendor, so it now shows ${after.payment.name}, the same as the bill.`
    : filled
      ? `${saved} The bill had no vendor, so it now shows ${after.bills.get(filled)!.name}, the same as the payment.`
      : saved);
}

export async function convertPaidOutToExpenseAction(_previousState: FormState, formData: FormData): Promise<FormState> {
  return formState(() => convertPaidOut(formData));
}

async function convertPaidOut(formData: FormData): Promise<never> {
  const { session, admin } = await guard();
  const paidOutId = uuidField(formData, "paid_out_id");
  const categoryId = uuidField(formData, "category_id");
  if (!paidOutId || !categoryId) refuse("Choose an expense category.");
  const rawDescription = String(formData.get("description") ?? "").trim();
  const description = rawDescription ? requiredText(rawDescription, 240) : null;
  if (rawDescription && !description) refuse("Descriptions can be up to 240 characters.");
  const supplier = billSupplierFromForm(formData);
  if (supplier.type === "invalid") refuse(supplier.error);
  const card = cardKind(formData);
  const common = {
    target_restaurant_id: session.restaurantId,
    requested_category_id: categoryId,
    requested_description: description,
    requested_supplier_name: await saveBillSupplier(session, supplier),
    event_actor_user_id: session.userId
  };
  const { error } = card
    ? await admin.rpc("convert_finance_card_paid_out_to_expense", { ...common, target_card_paid_out_id: paidOutId })
    : await admin.rpc("convert_finance_paid_out_to_expense", { ...common, target_paid_out_id: paidOutId });
  if (error) refuse(friendlyError(error.message));
  done(card ? "Saved as a bill paid by card." : "Saved as a bill paid in cash.");
}

export async function dismissPaidOutAction(formData: FormData) {
  const { session, admin } = await guard();
  const paidOutId = uuidField(formData, "paid_out_id");
  const reason = requiredText(formData.get("reason"), 300);
  if (!paidOutId || !reason) fail("Give a reason (up to 300 characters) for marking this as not a business cost.");
  const common = {
    target_restaurant_id: session.restaurantId,
    requested_reason: reason,
    event_actor_user_id: session.userId
  };
  const { error } = cardKind(formData)
    ? await admin.rpc("dismiss_finance_card_paid_out", { ...common, target_card_paid_out_id: paidOutId })
    : await admin.rpc("dismiss_finance_paid_out", { ...common, target_paid_out_id: paidOutId });
  if (error) fail(friendlyError(error.message));
  done("Marked as not a business cost.");
}

export async function unlinkPaidOutAction(formData: FormData) {
  const { session, admin } = await guard();
  const linkId = uuidField(formData, "link_id");
  const reason = requiredText(formData.get("reason"), 300);
  if (!linkId || !reason) fail("Give a reason (up to 300 characters) for undoing this.");
  const { data, error } = await admin.rpc("unlink_finance_paid_out", {
    target_restaurant_id: session.restaurantId,
    target_link_id: linkId,
    requested_reason: reason,
    event_actor_user_id: session.userId
  });
  if (error || data !== true) fail("That link could not be undone.");
  done("Undone. The payment is back in the list without a bill.");
}
