import "server-only";

import type { AdvanceRepayment, SalaryAdvance } from "@/lib/staff-advances";
import { getSupabaseAdmin } from "@/lib/supabase";

// Salary advance reads. Salary data: callers must have checked the owner
// roles (STAFF_SALARY_ROLES), or resolved the staff link and only read that
// person's rows. Every query is scoped by restaurant_id.

export const ADVANCE_COLUMNS =
  "id,staff_id,requested_fils,amount_fils,reason,status,requested_via,decided_at,decision_note,payment_method,paid_on,shift_paid_out_id,created_at";
export const REPAYMENT_COLUMNS = "id,staff_id,amount_fils,source,run_id,note,recorded_at";

function requireAdmin() {
  const admin = getSupabaseAdmin();
  if (!admin) throw new Error("Advances are unavailable.");
  return admin;
}

function normalizeAdvance(row: SalaryAdvance): SalaryAdvance {
  return {
    ...row,
    requested_fils: Number(row.requested_fils),
    amount_fils: row.amount_fils === null ? null : Number(row.amount_fils)
  };
}

export async function getAdvances(restaurantId: string, staffId?: string): Promise<SalaryAdvance[]> {
  let query = requireAdmin()
    .from("staff_salary_advances")
    .select(ADVANCE_COLUMNS)
    .eq("restaurant_id", restaurantId)
    .order("created_at", { ascending: false });
  if (staffId) query = query.eq("staff_id", staffId);
  const { data, error } = await query.limit(2000);
  if (error) throw new Error("Advances could not be loaded.");
  return ((data ?? []) as SalaryAdvance[]).map(normalizeAdvance);
}

export async function getAdvance(restaurantId: string, advanceId: string): Promise<SalaryAdvance | null> {
  const { data, error } = await requireAdmin()
    .from("staff_salary_advances")
    .select(ADVANCE_COLUMNS)
    .eq("restaurant_id", restaurantId)
    .eq("id", advanceId)
    .maybeSingle();
  if (error) throw new Error("Advance could not be loaded.");
  return data ? normalizeAdvance(data as SalaryAdvance) : null;
}

export async function getRepayments(restaurantId: string, staffId?: string): Promise<AdvanceRepayment[]> {
  let query = requireAdmin()
    .from("staff_advance_repayments")
    .select(REPAYMENT_COLUMNS)
    .eq("restaurant_id", restaurantId)
    .order("recorded_at", { ascending: false });
  if (staffId) query = query.eq("staff_id", staffId);
  const { data, error } = await query.limit(5000);
  if (error) throw new Error("Repayments could not be loaded.");
  return ((data ?? []) as AdvanceRepayment[]).map((row) => ({ ...row, amount_fils: Number(row.amount_fils) }));
}

/** Paid-outs (of those given) that were later voided on the shift page, so the owner can check them. */
export async function getVoidedAdvancePaidOuts(restaurantId: string, paidOutIds: string[]): Promise<Set<string>> {
  if (paidOutIds.length === 0) return new Set();
  const { data, error } = await requireAdmin()
    .from("shift_cash_paid_outs")
    .select("id")
    .eq("restaurant_id", restaurantId)
    .in("id", paidOutIds)
    .not("voided_at", "is", null);
  if (error) return new Set();
  return new Set(((data ?? []) as Array<{ id: string }>).map((row) => row.id));
}
