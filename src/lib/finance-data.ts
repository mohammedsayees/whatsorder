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
import {
  requireRestaurantAdmin,
  type RestaurantAdminSession
} from "@/lib/super-admin-auth";

export async function getFinanceAccess(session: RestaurantAdminSession): Promise<FinanceAccess> {
  const featureEnabled = session.restaurant.finance_enabled === true;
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

type ExpenseDateRange = { start: string; end: string };

function financeExpenseQuery({ start, end }: ExpenseDateRange) {
  const admin = getSupabaseAdmin();
  if (!admin) throw new Error("Expense history is unavailable.");

  return {
    admin,
    filter<Query extends { gte: (column: string, value: string) => Query; lte: (column: string, value: string) => Query }>(query: Query) {
      if (start) query = query.gte("incurred_on", start);
      if (end) query = query.lte("incurred_on", end);
      return query;
    }
  };
}

export async function getFinanceExpenses(
  restaurantId: string,
  range: ExpenseDateRange,
  requestedPage: number
) {
  const { admin, filter } = financeExpenseQuery(range);
  const pageSize = 25;
  const list = filter(admin
    .from("finance_expenses")
    .select("id,restaurant_id,category_id,description,supplier_name,incurred_on,subtotal_fils,input_vat_fils,total_fils,vat_inclusive,status,payment_status,payment_method,paid_on,created_at,finance_categories(name,classification)", { count: "exact" })
    .eq("restaurant_id", restaurantId))
    .order("incurred_on", { ascending: false })
    .order("created_at", { ascending: false })
    .order("id", { ascending: false });
  const offset = (requestedPage - 1) * pageSize;
  const result = await list.range(offset, offset + pageSize - 1);
  if (result.error && result.error.code !== "PGRST103") {
    throw new Error("Expense history could not be loaded.");
  }

  const count = result.count ?? (await filter(admin
    .from("finance_expenses")
    .select("id", { count: "exact", head: true })
    .eq("restaurant_id", restaurantId))).count;
  if (count === null) throw new Error("Expense history could not be loaded.");

  const total = count;
  const totalPages = Math.ceil(total / pageSize);
  return {
    expenses: (result.data ?? []) as unknown as FinanceExpense[],
    total,
    totalPages,
    pageSize
  };
}

export async function getFinanceExpenseSummary(restaurantId: string, range: ExpenseDateRange) {
  const { admin, filter } = financeExpenseQuery(range);
  const batchSize = 250;
  const totals = { operating: 0, purchase: 0, drafts: 0 };
  let afterId: string | undefined;

  while (true) {
    let query = filter(admin
      .from("finance_expenses")
      .select("id,status,total_fils,finance_categories(classification)")
      .eq("restaurant_id", restaurantId)
      .in("status", ["draft", "approved"]))
      .order("id")
      .limit(batchSize);
    if (afterId) query = query.gt("id", afterId);

    const { data, error } = await query;
    if (error || !data) throw new Error("Expense totals could not be loaded.");
    const rows = data as unknown as Array<
      Pick<FinanceExpense, "id" | "status" | "total_fils"> & {
        finance_categories: { classification: FinanceCategory["classification"] } | null;
      }
    >;

    for (const row of rows) {
      if (row.status === "draft") {
        totals.drafts += 1;
      } else {
        const classification = row.finance_categories?.classification;
        if (classification === "operating" || classification === "purchase") {
          totals[classification] += Number(row.total_fils);
        }
      }
    }

    const last = rows.at(-1);
    if (!last) return totals;
    afterId = last.id;
  }
}

export async function getFinanceRecurringCosts(restaurantId: string) {
  const admin = getSupabaseAdmin();
  if (!admin) return [];
  const { data } = await admin
    .from("finance_recurring_costs")
    .select("id,restaurant_id,category_id,description,amount_fils,frequency,allocation_months,start_on,end_on,next_due_on,is_active,finance_categories(name,classification)")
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
