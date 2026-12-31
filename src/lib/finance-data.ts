import "server-only";

import { redirect } from "next/navigation";
import {
  resolveFinanceAccess,
  type FinanceAccess,
  type FinanceCategory,
  type FinanceExpense,
  type FinancePermission,
  type FinanceRecurringCost,
  type FinanceRolePermissionRow
} from "@/lib/finance";
import { requirePlanFeature } from "@/lib/plan-gates";
import { getSupabaseAdmin } from "@/lib/supabase";
import { vendorNameKey, type SupplierMemory } from "@/lib/vendors";
import {
  requireRestaurantAdmin,
  type RestaurantAdminSession
} from "@/lib/super-admin-auth";

export async function financeProvisioned(session: RestaurantAdminSession): Promise<boolean> {
  if (session.restaurant.finance_enabled === true) return true;
  const admin = getSupabaseAdmin();
  if (!admin) return false;
  const { data, error } = await admin.rpc("growth_trial_finance", { target_id: session.restaurantId });
  return !error && data === true;
}

export async function getFinanceAccess(session: RestaurantAdminSession): Promise<FinanceAccess> {
  const featureEnabled = await financeProvisioned(session);
  if (!featureEnabled || session.role === "owner" || session.role === "restaurant_admin") {
    return resolveFinanceAccess(featureEnabled, session.role);
  }

  const admin = getSupabaseAdmin();
  if (!admin) return resolveFinanceAccess(featureEnabled, session.role);
  const { data } = await admin
    .from("finance_role_permissions")
    .select("role,can_view,can_create,can_approve,can_manage_categories,can_manage_recurring,can_manage_costing,can_view_reports")
    .eq("restaurant_id", session.restaurantId)
    .eq("role", session.role)
    .maybeSingle();

  return resolveFinanceAccess(
    featureEnabled,
    session.role,
    data as FinanceRolePermissionRow | null
  );
}

export async function requireFinancePermission(permission: FinancePermission) {
  const session = await requireRestaurantAdmin();
  await requirePlanFeature(session.restaurantId, "finance");
  const access = await getFinanceAccess(session);
  if (!access[permission]) {
    redirect("/admin?error=You%20do%20not%20have%20Finance%20permission.");
  }
  return { session, access };
}

export async function getFinanceCategories(restaurantId: string, includeInactive = false) {
  const admin = getSupabaseAdmin();
  if (!admin) return [];
  let query = admin
    .from("finance_categories")
    .select("id,restaurant_id,name,classification,default_allocation_months,is_active")
    .eq("restaurant_id", restaurantId)
    .order("name");
  if (!includeInactive) query = query.eq("is_active", true);
  const { data } = await query;
  return (data ?? []) as FinanceCategory[];
}

export async function getFinanceExpenses(restaurantId: string) {
  const admin = getSupabaseAdmin();
  if (!admin) return [];
  const { data } = await admin
    .from("finance_expenses")
    .select("id,restaurant_id,category_id,description,supplier_name,incurred_on,subtotal_fils,input_vat_fils,total_fils,vat_inclusive,status,payment_status,payment_method,paid_on,created_at,finance_categories(name,classification),vendors(id,name),finance_paid_out_links(id)")
    .eq("restaurant_id", restaurantId)
    .is("finance_paid_out_links.removed_at", null)
    .order("incurred_on", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(250);
  return (data ?? []) as unknown as FinanceExpense[];
}

export async function getFinanceRecurringCosts(restaurantId: string) {
  const admin = getSupabaseAdmin();
  if (!admin) return [];
  const { data } = await admin
    .from("finance_recurring_costs")
    .select("id,restaurant_id,category_id,description,amount_fils,frequency,allocation_months,start_on,end_on,next_due_on,is_active,paused_on,superseded_by,finance_categories(name,classification)")
    .eq("restaurant_id", restaurantId)
    .order("is_active", { ascending: false })
    .order("next_due_on");
  return (data ?? []) as unknown as FinanceRecurringCost[];
}

export async function getFinanceRolePermissions(restaurantId: string) {
  const admin = getSupabaseAdmin();
  if (!admin) return [];
  const { data } = await admin
    .from("finance_role_permissions")
    .select("role,can_view,can_create,can_approve,can_manage_categories,can_manage_recurring,can_manage_costing,can_view_reports")
    .eq("restaurant_id", restaurantId)
    .order("role");
  return (data ?? []) as FinanceRolePermissionRow[];
}

/** What each vendor's bills, or each supplier name without a vendor, are usually for. */
export async function getSupplierMemory(restaurantId: string): Promise<SupplierMemory> {
  const admin = getSupabaseAdmin();
  const memory: SupplierMemory = { byVendor: {}, byName: {} };
  if (!admin) return memory;
  const [{ data: bills }, { data: vendors }] = await Promise.all([
    admin.from("finance_expenses")
      .select("vendor_id,supplier_name,category_id,payment_method,payment_status")
      .eq("restaurant_id", restaurantId)
      .eq("status", "approved")
      .order("created_at", { ascending: false })
      .limit(300),
    admin.from("vendors").select("id,default_category_id")
      .eq("restaurant_id", restaurantId).eq("is_active", true)
      .not("default_category_id", "is", null).limit(1000)
  ]);
  for (const row of bills ?? []) {
    const [group, key] = row.vendor_id
      ? [memory.byVendor, String(row.vendor_id)]
      : [memory.byName, vendorNameKey(String(row.supplier_name ?? ""))];
    if (!key || group[key]) continue;
    group[key] = {
      usualCategoryId: null,
      lastCategoryId: String(row.category_id),
      lastPaymentMethod: row.payment_status === "unpaid" || !row.payment_method ? null : String(row.payment_method)
    };
  }
  for (const vendor of vendors ?? []) {
    const id = String(vendor.id);
    memory.byVendor[id] = {
      ...(memory.byVendor[id] ?? { lastCategoryId: null, lastPaymentMethod: null }),
      usualCategoryId: String(vendor.default_category_id)
    };
  }
  return memory;
}

/** What the first-time setup still needs, for the Simple home. */
export async function getFinanceSetupStatus(restaurantId: string) {
  const admin = getSupabaseAdmin();
  if (!admin) return { monthlyBills: 0, itemsWithoutCost: 0 };
  const [{ count: monthlyBills }, { data: items }] = await Promise.all([
    admin.from("finance_recurring_costs").select("id", { count: "exact", head: true })
      .eq("restaurant_id", restaurantId).eq("is_active", true),
    admin.rpc("get_finance_quick_item_costs", { target_restaurant_id: restaurantId })
  ]);
  const itemsWithoutCost = ((items ?? []) as Array<Record<string, unknown>>)
    .filter((row) => row.is_available !== false && row.quick_cost_fils === null && row.has_full_recipe !== true)
    .length;
  return { monthlyBills: monthlyBills ?? 0, itemsWithoutCost };
}
