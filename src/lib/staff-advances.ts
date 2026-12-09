// Salary advances (staff/admin path, owner-only). Pure helpers shared by the
// advances page, payroll, the staff link and tests. Money is in fils.
//
// Rules:
//   * Staff ask from their private link (one open request at a time); the
//     owner approves (and can change the amount) or rejects, and marks it as
//     given: cash from the till (recorded as a paid-out on the open shift),
//     bank transfer, or other cash.
//   * The whole outstanding balance is deducted from the next payroll, but
//     total deductions on a payslip stay within half of its gross pay (UAE
//     wage-deduction limit). Whatever doesn't fit carries to the next month.
//     A final payslip (the person leaves that month) has no such limit, only
//     pay can't go below zero.
//   * Balance = advances given - repayments (payroll, cash, write-off).

export const ADVANCE_STATUSES = ["requested", "approved", "paid", "rejected", "cancelled"] as const;
export type AdvanceStatus = (typeof ADVANCE_STATUSES)[number];

export const ADVANCE_STATUS_LABELS: Record<AdvanceStatus, string> = {
  requested: "Waiting for approval",
  approved: "Approved, not given yet",
  paid: "Given",
  rejected: "Not approved",
  cancelled: "Cancelled"
};

export const ADVANCE_PAYMENT_METHODS = ["cash_till", "bank_transfer", "cash_other"] as const;
export type AdvancePaymentMethod = (typeof ADVANCE_PAYMENT_METHODS)[number];

export const ADVANCE_PAYMENT_LABELS: Record<AdvancePaymentMethod, string> = {
  cash_till: "Cash from the till",
  bank_transfer: "Bank transfer",
  cash_other: "Cash (not from the till)"
};

export const REPAYMENT_SOURCE_LABELS = {
  payroll: "Deducted from salary",
  cash: "Paid back in cash",
  write_off: "Written off"
} as const;
export type RepaymentSource = keyof typeof REPAYMENT_SOURCE_LABELS;

/** Default owner limit: advances (including what is still owed) up to this share of monthly salary. */
export const DEFAULT_ADVANCE_LIMIT_PERCENT = 50;

/** Share of gross pay that all deductions together may take (except on a final payslip). */
export const MAX_DEDUCTION_SHARE = 0.5;
export const ADVANCE_LINE_ID = "advance";

export type SalaryAdvance = {
  id: string;
  staff_id: string;
  requested_fils: number;
  amount_fils: number | null;
  reason: string | null;
  status: AdvanceStatus;
  requested_via: "staff_link" | "owner";
  decided_at: string | null;
  decision_note: string | null;
  payment_method: AdvancePaymentMethod | null;
  paid_on: string | null;
  shift_paid_out_id: string | null;
  created_at: string;
};

export type AdvanceRepayment = {
  id: string;
  staff_id: string;
  amount_fils: number;
  source: RepaymentSource;
  run_id: string | null;
  note: string | null;
  recorded_at: string;
};

/** "1,250.50" -> 125050 fils; null when not a positive amount with at most 2 decimals. */
export function parseAdvanceAmount(raw: string, maxFils = 100_000_000): number | null {
  const value = raw.trim().replace(/,/g, "");
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(value)) return null;
  const fils = Math.round(Number(value) * 100);
  return fils > 0 && fils <= maxFils ? fils : null;
}

/** Given, repaid and outstanding per staff member. `upTo` limits advances to those given on or before a date. */
export function advanceBalances(
  advances: ReadonlyArray<Pick<SalaryAdvance, "staff_id" | "status" | "amount_fils" | "paid_on">>,
  repayments: ReadonlyArray<Pick<AdvanceRepayment, "staff_id" | "amount_fils">>,
  upTo?: string
): Map<string, { givenFils: number; repaidFils: number; outstandingFils: number }> {
  const result = new Map<string, { givenFils: number; repaidFils: number; outstandingFils: number }>();
  const entry = (staffId: string) => {
    let value = result.get(staffId);
    if (!value) {
      value = { givenFils: 0, repaidFils: 0, outstandingFils: 0 };
      result.set(staffId, value);
    }
    return value;
  };
  for (const advance of advances) {
    if (advance.status !== "paid" || !advance.amount_fils || !advance.paid_on) continue;
    if (upTo && advance.paid_on > upTo) continue;
    entry(advance.staff_id).givenFils += Number(advance.amount_fils);
  }
  for (const repayment of repayments) entry(repayment.staff_id).repaidFils += Number(repayment.amount_fils);
  for (const value of result.values()) value.outstandingFils = Math.max(0, value.givenFils - value.repaidFils);
  return result;
}

/**
 * How much of an outstanding advance to deduct on a payslip with these
 * totals: all of it if it fits, otherwise up to the deduction limit (or, on a
 * final payslip, up to the remaining pay).
 */
export function advanceDeductionFils(input: {
  outstandingFils: number;
  grossFils: number;
  deductionsFils: number;
  finalPayslip: boolean;
}): number {
  const outstanding = Math.max(0, Math.round(input.outstandingFils));
  if (outstanding === 0) return 0;
  const net = Math.max(0, input.grossFils - input.deductionsFils);
  const room = input.finalPayslip
    ? net
    : Math.min(net, Math.max(0, Math.floor(input.grossFils * MAX_DEDUCTION_SHARE) - input.deductionsFils));
  return Math.min(outstanding, room);
}

/** Alert to the owner's numbers/group. The link needs a staff-manager login; it never decides anything by itself. */
export function advanceRequestAlert(input: { staffName: string; restaurantName: string; appUrl: string }): string {
  const link = `${input.appUrl.replace(/\/+$/, "")}/admin/staff/advances`;
  return `💵 ${input.restaurantName}: ${input.staffName} asked for a salary advance. Review it in Staff → Advances: ${link}`;
}

export function advanceDecisionMessage(input: {
  staffName: string;
  restaurantName: string;
  approved: boolean;
  amount: string;
  note: string | null;
}): string {
  const firstName = input.staffName.trim().split(/\s+/)[0] || input.staffName;
  const lines = input.approved
    ? [
        `Hi ${firstName}, your salary advance of ${input.amount} from ${input.restaurantName} is approved.`,
        "It will be deducted from your next salary."
      ]
    : [`Hi ${firstName}, your salary advance request to ${input.restaurantName} was not approved.`];
  if (input.note) lines.push(`Note: ${input.note}`);
  return lines.join("\n");
}

/**
 * How much more someone can take as an advance under the owner's limit:
 * percent of monthly salary, less what they still owe and what is approved
 * but not given yet. Null when there is no limit.
 */
export function advanceRoomFils(input: {
  limitPercent: number | null;
  monthlySalaryFils: number | null;
  owedFils: number;
  approvedNotGivenFils: number;
}): { limitFils: number; availableFils: number } | null {
  if (input.limitPercent === null) return null;
  const limitFils = Math.floor(Math.max(0, input.monthlySalaryFils ?? 0) * (input.limitPercent / 100));
  return { limitFils, availableFils: Math.max(0, limitFils - input.owedFils - input.approvedNotGivenFils) };
}

/** "" = no limit; otherwise a whole percent from 5 to 100. */
export function parseAdvanceLimit(raw: string): { ok: true; value: number | null } | { ok: false; error: string } {
  const value = raw.trim().replace(/%$/, "");
  if (!value) return { ok: true, value: null };
  if (!/^\d{1,3}$/.test(value) || Number(value) < 5 || Number(value) > 100) {
    return { ok: false, error: "Enter a limit from 5% to 100%, or leave it empty for no limit." };
  }
  return { ok: true, value: Number(value) };
}
