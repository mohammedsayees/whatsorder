"use server";

import { revalidatePath } from "next/cache";
import { STAFF_MANAGEMENT_ROLES } from "@/lib/staff";
import {
  CHECKLISTS_MAX,
  isChecklistMoment,
  parseChecklistItems,
  parseChecklistName,
  planItemChanges
} from "@/lib/staff-checklist";
import { requireRestaurantRole } from "@/lib/super-admin-auth";
import { getSupabaseAdmin } from "@/lib/supabase";

// Manager checklist writes. Every query is scoped by the session's
// restaurant_id; shift templates and checklists from the form are checked to
// belong to it.

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ChecklistFormState = { error?: string; success?: string };

function field(formData: FormData, key: string, maxLength: number) {
  return String(formData.get(key) ?? "").trim().slice(0, maxLength);
}

function managers() {
  return requireRestaurantRole([...STAFF_MANAGEMENT_ROLES]);
}

function revalidateChecklists() {
  revalidatePath("/admin/staff/checklists");
}

/** Create a checklist, or change its name, when it's for, shift, on/off switch and duties. */
export async function saveChecklistAction(_previous: ChecklistFormState, formData: FormData): Promise<ChecklistFormState> {
  const session = await managers();
  const admin = getSupabaseAdmin();
  if (!admin) return { error: "Checklists are unavailable." };

  const checklistId = field(formData, "checklist_id", 40);
  if (checklistId && !UUID_PATTERN.test(checklistId)) return { error: "Refresh and try again." };
  const name = parseChecklistName(field(formData, "name", 200));
  if (!name.ok) return { error: name.error };
  const items = parseChecklistItems(String(formData.get("items") ?? "").slice(0, 10000));
  if (!items.ok) return { error: items.error };
  const templateId = field(formData, "shift_template_id", 40) || null;
  if (templateId) {
    if (!UUID_PATTERN.test(templateId)) return { error: "Choose a shift from the list." };
    const { data: template } = await admin
      .from("staff_shift_templates")
      .select("id")
      .eq("id", templateId)
      .eq("restaurant_id", session.restaurantId)
      .maybeSingle();
    if (!template) return { error: "That shift no longer exists. Refresh and try again." };
  }
  const active = formData.get("active") === "on";
  const moment = field(formData, "moment", 20);
  if (!isChecklistMoment(moment)) return { error: "Choose start or end of shift." };

  let id = checklistId;
  if (!id) {
    const { count, error: countError } = await admin
      .from("staff_checklists")
      .select("id", { count: "exact", head: true })
      .eq("restaurant_id", session.restaurantId);
    if (countError) return { error: "Couldn't save. Please try again." };
    if ((count ?? 0) >= CHECKLISTS_MAX) return { error: `You can have up to ${CHECKLISTS_MAX} checklists.` };
    const { data, error } = await admin
      .from("staff_checklists")
      .insert({
        restaurant_id: session.restaurantId,
        name: name.value,
        moment,
        shift_template_id: templateId,
        active,
        created_by_user_id: session.userId
      })
      .select("id")
      .single();
    if (error || !data) return { error: "Couldn't save. Please try again." };
    id = (data as { id: string }).id;
  } else {
    const { data, error } = await admin
      .from("staff_checklists")
      .update({ name: name.value, moment, shift_template_id: templateId, active })
      .eq("id", id)
      .eq("restaurant_id", session.restaurantId)
      .select("id");
    if (error) return { error: "Couldn't save. Please try again." };
    if (!data || data.length === 0) return { error: "That checklist no longer exists." };
  }

  const { data: existingRows, error: itemsError } = await admin
    .from("staff_checklist_items")
    .select("id,label")
    .eq("restaurant_id", session.restaurantId)
    .eq("checklist_id", id);
  if (itemsError) return { error: "The duties couldn't be saved. Please try again." };
  // Unchanged duties keep their id, so ticks made this shift stay ticked.
  const plan = planItemChanges((existingRows ?? []) as { id: string; label: string }[], items.value);
  if (plan.remove.length > 0) {
    const { error } = await admin
      .from("staff_checklist_items")
      .delete()
      .eq("restaurant_id", session.restaurantId)
      .eq("checklist_id", id)
      .in("id", plan.remove);
    if (error) return { error: "The duties couldn't be saved. Please try again." };
  }
  for (const item of plan.keep) {
    const { error } = await admin
      .from("staff_checklist_items")
      .update({ label: item.label, sort_order: item.sort_order })
      .eq("id", item.id)
      .eq("restaurant_id", session.restaurantId)
      .eq("checklist_id", id);
    if (error) return { error: "The duties couldn't be saved. Please try again." };
  }
  if (plan.insert.length > 0) {
    const { error } = await admin.from("staff_checklist_items").insert(
      plan.insert.map((item) => ({
        restaurant_id: session.restaurantId,
        checklist_id: id,
        label: item.label,
        sort_order: item.sort_order
      }))
    );
    if (error) return { error: "The duties couldn't be saved. Please try again." };
  }

  revalidateChecklists();
  return {
    success: checklistId
      ? "Saved."
      : active
        ? "Checklist added. Staff will see it while clocked in."
        : "Checklist added. Switch it on when it's ready."
  };
}

/** Delete a checklist. Results already recorded keep its name. */
export async function deleteChecklistAction(_previous: ChecklistFormState, formData: FormData): Promise<ChecklistFormState> {
  const session = await managers();
  const admin = getSupabaseAdmin();
  if (!admin) return { error: "Checklists are unavailable." };
  const checklistId = field(formData, "checklist_id", 40);
  if (!UUID_PATTERN.test(checklistId)) return { error: "Refresh and try again." };
  const { error } = await admin
    .from("staff_checklists")
    .delete()
    .eq("id", checklistId)
    .eq("restaurant_id", session.restaurantId);
  if (error) return { error: "Couldn't delete. Please try again." };
  revalidateChecklists();
  return { success: "Checklist deleted." };
}

/** Tell the alert group/numbers when someone clocks out with duties not done. */
export async function saveChecklistAlertsAction(
  _previous: ChecklistFormState,
  formData: FormData
): Promise<ChecklistFormState> {
  const session = await managers();
  const admin = getSupabaseAdmin();
  if (!admin) return { error: "Checklists are unavailable." };
  const enabled = formData.get("checklist_alerts_enabled") === "on";
  const { error } = await admin.from("staff_attendance_settings").upsert(
    {
      restaurant_id: session.restaurantId,
      checklist_alerts_enabled: enabled,
      updated_by_user_id: session.userId,
      updated_at: new Date().toISOString()
    },
    { onConflict: "restaurant_id" }
  );
  if (error) return { error: "Couldn't save. Please try again." };
  revalidateChecklists();
  return { success: enabled ? "Alerts on." : "Alerts off." };
}
