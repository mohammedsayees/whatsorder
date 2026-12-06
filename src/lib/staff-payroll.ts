// Simple monthly payroll (staff/admin path, owner-only). Pure helpers shared
// by the payroll pages, the staff payslip page and tests. Money is handled in
// fils (1/100 of the currency unit) to avoid rounding drift.
//
// Rules (kept deliberately simple; the owner can add or remove lines by hand):
//   * Monthly pay: each salary part is pro-rated by calendar days employed in
//     the month (joining or leaving mid-month). Day rate = monthly gross ÷
//     days in the month.
//   * Unpaid leave: deducted at the day rate.
//   * Sick leave, by days already used this calendar year: the first 15 days
//     are full pay, the next 30 half pay (half a day's pay deducted), then
//     unpaid (a full day deducted).
//   * Daily pay: days with a completed attendance record × day rate.
//   * Hourly pay: completed attendance hours × hourly rate.
//   * Allowances are monthly amounts for every pay basis, pro-rated by days
//     employed.

import { daysUntil } from "@/lib/staff";
import type { PayBasis, StaffCompensation } from "@/lib/staff";
import type { LeaveRequest } from "@/lib/staff-leave";
import { SICK_FULL_PAY_DAYS, SICK_HALF_PAY_DAYS, calendarDays } from "@/lib/staff-leave";
import { addDays } from "@/lib/staff-roster";

export type PayrollStatus = "draft" | "finalized" | "paid";

export const PAYROLL_STATUS_LABELS: Record<PayrollStatus, string> = {
  draft: "Draft",
  finalized: "Finalised",
  paid: "Paid"
};

export type PayslipLine = {
  id: string;
  label: string;
  amount_fils: number;
  type: "earning" | "deduction";
  source: "auto" | "manual";
};

export type PayslipDetails = {
  daysInMonth: number;
  employedFrom: string;
  employedTo: string;
  employedDays: number;
  dailyRateFils: number | null;
  unpaidLeaveDays: number;
  sickFullPayDays: number;
  sickHalfPayDays: number;
  sickUnpaidDays: number;
  daysWorked: number | null;
  workedMinutes: number | null;
  /** Attendance still open (not clocked out) in the month, not counted. */
  openSessions: number;
};

export type PayrollMonth = { key: string; start: string; end: string; days: number };

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December"
];

/** "2026-11" → the month's first and last day; null for anything else. */
export function parsePayrollMonth(value: string | null | undefined): PayrollMonth | null {
  const match = /^(\d{4})-(\d{2})$/.exec(value ?? "");
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (year < 2000 || year > 2100 || month < 1 || month > 12) return null;
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const key = `${match[1]}-${match[2]}`;
  return { key, start: `${key}-01`, end: `${key}-${String(days).padStart(2, "0")}`, days };
}

export function monthKeyOf(date: string): string {
  return date.slice(0, 7);
}

export function shiftMonth(key: string, delta: number): string {
  const [year, month] = key.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1 + delta, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function monthLabel(key: string): string {
  const [year, month] = key.split("-").map(Number);
  return `${MONTH_NAMES[month - 1]} ${year}`;
}

export function toFils(amount: number): number {
  return Math.round(Number(amount) * 100);
}

export function fromFils(fils: number): number {
  return fils / 100;
}

const roundHalf = (value: number) => Math.round(value * 2) / 2;

/** The part of a leave request's counted days that falls inside [from, to]. */
export function leaveDaysInRange(
  request: Pick<LeaveRequest, "start_date" | "end_date" | "days">,
  from: string,
  to: string
): number {
  const first = request.start_date > from ? request.start_date : from;
  const last = request.end_date < to ? request.end_date : to;
  if (first > last) return 0;
  const span = calendarDays(request.start_date, request.end_date);
  const inside = calendarDays(first, last);
  if (inside === span) return Number(request.days);
  return roundHalf((Number(request.days) * inside) / span);
}

function sumLeave(
  requests: ReadonlyArray<Pick<LeaveRequest, "leave_type" | "status" | "start_date" | "end_date" | "days">>,
  type: LeaveRequest["leave_type"],
  from: string,
  to: string
) {
  if (from > to) return 0;
  return requests
    .filter((request) => request.status === "approved" && request.leave_type === type)
    .reduce((sum, request) => sum + leaveDaysInRange(request, from, to), 0);
}

/** Split this month's sick days into pay bands, given days used earlier in the year. */
export function sickBandsForMonth(usedBefore: number, thisMonth: number) {
  const fullLeft = Math.max(0, SICK_FULL_PAY_DAYS - usedBefore);
  const full = Math.min(thisMonth, fullLeft);
  const afterFull = thisMonth - full;
  const halfUsed = Math.max(0, usedBefore - SICK_FULL_PAY_DAYS);
  const half = Math.min(afterFull, Math.max(0, SICK_HALF_PAY_DAYS - halfUsed));
  return { full, half, unpaid: afterFull - half };
}

export function payslipTotals(lines: ReadonlyArray<Pick<PayslipLine, "amount_fils" | "type">>) {
  const gross = lines.filter((line) => line.type === "earning").reduce((sum, line) => sum + line.amount_fils, 0);
  const deductions = lines.filter((line) => line.type === "deduction").reduce((sum, line) => sum + line.amount_fils, 0);
  return { grossFils: gross, deductionsFils: deductions, netFils: gross - deductions };
}

export type PayslipCalculation = {
  lines: PayslipLine[];
  details: PayslipDetails;
  grossFils: number;
  deductionsFils: number;
  netFils: number;
};

/**
 * One person's payslip for the month, or null when they weren't employed in
 * it. `manualLines` (the owner's additions/deductions) are kept as given.
 */
export function calculatePayslip(input: {
  month: PayrollMonth;
  member: { joining_date: string; leaving_date: string | null };
  compensation: Pick<
    StaffCompensation,
    "pay_basis" | "basic_amount" | "housing_allowance" | "transport_allowance" | "other_allowance"
  >;
  /** This person's approved and other leave (the whole year, for sick bands). */
  leave: ReadonlyArray<Pick<LeaveRequest, "leave_type" | "status" | "start_date" | "end_date" | "days">>;
  /** This person's attendance with work_date in the month. */
  sessions: ReadonlyArray<{ work_date: string; clock_in_at: string; clock_out_at: string | null }>;
  manualLines?: ReadonlyArray<PayslipLine>;
}): PayslipCalculation | null {
  const { month, member, compensation } = input;
  const from = member.joining_date > month.start ? member.joining_date : month.start;
  const to = member.leaving_date && member.leaving_date < month.end ? member.leaving_date : month.end;
  if (from > to) return null;
  const employedDays = calendarDays(from, to);
  const prorate = (fils: number) => Math.round((fils * employedDays) / month.days);
  const basis: PayBasis = compensation.pay_basis;

  const auto: PayslipLine[] = [];
  const earning = (id: string, label: string, amount: number) => {
    if (amount > 0) auto.push({ id, label, amount_fils: amount, type: "earning", source: "auto" });
  };
  const deduction = (id: string, label: string, amount: number) => {
    if (amount > 0) auto.push({ id, label, amount_fils: amount, type: "deduction", source: "auto" });
  };

  const basicFils = toFils(compensation.basic_amount);
  const allowances: Array<[string, string, number]> = [
    ["housing", "Housing allowance", toFils(compensation.housing_allowance)],
    ["transport", "Transport allowance", toFils(compensation.transport_allowance)],
    ["other", "Other allowance", toFils(compensation.other_allowance)]
  ];

  const closed = input.sessions.filter(
    (session) => session.clock_out_at && session.work_date >= from && session.work_date <= to
  );
  const openSessions = input.sessions.filter((session) => !session.clock_out_at).length;

  let dailyRateFils: number | null = null;
  let daysWorked: number | null = null;
  let workedMinutes: number | null = null;
  const partMonth = employedDays < month.days ? ` (${employedDays} of ${month.days} days)` : "";

  if (basis === "monthly") {
    earning("basic", `Basic salary${partMonth}`, prorate(basicFils));
  } else if (basis === "daily") {
    daysWorked = new Set(closed.map((session) => session.work_date)).size;
    earning("basic", `Days worked (${daysWorked} × ${(basicFils / 100).toFixed(2)})`, daysWorked * basicFils);
  } else {
    workedMinutes = closed.reduce(
      (sum, session) =>
        sum + Math.max(0, Math.round((Date.parse(session.clock_out_at as string) - Date.parse(session.clock_in_at)) / 60_000)),
      0
    );
    const hours = Math.round((workedMinutes / 60) * 100) / 100;
    earning("basic", `Hours worked (${hours} × ${(basicFils / 100).toFixed(2)})`, Math.round((basicFils * workedMinutes) / 60));
  }
  for (const [id, label, fils] of allowances) earning(id, `${label}${partMonth}`, prorate(fils));

  // Leave deductions only apply to monthly pay: daily and hourly staff are
  // paid for the days and hours they actually worked.
  const yearStart = `${month.start.slice(0, 4)}-01-01`;
  const unpaidLeaveDays = basis === "monthly" ? sumLeave(input.leave, "unpaid", from, to) : 0;
  const sickBefore = sumLeave(input.leave, "sick", yearStart, addDays(from, -1));
  const sickThisMonth = sumLeave(input.leave, "sick", from, to);
  const bands = sickBandsForMonth(sickBefore, sickThisMonth);

  if (basis === "monthly") {
    const grossMonthlyFils = basicFils + allowances.reduce((sum, [, , fils]) => sum + fils, 0);
    dailyRateFils = Math.round(grossMonthlyFils / month.days);
    deduction("unpaid_leave", `Unpaid leave (${unpaidLeaveDays} day${unpaidLeaveDays === 1 ? "" : "s"})`, Math.round(dailyRateFils * unpaidLeaveDays));
    deduction("sick_half", `Sick leave at half pay (${bands.half} day${bands.half === 1 ? "" : "s"})`, Math.round((dailyRateFils * bands.half) / 2));
    deduction("sick_unpaid", `Unpaid sick leave (${bands.unpaid} day${bands.unpaid === 1 ? "" : "s"})`, Math.round(dailyRateFils * bands.unpaid));
  }

  // Calculated deductions never take pay below zero.
  const autoGross = auto.filter((line) => line.type === "earning").reduce((sum, line) => sum + line.amount_fils, 0);
  let room = autoGross;
  for (const line of auto) {
    if (line.type !== "deduction") continue;
    line.amount_fils = Math.min(line.amount_fils, room);
    room -= line.amount_fils;
  }

  const lines = [...auto.filter((line) => line.amount_fils > 0), ...(input.manualLines ?? [])];
  return {
    lines,
    details: {
      daysInMonth: month.days,
      employedFrom: from,
      employedTo: to,
      employedDays,
      dailyRateFils,
      unpaidLeaveDays,
      sickFullPayDays: bands.full,
      sickHalfPayDays: bands.half,
      sickUnpaidDays: bands.unpaid,
      daysWorked,
      workedMinutes,
      openSessions
    },
    ...payslipTotals(lines)
  };
}

/** Months a payroll can be prepared for: not after the current month. */
export function canPrepareMonth(month: PayrollMonth, today: string): boolean {
  return month.start <= today;
}

/** Whether the month has fully ended (payroll for a running month is allowed but flagged). */
export function monthEnded(month: PayrollMonth, today: string): boolean {
  return daysUntil(month.end, today) < 0;
}

export function payslipReadyMessage(input: { staffName: string; restaurantName: string; monthKey: string }): string {
  const firstName = input.staffName.trim().split(/\s+/)[0] || input.staffName;
  return [
    `Hi ${firstName}, your payslip for ${monthLabel(input.monthKey)} from ${input.restaurantName} is ready.`,
    "Open your staff page to see it."
  ].join("\n");
}
