import "server-only";

import {
  DEFAULT_ADVANCE_LIMIT_PERCENT,
  advanceBalances,
  advanceRoomFils,
  type AdvanceRepayment,
  type SalaryAdvance
} from "@/lib/staff-advances";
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

/** The owner's advance limit (percent of monthly salary), or null for no limit. */
export async function getAdvanceLimitPercent(restaurantId: string): Promise<number | null> {
  const { data, error } = await requireAdmin()
    .from("staff_attendance_settings")
    .select("advance_limit_percent")
    .eq("restaurant_id", restaurantId)
    .maybeSingle();
  if (error) throw new Error("Advance limit could not be loaded.");
  if (!data) return DEFAULT_ADVANCE_LIMIT_PERCENT;
  const value = (data as { advance_limit_percent: number | null }).advance_limit_percent;
  return value === null ? null : Number(value);
}

/**
 * Monthly salary used for the limit: basic plus allowances for monthly pay;
 * for daily or hourly pay, the gross of their latest released payslip.
 */
export async function getMonthlySalaryFils(restaurantId: string, staffId: string): Promise<number | null> {
  const admin = requireAdmin();
  const { data, error } = await admin
    .from("staff_compensation")
    .select("pay_basis,basic_amount,housing_allowance,transport_allowance,other_allowance")
    .eq("restaurant_id", restaurantId)
    .eq("staff_id", staffId)
    .maybeSingle();
  if (error) throw new Error("Salary could not be loaded.");
  const pay = data as {
    pay_basis: string;
    basic_amount: number;
    housing_allowance: number;
    transport_allowance: number;
    other_allowance: number;
  } | null;
  if (!pay) return null;
  const allowances = Number(pay.housing_allowance) + Number(pay.transport_allowance) + Number(pay.other_allowance);
  if (pay.pay_basis === "monthly") return Math.round((Number(pay.basic_amount) + allowances) * 100);

  const { data: runs } = await admin
    .from("staff_payroll_runs")
    .select("id")
    .eq("restaurant_id", restaurantId)
    .in("status", ["finalized", "paid"])
    .order("period_month", { ascending: false })
    .limit(3);
  const runIds = ((runs ?? []) as Array<{ id: string }>).map((run) => run.id);
  if (runIds.length === 0) return null;
  const { data: slips } = await admin
    .from("staff_payslips")
    .select("run_id,gross_fils")
    .eq("restaurant_id", restaurantId)
    .eq("staff_id", staffId)
    .in("run_id", runIds);
  const byRun = new Map(((slips ?? []) as Array<{ run_id: string; gross_fils: number }>).map((slip) => [slip.run_id, Number(slip.gross_fils)]));
  for (const runId of runIds) if (byRun.has(runId)) return byRun.get(runId) as number;
  return null;
}

/** How much more this person can take under the owner's limit (null: no limit). */
export async function getAdvanceRoom(
  restaurantId: string,
  staffId: string,
  options: { exceptAdvanceId?: string } = {}
): Promise<{ limitPercent: number; limitFils: number; availableFils: number; salaryKnown: boolean } | null> {
  const [limitPercent, salaryFils, advances, repayments] = await Promise.all([
    getAdvanceLimitPercent(restaurantId),
    getMonthlySalaryFils(restaurantId, staffId),
    getAdvances(restaurantId, staffId),
    getRepayments(restaurantId, staffId)
  ]);
  if (limitPercent === null) return null;
  const owed = advanceBalances(advances, repayments).get(staffId)?.outstandingFils ?? 0;
  const approvedNotGiven = advances
    .filter((advance) => advance.status === "approved" && advance.id !== options.exceptAdvanceId)
    .reduce((sum, advance) => sum + (advance.amount_fils ?? 0), 0);
  const room = advanceRoomFils({ limitPercent, monthlySalaryFils: salaryFils, owedFils: owed, approvedNotGivenFils: approvedNotGiven });
  return room ? { limitPercent, ...room, salaryKnown: salaryFils !== null } : null;
}
