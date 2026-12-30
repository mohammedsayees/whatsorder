import "server-only";

import { FormError } from "@/lib/form-error";
import type { RestaurantAdminSession } from "@/lib/super-admin-auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { friendlyBillError, type BillSupplier } from "@/lib/vendors";

/**
 * The supplier name to save on a bill. A database trigger links the bill to
 * the vendor with that name. Call it last, after every other check: it adds a
 * new vendor straight away.
 */
export async function saveBillSupplier(
  session: RestaurantAdminSession,
  supplier: Exclude<BillSupplier, { type: "invalid" }>
): Promise<string | null> {
  if (supplier.type === "text") return supplier.supplierName;
  const { data, error } = await getSupabaseAdmin()?.rpc("resolve_bill_vendor", {
    target_restaurant_id: session.restaurantId,
    requested_vendor_id: supplier.vendorId,
    requested_vendor_name: supplier.vendorName,
    event_actor_user_id: session.userId
  }) ?? { data: null, error: { message: "" } };
  if (error || !data) throw new FormError(friendlyBillError(error?.message));
  return String(data);
}
