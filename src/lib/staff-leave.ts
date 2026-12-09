// Staff leave (staff/admin path). Pure helpers shared by the staff page, the
// dashboard and tests. Dates are local restaurant dates (YYYY-MM-DD),
// inclusive.
//
// Annual leave is not earned automatically: each person's annual leave is the
// days the owner gives them (staff_leave_adjustments, owner-only), minus the
// approved annual leave they take. Sick leave is unpaid (deducted in payroll
// like unpaid leave).

import { daysUntil, parseDateKey } from "@/lib/staff";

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

export function calendarDays(start: string, end: string): number {
  return daysUntil(end, start) + 1;
}

export type AnnualBalance = {
  /** Days the owner has given (net of any removed). */
  given: number;
  /** Approved annual leave that has started. */
  taken: number;
  /** Approved annual leave still in the future. */
  booked: number;
  /** Annual leave waiting for approval. */
  pending: number;
  balance: number;
};

export function annualBalance(input: {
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
  const given = input.adjustments.reduce((sum, adjustment) => sum + Number(adjustment.days), 0);
  return {
    given: round(given),
    taken: round(taken),
    booked: round(booked),
    pending: round(pending),
    balance: round(given - taken - booked)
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

function reviewLink(appUrl: string, path: string): string {
  return `${appUrl.replace(/\/+$/, "")}${path}`;
}

/** Alert to the owner's numbers/group. Leaves out the reason (it can be medical). */
export function leaveRequestAlert(input: {
  staffName: string;
  restaurantName: string;
  leaveType: LeaveType;
  days: number;
  startLabel: string;
  endLabel: string;
  /** Public app origin; the link opens the dashboard page, which still needs a staff-manager login. */
  appUrl: string;
}): string {
  const range = input.startLabel === input.endLabel ? input.startLabel : `${input.startLabel} – ${input.endLabel}`;
  return `🏖️ ${input.restaurantName}: ${input.staffName} asked for ${formatDays(input.days)} of ${LEAVE_TYPE_LABELS[
    input.leaveType
  ].toLowerCase()} (${range}). Review it in Staff → Leave: ${reviewLink(input.appUrl, "/admin/staff/leave")}`;
}
