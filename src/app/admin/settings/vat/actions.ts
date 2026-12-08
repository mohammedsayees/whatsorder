"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRestaurantRole } from "@/lib/super-admin-auth";
import { saveRestaurantTaxSettings, validateTaxSettings } from "@/lib/tax-invoice-data";

export async function saveVatSettingsAction(formData: FormData) {
  // Tax registration is the owner's legal declaration: owners and restaurant
  // admins only.
  const session = await requireRestaurantRole(["owner", "restaurant_admin"]);
  if (session.restaurant.country_code && session.restaurant.country_code !== "AE") {
    redirect(`/admin/settings/vat?error=${encodeURIComponent("Tax invoices are for UAE restaurants only.")}`);
  }

  const result = validateTaxSettings({
    vatRegistered: formData.get("vat_registered") === "on",
    trn: String(formData.get("trn") ?? "").slice(0, 40),
    legalName: String(formData.get("legal_name") ?? ""),
    taxAddress: String(formData.get("tax_address") ?? "")
  });
  if (!result.ok) {
    redirect(`/admin/settings/vat?error=${encodeURIComponent(result.error)}`);
  }

  await saveRestaurantTaxSettings(
    { restaurantId: session.restaurantId, userId: session.userId, role: session.role },
    result.value
  );
  revalidatePath("/admin/settings/vat");
  redirect("/admin/settings/vat?saved=1");
}
