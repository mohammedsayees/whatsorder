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
  if (text.includes("Amounts differ")) return "The amounts differ. Tick the confirmation and give a reason.";
  if (text.includes("already linked or dismissed")) return "This paid-out already has a bill or was dismissed.";
  if (text.includes("already linked to another paid-out")) return "That expense is already linked to another paid-out.";
  if (text.includes("Expense not found")) return "That expense is no longer available.";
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

/** The vendor of a paid-out and of a bill, to compare them. */
async function matchVendors(restaurantId: string, card: boolean, paidOutId: string, expenseId: string) {
  const [payments, bill] = await Promise.all([
    getPaidOutVendors(restaurantId, [paidOutId], card ? "card" : "cash"),
    getSupabaseAdmin()!.from("finance_expenses").select("vendors(id,name)")
      .eq("restaurant_id", restaurantId).eq("id", expenseId).maybeSingle()
  ]);
  return {
    payment: payments.get(paidOutId) ?? null,
    bill: (bill.data?.vendors ?? null) as unknown as { id: string; name: string } | null
  };
}

export async function linkPaidOutToExpenseAction(_previousState: FormState, formData: FormData): Promise<FormState> {
  return formState(() => linkPaidOut(formData));
}

async function linkPaidOut(formData: FormData): Promise<never> {
  const { session, admin } = await guard();
  const paidOutId = uuidField(formData, "paid_out_id");
  const expenseId = uuidField(formData, "expense_id");
  if (!paidOutId || !expenseId) refuse("Choose the bill to link.");
  const rawReason = String(formData.get("mismatch_reason") ?? "").trim();
  if (rawReason.length > 300) refuse("The mismatch reason can be up to 300 characters.");
  const card = cardKind(formData);
  const before = await matchVendors(session.restaurantId, card, paidOutId, expenseId);
  if (before.payment && before.bill && before.payment.id !== before.bill.id &&
      formData.get("confirm_vendor") !== "on") {
    refuse(`The payment is for ${before.payment.name}, but the bill is from ${before.bill.name}. Tick “Yes, this is the right bill” to link them.`);
  }
  const common = {
    target_restaurant_id: session.restaurantId,
    target_expense_id: expenseId,
    confirm_mismatch: formData.get("confirm_mismatch") === "on",
    requested_mismatch_reason: rawReason || null,
    event_actor_user_id: session.userId
  };
  const { error } = card
    ? await admin.rpc("link_finance_card_paid_out_to_expense", { ...common, target_card_paid_out_id: paidOutId })
    : await admin.rpc("link_finance_paid_out_to_expense", { ...common, target_paid_out_id: paidOutId });
  if (error) refuse(friendlyError(error.message));
  // The database gives the vendor to the side that had none.
  const after = await matchVendors(session.restaurantId, card, paidOutId, expenseId);
  done(!before.payment && after.payment
    ? `Bill linked. The payment had no vendor, so it now shows ${after.payment.name}, the same as the bill.`
    : !before.bill && after.bill
      ? `Bill linked. The bill had no vendor, so it now shows ${after.bill.name}, the same as the payment.`
      : "Bill linked.");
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
  if (!paidOutId || !reason) fail("Give a reason (up to 300 characters) for marking this as not an expense.");
  const common = {
    target_restaurant_id: session.restaurantId,
    requested_reason: reason,
    event_actor_user_id: session.userId
  };
  const { error } = cardKind(formData)
    ? await admin.rpc("dismiss_finance_card_paid_out", { ...common, target_card_paid_out_id: paidOutId })
    : await admin.rpc("dismiss_finance_paid_out", { ...common, target_paid_out_id: paidOutId });
  if (error) fail(friendlyError(error.message));
  done("Paid-out marked as not an expense.");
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
  done("Undone. The paid-out is back in the list without a bill.");
}
