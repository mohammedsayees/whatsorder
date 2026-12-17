import "server-only";

import type { StaffCompensation, StaffMember } from "@/lib/staff";
import type { LeaveRequest } from "@/lib/staff-leave";
import { LEAVE_COLUMNS } from "@/lib/staff-leave-data";
import {
  calculatePayslip,
  type PayrollMonth,
  type PayrollStatus,
  type PayslipCalculation,
  type PayslipDetails,
  type PayslipLine
} from "@/lib/staff-payroll";
import { getSupabaseAdmin } from "@/lib/supabase";
import { getLateRules } from "@/lib/staff-attendance-data";
import { countLateArrivals, latePenaltyDays } from "@/lib/staff-late";
import { advanceBalances, type AdvanceRepayment, type SalaryAdvance } from "@/lib/staff-advances";

// Payroll reads. Salary data: callers must have checked the owner roles
// (STAFF_SALARY_ROLES), or resolved the staff link for this phone and only
// read that person's finalised payslips. Every query is scoped by
// restaurant_id.

export type PayrollRun = {
  id: string;
  period_month: string;
  status: PayrollStatus;
  currency_code: string;
  finalized_at: string | null;
  paid_on: string | null;
  created_at: string;
};

export type Payslip = {
  id: string;
  run_id: string;
  staff_id: string;
  staff_name: string;
  job_title: string | null;
  pay_basis: StaffCompensation["pay_basis"];
  lines: PayslipLine[];
  details: PayslipDetails;
  gross_fils: number;
  deductions_fils: number;
  net_fils: number;
  bank_name: string | null;
  iban_last4: string | null;
};

const RUN_COLUMNS = "id,period_month,status,currency_code,finalized_at,paid_on,created_at";
export const PAYSLIP_COLUMNS =
  "id,run_id,staff_id,staff_name,job_title,pay_basis,lines,details,gross_fils,deductions_fils,net_fils,bank_name,iban_last4";

function requireAdmin() {
  const admin = getSupabaseAdmin();
  if (!admin) throw new Error("Payroll is unavailable.");
  return admin;
}

function normalizePayslip(row: Payslip): Payslip {
  return {
    ...row,
    gross_fils: Number(row.gross_fils),
    deductions_fils: Number(row.deductions_fils),
    net_fils: Number(row.net_fils),
    lines: Array.isArray(row.lines) ? row.lines : []
  };
}

export async function getPayrollRun(restaurantId: string, monthStart: string): Promise<PayrollRun | null> {
  const { data, error } = await requireAdmin()
    .from("staff_payroll_runs")
    .select(RUN_COLUMNS)
    .eq("restaurant_id", restaurantId)
    .eq("period_month", monthStart)
    .maybeSingle();
  if (error) throw new Error("Payroll could not be loaded.");
  return (data as PayrollRun | null) ?? null;
}

export async function getPayrollRunById(restaurantId: string, runId: string): Promise<PayrollRun | null> {
  const { data, error } = await requireAdmin()
    .from("staff_payroll_runs")
    .select(RUN_COLUMNS)
    .eq("restaurant_id", restaurantId)
    .eq("id", runId)
    .maybeSingle();
  if (error) throw new Error("Payroll could not be loaded.");
  return (data as PayrollRun | null) ?? null;
}

export async function getRecentPayrollRuns(restaurantId: string): Promise<PayrollRun[]> {
  const { data, error } = await requireAdmin()
    .from("staff_payroll_runs")
    .select(RUN_COLUMNS)
    .eq("restaurant_id", restaurantId)
    .order("period_month", { ascending: false })
    .limit(12);
  if (error) throw new Error("Payroll could not be loaded.");
  return (data ?? []) as PayrollRun[];
}

export async function getPayslipsForRun(restaurantId: string, runId: string): Promise<Payslip[]> {
  const { data, error } = await requireAdmin()
    .from("staff_payslips")
    .select(PAYSLIP_COLUMNS)
    .eq("restaurant_id", restaurantId)
    .eq("run_id", runId)
    .order("staff_name", { ascending: true })
    .limit(500);
  if (error) throw new Error("Payslips could not be loaded.");
  return ((data ?? []) as Payslip[]).map(normalizePayslip);
}

export async function getPayslip(restaurantId: string, payslipId: string): Promise<Payslip | null> {
  const { data, error } = await requireAdmin()
    .from("staff_payslips")
    .select(PAYSLIP_COLUMNS)
    .eq("restaurant_id", restaurantId)
    .eq("id", payslipId)
    .maybeSingle();
  if (error) throw new Error("Payslip could not be loaded.");
  return data ? normalizePayslip(data as Payslip) : null;
}

/** A person's payslips from finalised or paid runs only (for their staff link). */
export async function getReleasedPayslipsForStaff(
  restaurantId: string,
  staffId: string
): Promise<Array<{ payslip: Payslip; run: PayrollRun }>> {
  const admin = requireAdmin();
  const { data: runs, error: runError } = await admin
    .from("staff_payroll_runs")
    .select(RUN_COLUMNS)
    .eq("restaurant_id", restaurantId)
    .in("status", ["finalized", "paid"])
    .order("period_month", { ascending: false })
    .limit(24);
  if (runError) throw new Error("Payslips could not be loaded.");
  const released = (runs ?? []) as PayrollRun[];
  if (released.length === 0) return [];
  const { data, error } = await admin
    .from("staff_payslips")
    .select(PAYSLIP_COLUMNS)
    .eq("restaurant_id", restaurantId)
    .eq("staff_id", staffId)
    .in(
      "run_id",
      released.map((run) => run.id)
    );
  if (error) throw new Error("Payslips could not be loaded.");
  const byRun = new Map(released.map((run) => [run.id, run]));
  return ((data ?? []) as Payslip[])
    .map((row) => ({ payslip: normalizePayslip(row), run: byRun.get(row.run_id) as PayrollRun }))
    .filter((entry) => entry.run)
    .sort((a, b) => b.run.period_month.localeCompare(a.run.period_month));
}

type PayrollMember = Pick<StaffMember, "id" | "full_name" | "job_title" | "joining_date" | "leaving_date" | "status" | "on_payroll">;
type CompensationRow = Pick<
  StaffCompensation,
  | "staff_id"
  | "pay_basis"
  | "basic_amount"
  | "housing_allowance"
  | "transport_allowance"
  | "other_allowance"
  | "bank_name"
  | "iban"
>;

export type PayrollCandidate = {
  member: PayrollMember;
  compensation: CompensationRow;
  calculation: PayslipCalculation;
};

/**
 * Everyone on payroll employed in the month with a salary set, with their
 * calculated payslip, plus those on payroll who have no salary set, plus the
 * people marked "not on payroll" (skipped entirely).
 * `manualLinesFor` returns the owner's manual lines to keep (on recalculate).
 */
export async function buildPayrollCandidates(
  restaurantId: string,
  month: PayrollMonth,
  utcOffset: string,
  manualLinesFor: (staffId: string) => PayslipLine[] = () => []
): Promise<{ candidates: PayrollCandidate[]; missingSalary: PayrollMember[]; notOnPayroll: PayrollMember[] }> {
  const admin = requireAdmin();
  const [staffResult, compensationResult, leaveResult, sessionResult, rosterResult, lateRules, advanceResult, repaymentResult] = await Promise.all([
    admin
      .from("staff_members")
      .select("id,full_name,job_title,joining_date,leaving_date,status,on_payroll")
      .eq("restaurant_id", restaurantId)
      .lte("joining_date", month.end)
      .limit(500),
    admin
      .from("staff_compensation")
      .select("staff_id,pay_basis,basic_amount,housing_allowance,transport_allowance,other_allowance,bank_name,iban")
      .eq("restaurant_id", restaurantId)
      .limit(500),
    admin
      .from("staff_leave_requests")
      .select(LEAVE_COLUMNS)
      .eq("restaurant_id", restaurantId)
      .eq("status", "approved")
      .lte("start_date", month.end)
      .gte("end_date", month.start)
      .limit(5000),
    admin
      .from("staff_attendance_sessions")
      .select("staff_id,work_date,clock_in_at,clock_out_at")
      .eq("restaurant_id", restaurantId)
      .gte("work_date", month.start)
      .lte("work_date", month.end)
      .limit(10000),
    admin
      .from("staff_roster_entries")
      .select("staff_id,work_date,entry_kind,start_time,end_time")
      .eq("restaurant_id", restaurantId)
      .gte("work_date", month.start)
      .lte("work_date", month.end)
      .limit(10000),
    getLateRules(restaurantId),
    admin
      .from("staff_salary_advances")
      .select("staff_id,status,amount_fils,paid_on")
      .eq("restaurant_id", restaurantId)
      .eq("status", "paid")
      .lte("paid_on", month.end)
      .limit(5000),
    admin.from("staff_advance_repayments").select("staff_id,amount_fils").eq("restaurant_id", restaurantId).limit(20000)
  ]);
  if (
    staffResult.error ||
    compensationResult.error ||
    leaveResult.error ||
    sessionResult.error ||
    rosterResult.error ||
    advanceResult.error ||
    repaymentResult.error
  ) {
    throw new Error("Payroll data could not be loaded.");
  }

  const members = ((staffResult.data ?? []) as PayrollMember[]).filter(
    (member) => !member.leaving_date || member.leaving_date >= month.start
  );
  const compensation = new Map(
    ((compensationResult.data ?? []) as CompensationRow[]).map((row) => [row.staff_id, row])
  );
  const leave = (leaveResult.data ?? []) as LeaveRequest[];
  const sessions = (sessionResult.data ?? []) as Array<{
    staff_id: string;
    work_date: string;
    clock_in_at: string;
    clock_out_at: string | null;
  }>;

  const roster = (rosterResult.data ?? []) as Array<{
    staff_id: string;
    work_date: string;
    entry_kind: "shift" | "day_off";
    start_time: string | null;
    end_time: string | null;
  }>;
  const lateFor = (staffId: string) => {
    if (!lateRules.deductionEnabled) return undefined;
    const arrivals = countLateArrivals({
      entries: roster.filter((entry) => entry.staff_id === staffId),
      sessions: sessions.filter((session) => session.staff_id === staffId),
      utcOffset,
      afterMinutes: lateRules.deductionAfterMinutes,
      from: month.start,
      to: month.end
    });
    return { arrivals, penaltyDays: latePenaltyDays(arrivals, lateRules), afterMinutes: lateRules.deductionAfterMinutes };
  };

  // Repayments are recorded when a payroll is finalised, so a draft deducts
  // whatever is still owed for advances given up to the end of its month.
  const advanceOwed = advanceBalances(
    (advanceResult.data ?? []) as Array<Pick<SalaryAdvance, "staff_id" | "status" | "amount_fils" | "paid_on">>,
    (repaymentResult.data ?? []) as Array<Pick<AdvanceRepayment, "staff_id" | "amount_fils">>,
    month.end
  );

  const candidates: PayrollCandidate[] = [];
  const missingSalary: PayrollMember[] = [];
  const notOnPayroll: PayrollMember[] = [];
  for (const member of members.sort((a, b) => a.full_name.localeCompare(b.full_name))) {
    if (member.on_payroll === false) {
      notOnPayroll.push(member);
      continue;
    }
    const pay = compensation.get(member.id);
    const hasPay =
      pay &&
      Number(pay.basic_amount) + Number(pay.housing_allowance) + Number(pay.transport_allowance) + Number(pay.other_allowance) > 0;
    if (!pay || !hasPay) {
      missingSalary.push(member);
      continue;
    }
    const calculation = calculatePayslip({
      month,
      member,
      compensation: {
        pay_basis: pay.pay_basis,
        basic_amount: Number(pay.basic_amount),
        housing_allowance: Number(pay.housing_allowance),
        transport_allowance: Number(pay.transport_allowance),
        other_allowance: Number(pay.other_allowance)
      },
      leave: leave.filter((request) => request.staff_id === member.id).map((request) => ({ ...request, days: Number(request.days) })),
      sessions: sessions.filter((session) => session.staff_id === member.id),
      manualLines: manualLinesFor(member.id),
      late: lateFor(member.id),
      advanceOutstandingFils: advanceOwed.get(member.id)?.outstandingFils ?? 0
    });
    if (calculation) candidates.push({ member, compensation: pay, calculation });
  }
  return { candidates, missingSalary, notOnPayroll };
}
