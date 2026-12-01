"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { parseFulfilmentSettings, parseOpeningHoursSettings } from "@/lib/go-live-settings";
import { markOnboardingTasksComplete } from "@/lib/onboarding-progress";
import { revalidatePublicRestaurantCache } from "@/lib/public-cache";
import { requireRestaurantRole } from "@/lib/super-admin-auth";
import { getSupabaseAdmin } from "@/lib/supabase";

// The two short setup steps an owner sees right after claiming a store.
// Both write only to the signed-in owner's own restaurant (service role,
// scoped by the session's restaurant id) and only the fields they show.

export type SetupStepState = { error: string | null };

const SETUP_ROLES = ["owner", "restaurant_admin"] as const;

async function saveRestaurantFields(fields: Record<string, unknown>) {
  const { restaurant } = await requireRestaurantRole([...SETUP_ROLES]);
  const admin = getSupabaseAdmin();
  if (!admin) {
    return { restaurant, error: "Setup is unavailable right now. Try again in a moment." };
  }
  const { error } = await admin
    .from("restaurants")
    .update({ ...fields, updated_at: new Date().toISOString() })
    .eq("id", restaurant.id);
  if (error) {
    console.error("WhatsOrder setup step save failed", { restaurantId: restaurant.id, message: error.message });
    return { restaurant, error: "Couldn't save that. Try again, or skip and set it later in Settings." };
  }
  revalidatePublicRestaurantCache({ id: restaurant.id, slug: restaurant.slug });
  revalidatePath(`/r/${restaurant.slug}`);
  revalidatePath("/admin/settings");
  return { restaurant, error: null };
}

/** Step 1 of 2: how customers get their order. */
export async function saveSetupFulfilmentAction(
  _previous: SetupStepState,
  formData: FormData
): Promise<SetupStepState> {
  const parsed = parseFulfilmentSettings(formData);
  if (!parsed.ok) {
    return { error: parsed.error };
  }
  // Location, radius and address are left as they are; this step doesn't ask.
  const { delivery_enabled, pickup_enabled, car_pickup_enabled, dine_in_enabled, delivery_fee, minimum_order_amount } =
    parsed.settings;
  const { restaurant, error } = await saveRestaurantFields({
    delivery_enabled,
    pickup_enabled,
    car_pickup_enabled,
    dine_in_enabled,
    delivery_fee,
    minimum_order_amount
  });
  if (error) {
    return { error };
  }
  await markOnboardingTasksComplete(restaurant.id, ["fulfilment_settings"]);
  redirect("/admin/setup?step=2");
}

/** Step 2 of 2: opening hours (the logo uploads on its own as it's chosen). */
export async function saveSetupHoursAction(
  _previous: SetupStepState,
  formData: FormData
): Promise<SetupStepState> {
  const parsed = parseOpeningHoursSettings(formData);
  if (!parsed.ok) {
    return { error: parsed.error };
  }
  // The logo box's "use an image URL" option posts with this form; uploads
  // from the device are already saved by the uploader itself.
  const logoUrl = String(formData.get("logo_url") ?? "").trim();
  const logoField = /^https:\/\/\S{1,2000}$/.test(logoUrl) ? { logo_url: logoUrl } : {};
  const { error } = await saveRestaurantFields({ ...parsed.settings, ...logoField });
  if (error) {
    return { error };
  }
  redirect("/admin?welcome=1");
}
