// Staff leave (staff/admin path). Pure helpers shared by the staff page, the
// dashboard and tests. Dates are local restaurant dates (YYYY-MM-DD),
// inclusive.
//
// Balances are ESTIMATES based on a common reading of the UAE labour law
// (Federal Decree-Law 33/2021): no annual leave before 6 months of service,
// then 2 days per completed month up to a year, then 30 days a year. Carry-
// forward limits and part-time pro-rating are not applied; owners correct the
// balance with adjustments. Sick leave bands: 15 days full pay, 30 half pay,
// 45 unpaid per year.

import { daysUntil, parseDateKey, serviceLength } from "@/lib/staff";

export const LEAVE_TYPES = [
  "annual",
  "sick",
  "unpaid",
  "emergency",
  "maternity",
  "parental",
  "hajj",
  "other"
] as const;
export type LeaveType = (typeof LEAVE_TYPES)[number];

export const LEAVE_TYPE_LABELS: Record<LeaveType, string> = {
  annual: "Annual leave",
  sick: "Sick leave",
  unpaid: "Unpaid leave",
  emergency: "Emergency / compassionate",
  maternity: "Maternity leave",
  parental: "Parental leave",
  hajj: "Hajj leave",
  other: "Other leave"
};

export type LeaveStatus = "pending" | "approved" | "rejected" | "cancelled";

export const LEAVE_STATUS_LABELS: Record<LeaveStatus, string> = {
  pending: "Waiting for approval",
  approved: "Approved",
  rejected: "Not approved",
  cancelled: "Cancelled"
};

export type LeaveRequest = {
  id: string;
  staff_id: string;
  leave_type: LeaveType;
  start_date: string;
  end_date: string;
  days: number;
  reason: string | null;
  status: LeaveStatus;
  requested_via: "staff_link" | "manager";
  decided_at: string | null;
  decision_note: string | null;
  created_at: string;
};

export type LeaveAdjustment = { staff_id: string; days: number };

/** Longest single leave request. */
export const MAX_LEAVE_DAYS = 366;
/** Staff can ask for leave that started up to this many days ago (e.g. sick leave). */
export const STAFF_BACKDATE_DAYS = 30;

export const SICK_FULL_PAY_DAYS = 15;
export const SICK_HALF_PAY_DAYS = 30;
export const SICK_UNPAID_DAYS = 45;

export function calendarDays(start: string, end: string): number {
  return daysUntil(end, start) + 1;
}

/** Leave days estimated as earned from joining until `today`. */
export function annualLeaveAccrued(joiningDate: string, today: string): number {
  if (daysUntil(joiningDate, today) > 0) return 0;
  const { years, months } = serviceLength(joiningDate, today);
  const total = years * 12 + months;
  if (total < 6) return 0;
  if (total < 12) return total * 2;
  // First year: 24 days (2 per month); after that 30 a year, earned monthly.
  return Math.floor((24 + (total - 12) * 2.5) * 10) / 10;
}

export type AnnualBalance = {
  accrued: number;
  adjustments: number;
  /** Approved annual leave that has started. */
  taken: number;
  /** Approved annual leave still in the future. */
  booked: number;
  /** Annual leave waiting for approval. */
  pending: number;
  balance: number;
};

export function annualBalance(input: {
  joiningDate: string;
  today: string;
  requests: ReadonlyArray<Pick<LeaveRequest, "leave_type" | "status" | "start_date" | "days">>;
  adjustments: ReadonlyArray<Pick<LeaveAdjustment, "days">>;
}): AnnualBalance {
  const round = (value: number) => Math.round(value * 10) / 10;
  const annual = input.requests.filter((request) => request.leave_type === "annual");
  const approved = annual.filter((request) => request.status === "approved");
  const taken = approved
    .filter((request) => request.start_date <= input.today)
    .reduce((sum, request) => sum + Number(request.days), 0);
  const booked = approved
    .filter((request) => request.start_date > input.today)
    .reduce((sum, request) => sum + Number(request.days), 0);
  const pending = annual
    .filter((request) => request.status === "pending")
    .reduce((sum, request) => sum + Number(request.days), 0);
  const adjustments = input.adjustments.reduce((sum, adjustment) => sum + Number(adjustment.days), 0);
  const accrued = annualLeaveAccrued(input.joiningDate, input.today);
  return {
    accrued: round(accrued),
    adjustments: round(adjustments),
    taken: round(taken),
    booked: round(booked),
    pending: round(pending),
    balance: round(accrued + adjustments - taken - booked)
  };
}

/** Approved sick days whose leave starts in the given calendar year. */
export function sickDaysInYear(
  requests: ReadonlyArray<Pick<LeaveRequest, "leave_type" | "status" | "start_date" | "days">>,
  year: number
): number {
  return requests
    .filter(
      (request) =>
        request.leave_type === "sick" && request.status === "approved" && request.start_date.startsWith(`${year}-`)
    )
    .reduce((sum, request) => sum + Number(request.days), 0);
}

/** How used sick days fall into the full-pay, half-pay and unpaid bands. */
export function sickPayBands(usedDays: number) {
  const full = Math.min(usedDays, SICK_FULL_PAY_DAYS);
  const half = Math.min(Math.max(usedDays - SICK_FULL_PAY_DAYS, 0), SICK_HALF_PAY_DAYS);
  const unpaid = Math.max(usedDays - SICK_FULL_PAY_DAYS - SICK_HALF_PAY_DAYS, 0);
  return {
    full,
    half,
    unpaid,
    fullRemaining: SICK_FULL_PAY_DAYS - full,
    overLimit: unpaid > SICK_UNPAID_DAYS
  };
}

export function dateRangesOverlap(
  a: { start_date: string; end_date: string },
  b: { start_date: string; end_date: string }
): boolean {
  return a.start_date <= b.end_date && b.start_date <= a.end_date;
}

/** Pending or approved requests block an overlapping new request. */
export function blocksNewRequest(request: Pick<LeaveRequest, "status">): boolean {
  return request.status === "pending" || request.status === "approved";
}

export type LeaveInput = { leaveType: LeaveType; start: string; end: string; reason: string | null; days: number };

export function validateLeaveRequest(
  raw: { leaveType: string; start: string; end: string; reason: string; days?: string },
  context: {
    today: string;
    joiningDate: string;
    leavingDate: string | null;
    /** Staff may only backdate a little; managers can record any date. */
    byStaff: boolean;
  }
): { ok: true; value: LeaveInput } | { ok: false; error: string } {
  if (!(LEAVE_TYPES as ReadonlyArray<string>).includes(raw.leaveType)) {
    return { ok: false, error: "Choose the type of leave." };
  }
  const start = parseDateKey(raw.start);
  const end = parseDateKey(raw.end || raw.start);
  if (!start || !end) return { ok: false, error: "Choose the first and last day of leave." };
  if (end < start) return { ok: false, error: "The last day can't be before the first day." };
  const span = calendarDays(start, end);
  if (span > MAX_LEAVE_DAYS) return { ok: false, error: "Leave can't be longer than a year." };
  if (start < context.joiningDate) return { ok: false, error: "Leave can't start before the joining date." };
  if (context.leavingDate && end > context.leavingDate) {
    return { ok: false, error: "Leave can't go past the last working day." };
  }
  if (context.byStaff && daysUntil(start, context.today) < -STAFF_BACKDATE_DAYS) {
    return { ok: false, error: `Leave can only be requested up to ${STAFF_BACKDATE_DAYS} days back.` };
  }

  let days = span;
  const daysRaw = (raw.days ?? "").trim();
  if (daysRaw) {
    const parsed = Number(daysRaw);
    if (!Number.isFinite(parsed) || parsed <= 0 || parsed > span || Math.round(parsed * 2) !== parsed * 2) {
      return { ok: false, error: `Days counted must be between 0.5 and ${span}, in half days.` };
    }
    days = parsed;
  }

  const reason = raw.reason.trim().slice(0, 500);
  return { ok: true, value: { leaveType: raw.leaveType as LeaveType, start, end, reason: reason || null, days } };
}

/** For each staff member, the leave type on each date of approved leave in the range. */
export function approvedLeaveByDate(
  requests: ReadonlyArray<Pick<LeaveRequest, "staff_id" | "status" | "leave_type" | "start_date" | "end_date">>,
  from: string,
  to: string
): Map<string, Map<string, LeaveType>> {
  const result = new Map<string, Map<string, LeaveType>>();
  for (const request of requests) {
    if (request.status !== "approved") continue;
    const first = request.start_date > from ? request.start_date : from;
    const last = request.end_date < to ? request.end_date : to;
    if (first > last) continue;
    const dates = result.get(request.staff_id) ?? new Map<string, LeaveType>();
    for (let offset = 0; offset < calendarDays(first, last); offset += 1) {
      const [y, m, d] = first.split("-").map(Number);
      dates.set(new Date(Date.UTC(y, m - 1, d + offset)).toISOString().slice(0, 10), request.leave_type);
    }
    result.set(request.staff_id, dates);
  }
  return result;
}

export function formatDays(days: number): string {
  const value = Number(days);
  return `${Number.isInteger(value) ? value : value.toFixed(1)} day${value === 1 ? "" : "s"}`;
}

export function leaveDecisionMessage(input: {
  staffName: string;
  restaurantName: string;
  leaveType: LeaveType;
  startLabel: string;
  endLabel: string;
  approved: boolean;
  note: string | null;
}): string {
  const firstName = input.staffName.trim().split(/\s+/)[0] || input.staffName;
  const range = input.startLabel === input.endLabel ? input.startLabel : `${input.startLabel} – ${input.endLabel}`;
  return [
    `Hi ${firstName}, your ${LEAVE_TYPE_LABELS[input.leaveType].toLowerCase()} request at ${input.restaurantName} for ${range} was ${
      input.approved ? "approved ✅" : "not approved"
    }.`,
    input.note ? `Note: ${input.note}` : null,
    "Details are on your staff page."
  ]
    .filter(Boolean)
    .join("\n");
}
