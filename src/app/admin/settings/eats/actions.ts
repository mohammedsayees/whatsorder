"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { saveEatsListing } from "@/lib/eats-admin-data";
import { requireRestaurantRole } from "@/lib/super-admin-auth";

export async function saveEatsListingAction(formData: FormData) {
  // Listing is a commercial decision: owners and restaurant admins only.
  const session = await requireRestaurantRole(["owner", "restaurant_admin"]);

  const areaSlug = String(formData.get("area") ?? "").trim().slice(0, 64) || null;
  const result = await saveEatsListing(session.restaurantId, {
    listed: formData.get("listed") === "on",
    areaSlug,
    cuisineTags: formData.getAll("cuisine").map((value) => String(value).slice(0, 40))
  });

  revalidatePath("/admin/settings/eats");
  redirect(
    result.error
      ? `/admin/settings/eats?error=${encodeURIComponent(result.error)}`
      : `/admin/settings/eats?saved=${result.status}`
  );
}
