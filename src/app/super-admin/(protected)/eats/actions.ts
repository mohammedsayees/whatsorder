"use server";

import { revalidatePath } from "next/cache";
import { superAdminUpdateListing, type EatsSuperAdminAction } from "@/lib/eats-admin-data";
import { requireSuperAdmin } from "@/lib/super-admin-auth";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ACTIONS: EatsSuperAdminAction[] = ["hide", "restore", "resume"];

export async function updateEatsListingAction(formData: FormData) {
  await requireSuperAdmin();
  const restaurantId = String(formData.get("restaurant_id") ?? "");
  const action = String(formData.get("action") ?? "") as EatsSuperAdminAction;
  if (!UUID_PATTERN.test(restaurantId) || !ACTIONS.includes(action)) {
    return;
  }
  await superAdminUpdateListing(restaurantId, action);
  revalidatePath("/super-admin/eats");
}
