"use server";

import { redirect } from "next/navigation";

import { getFinanceAccess } from "@/lib/finance-data";
import { planAllows, planAllowsOrFalse, planUpgradeMessage } from "@/lib/plan-gates";
import { requireRestaurantRole } from "@/lib/super-admin-auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import {
  cleanVendorName,
  friendlyVendorError,
  idsFromForm,
  paidOutPayeeFromForm,
  UUID,
  VENDOR_NAME_MAX
} from "@/lib/vendors";

export type VendorActionState = { error?: string; success?: string };

const managers = ["restaurant_admin", "owner", "manager"] as const;

export async function saveVendorAction(
  _previousState: VendorActionState,
  formData: FormData
): Promise<VendorActionState> {
  const session = await requireRestaurantRole([...managers]);
  if (!(await planAllows(session.restaurantId, "pos"))) return { error: planUpgradeMessage("pos") };
  const supabase = getSupabaseAdmin();
  if (!supabase) return { error: "Vendors are unavailable. Try again later." };

  const text = (key: string) => String(formData.get(key) ?? "").trim();
  const id = text("vendor_id");
  const name = cleanVendorName(text("name"));
  const phone = text("phone");
  const taxNumber = text("tax_number");
  const notes = text("notes");
  const category = text("default_category_id");
  if (id && !UUID.test(id)) return { error: "Vendor not found" };
  if (!name || name.length > VENDOR_NAME_MAX) {
    return { error: `Enter a vendor name of up to ${VENDOR_NAME_MAX} characters.` };
  }
  if (phone.length > 40 || taxNumber.length > 40) {
    return { error: "Phone and tax number can be up to 40 characters." };
  }
  if (notes.length > 500) return { error: "Notes can be up to 500 characters." };
  if (category && !UUID.test(category)) return { error: "Choose an active expense category" };

  // Only someone who can see Finance may change the category; others keep it.
  const updateCategory = formData.has("default_category_id") &&
    (await getFinanceAccess(session)).view &&
    await planAllowsOrFalse(session.restaurantId, "finance");
  const { error } = await supabase.rpc("save_vendor", {
    target_restaurant_id: session.restaurantId,
    target_vendor_id: id || null,
    requested_name: name,
    requested_phone: phone || null,
    requested_tax_number: taxNumber || null,
    requested_notes: notes || null,
    update_category: updateCategory,
    requested_category_id: updateCategory && category ? category : null,
    event_actor_user_id: session.userId
  });
  if (error) return { error: friendlyVendorError(error.message) };
  return { success: id ? "Vendor saved." : `${name} added.` };
}

export async function setVendorStatusAction(
  _previousState: VendorActionState,
  formData: FormData
): Promise<VendorActionState> {
  const session = await requireRestaurantRole([...managers]);
  if (!(await planAllows(session.restaurantId, "pos"))) return { error: planUpgradeMessage("pos") };
  const supabase = getSupabaseAdmin();
  if (!supabase) return { error: "Vendors are unavailable. Try again later." };
  const id = String(formData.get("vendor_id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!UUID.test(id) || !["confirm", "deactivate", "reactivate"].includes(status)) {
    return { error: "Vendor not found" };
  }
  const { error } = await supabase.rpc("set_vendor_status", {
    target_restaurant_id: session.restaurantId,
    target_vendor_id: id,
    requested_status: status,
    event_actor_user_id: session.userId
  });
  if (error) return { error: friendlyVendorError(error.message) };
  return { success: "Vendor updated." };
}

/** Payments without a vendor: give a group a vendor, or hide/show its text. */
export async function tidyPaidOutsAction(
  _previousState: VendorActionState,
  formData: FormData
): Promise<VendorActionState> {
  const session = await requireRestaurantRole([...managers]);
  if (!(await planAllows(session.restaurantId, "pos"))) return { error: planUpgradeMessage("pos") };
  const supabase = getSupabaseAdmin();
  if (!supabase) return { error: "Vendors are unavailable. Try again later." };

  const intent = String(formData.get("intent") ?? "");
  if (intent === "hide" || intent === "show") {
    const text = String(formData.get("text") ?? "").slice(0, 600);
    const { error } = await supabase.rpc("set_vendor_text_ignored", {
      target_restaurant_id: session.restaurantId,
      requested_text: text,
      ignored: intent === "hide",
      event_actor_user_id: session.userId
    });
    if (error) return { error: friendlyVendorError(error.message) };
    return { success: intent === "hide" ? `“${text}” is hidden.` : `“${text}” is back in the list.` };
  }

  const cashIds = idsFromForm(formData.get("cash_ids"));
  const cardIds = idsFromForm(formData.get("card_ids"));
  if (intent !== "set" || !cashIds || !cardIds) return { error: "Refresh the page and try again." };
  if (cashIds.length + cardIds.length === 0) return { error: "Choose at least one payment." };
  const payee = paidOutPayeeFromForm(formData);
  if (payee.type === "invalid") return { error: payee.error };
  if (payee.type !== "vendor") return { error: "Choose a vendor, or add a new one." };

  const { data, error } = await supabase.rpc("set_vendor_for_paid_outs", {
    target_restaurant_id: session.restaurantId,
    cash_paid_out_ids: cashIds,
    card_paid_out_ids: cardIds,
    requested_vendor_id: payee.vendorId,
    requested_vendor_name: payee.vendorName,
    event_actor_user_id: session.userId
  });
  if (error) return { error: friendlyVendorError(error.message) };
  const updated = Number(data?.updated ?? 0);
  const skipped = Number(data?.skipped ?? 0);
  return {
    success: `${data?.vendor_name} set on ${updated} ${updated === 1 ? "payment" : "payments"}.` +
      (skipped ? ` ${skipped} skipped because someone changed ${skipped === 1 ? "it" : "them"} first.` : "")
  };
}

export async function mergeVendorsAction(
  _previousState: VendorActionState,
  formData: FormData
): Promise<VendorActionState> {
  const session = await requireRestaurantRole([...managers]);
  if (!(await planAllows(session.restaurantId, "pos"))) return { error: planUpgradeMessage("pos") };
  const supabase = getSupabaseAdmin();
  if (!supabase) return { error: "Vendors are unavailable. Try again later." };
  const duplicate = String(formData.get("duplicate_id") ?? "");
  const kept = String(formData.get("kept_id") ?? "");
  if (!UUID.test(duplicate) || !UUID.test(kept)) return { error: "Vendor not found" };
  const { data, error } = await supabase.rpc("merge_vendors", {
    target_restaurant_id: session.restaurantId,
    duplicate_vendor_id: duplicate,
    kept_vendor_id: kept,
    event_actor_user_id: session.userId
  });
  if (error) return { error: friendlyVendorError(error.message) };
  redirect(`/admin/shifts/vendors/${kept}?merged=${Number(data?.moved ?? 0)}&merged_bills=${Number(data?.moved_bills ?? 0)}`);
}
