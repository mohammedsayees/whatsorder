// Late arrivals (staff/admin path). Pure helpers: when a clock-in is late,
// the messages for the staff member and the manager, and the owner's payroll
// deduction rule.
//
// A clock-in is compared with the person's FIRST rostered shift of that local
// date (the same rule as the attendance page). Later clock-ins that day (after
// a break, or for a second shift) are never counted as late.

import { localToIso } from "@/lib/staff-attendance";
import type { RosterEntry } from "@/lib/staff-roster";
import { shiftSpan } from "@/lib/staff-roster";

export const GROUP_JID_PATTERN = /^\d{5,30}(-\d{1,20})?@g\.us$/;

export type LateRules = {
  alertPhones: string[];
  /** A WhatsApp group (the restaurant's linked number is in it) that also gets alerts. */
  dailySummaryEnabled?: boolean;
  alertGroupJid: string | null;
  alertGroupName: string | null;
  /** Alert when someone's shift started `noShowMinutes` ago and they haven't clocked in. */
  noShowEnabled: boolean;
  noShowMinutes: number;
  /** Post every staff clock-in and clock-out to the alert group (group only). */
  punchAlertsEnabled: boolean;
  /** Tell the manager when someone is more than this many minutes late. */
  alertMinutes: number;
  deductionEnabled: boolean;
  /** A late arrival counts towards the deduction when more than this many minutes late. */
  deductionAfterMinutes: number;
  /** How many such late arrivals in a month trigger a deduction. */
  deductionCount: number;
  /** Days of pay deducted each time (0.5 = half a day). */
  deductionDays: number;
  /** Deduct again for every further `deductionCount` late arrivals in the month. */
  deductionRepeats: boolean;
};

export const DEFAULT_LATE_RULES: LateRules = {
  alertPhones: [],
  alertGroupJid: null,
  alertGroupName: null,
  noShowEnabled: true,
  noShowMinutes: 15,
  punchAlertsEnabled: false,
  alertMinutes: 5,
  deductionEnabled: false,
  deductionAfterMinutes: 15,
  deductionCount: 3,
  deductionDays: 0.5,
  deductionRepeats: true
};

export const MAX_ALERT_PHONES = 3;

/** Whether alerts have anywhere to go. */
export function hasAlertTargets(rules: Pick<LateRules, "alertPhones" | "alertGroupJid">): boolean {
  return rules.alertPhones.length > 0 || Boolean(rules.alertGroupJid);
}

type ShiftEntry = Pick<RosterEntry, "entry_kind" | "start_time" | "end_time">;

/** Start of the first rostered shift on a local date, as an ISO instant. */
export function firstShiftStartIso(date: string, entries: ReadonlyArray<ShiftEntry>, utcOffset: string): string | null {
  const starts = entries
    .filter((entry) => entry.entry_kind === "shift" && entry.start_time && entry.end_time)
    .filter((entry) => shiftSpan(entry.start_time as string, entry.end_time as string))
    .map((entry) => localToIso(date, (entry.start_time as string).slice(0, 5), utcOffset))
    .filter((iso): iso is string => Boolean(iso))
    .sort();
  return starts[0] ?? null;
}

/** The first rostered shift on a local date: start and end as ISO instants. */
export function firstShiftWindow(
  date: string,
  entries: ReadonlyArray<ShiftEntry>,
  utcOffset: string
): { startIso: string; endIso: string } | null {
  const windows = entries
    .filter((entry) => entry.entry_kind === "shift" && entry.start_time && entry.end_time)
    .map((entry) => ({ entry, span: shiftSpan(entry.start_time as string, entry.end_time as string) }))
    .map(({ span }) => {
      if (!span) return null;
      const midnight = localToIso(date, "00:00", utcOffset);
      if (!midnight) return null;
      const base = Date.parse(midnight);
      return {
        startIso: new Date(base + span.start * 60_000).toISOString(),
        endIso: new Date(base + span.end * 60_000).toISOString()
      };
    })
    .filter((window): window is { startIso: string; endIso: string } => Boolean(window))
    .sort((a, b) => a.startIso.localeCompare(b.startIso));
  return windows[0] ?? null;
}

/**
 * People whose first shift today started at least `minutes` ago (and hasn't
 * ended) with no clock-in today. Callers pass only staff employed today and
 * not on leave.
 */
export function findNoShows(input: {
  date: string;
  nowIso: string;
  utcOffset: string;
  minutes: number;
  staffIds: ReadonlyArray<string>;
  entries: ReadonlyArray<ShiftEntry & { staff_id: string }>;
  clockedInStaffIds: ReadonlySet<string>;
}): Array<{ staffId: string; shiftStartIso: string }> {
  const now = Date.parse(input.nowIso);
  const result: Array<{ staffId: string; shiftStartIso: string }> = [];
  for (const staffId of input.staffIds) {
    if (input.clockedInStaffIds.has(staffId)) continue;
    const window = firstShiftWindow(
      input.date,
      input.entries.filter((entry) => entry.staff_id === staffId),
      input.utcOffset
    );
    if (!window) continue;
    const due = Date.parse(window.startIso) + input.minutes * 60_000;
    if (now >= due && now < Date.parse(window.endIso)) result.push({ staffId, shiftStartIso: window.startIso });
  }
  return result;
}

export function noShowAlertMessage(input: {
  restaurantName: string;
  people: ReadonlyArray<{ name: string; shiftStart: string; minutesAgo: number }>;
}): string {
  if (input.people.length === 1) {
    const [person] = input.people;
    return `🚫 ${input.restaurantName}: ${person.name} hasn't clocked in. Shift started ${person.shiftStart} (${person.minutesAgo} min ago).`;
  }
  return [
    `🚫 ${input.restaurantName}: not clocked in yet`,
    ...input.people.map((person) => `• ${person.name} (shift started ${person.shiftStart})`)
  ].join("\n");
}

/** Whole minutes between the first shift's start and a clock-in (0 if on time or early). */
export function lateMinutesAt(shiftStartIso: string, clockInIso: string): number {
  return Math.max(0, Math.floor((Date.parse(clockInIso) - Date.parse(shiftStartIso)) / 60_000));
}

/** Days of pay to deduct for the month's qualifying late arrivals. */
export function latePenaltyDays(lateArrivals: number, rules: LateRules): number {
  if (!rules.deductionEnabled || rules.deductionCount < 1 || lateArrivals < rules.deductionCount) return 0;
  const times = rules.deductionRepeats ? Math.floor(lateArrivals / rules.deductionCount) : 1;
  return times * rules.deductionDays;
}

export function describeDeductionRule(rules: LateRules): string {
  const days = rules.deductionDays === 0.5 ? "half a day's pay" : `${rules.deductionDays} day${rules.deductionDays === 1 ? "" : "s"}' pay`;
  const base = `${days} when someone is more than ${rules.deductionAfterMinutes} minutes late ${rules.deductionCount} time${
    rules.deductionCount === 1 ? "" : "s"
  } in a month`;
  return rules.deductionRepeats ? `${base}, and again for every further ${rules.deductionCount}` : `${base} (once a month at most)`;
}

/** Shown to the staff member after a late clock-in. */
export function lateWarningText(input: { lateMinutes: number; shiftStart: string; rules: LateRules }): string {
  const parts = [`You're ${input.lateMinutes} minutes late. Your shift started at ${input.shiftStart}.`];
  if (input.rules.deductionEnabled && input.lateMinutes > input.rules.deductionAfterMinutes) {
    parts.push(
      `Being more than ${input.rules.deductionAfterMinutes} minutes late ${input.rules.deductionCount} times in a month means a pay deduction.`
    );
  }
  return parts.join(" ");
}

export function lateAlertMessage(input: {
  staffName: string;
  restaurantName: string;
  lateMinutes: number;
  clockIn: string;
  shiftStart: string;
}): string {
  return `⏰ ${input.restaurantName}: ${input.staffName} clocked in ${input.lateMinutes} min late at ${input.clockIn} (shift started ${input.shiftStart}).`;
}

/** Validate the owner's late rules from the form. */
export function parseLateRules(
  raw: {
    phones: string[];
    groupJid: string;
    groupName: string;
    noShowEnabled: boolean;
    noShowMinutes: string;
    punchAlertsEnabled?: boolean;
    alertMinutes: string;
    deductionEnabled: boolean;
    deductionAfterMinutes: string;
    deductionCount: string;
    deductionDays: string;
    deductionRepeats: boolean;
  },
  normalizePhone: (value: string) => string
): { ok: true; value: LateRules } | { ok: false; error: string } {
  const phones: string[] = [];
  for (const entry of raw.phones.map((value) => value.trim()).filter(Boolean)) {
    const normalized = normalizePhone(entry);
    if (!/^\d{8,15}$/.test(normalized)) return { ok: false, error: `“${entry}” isn't a valid WhatsApp number.` };
    if (!phones.includes(normalized)) phones.push(normalized);
  }
  if (phones.length > MAX_ALERT_PHONES) return { ok: false, error: `Add at most ${MAX_ALERT_PHONES} numbers.` };

  const int = (value: string, min: number, max: number) => {
    const parsed = Number(value);
    return Number.isInteger(parsed) && parsed >= min && parsed <= max ? parsed : null;
  };
  const groupJid = raw.groupJid.trim();
  if (groupJid && !GROUP_JID_PATTERN.test(groupJid)) return { ok: false, error: "Choose the WhatsApp group again." };
  const noShowMinutes = int(raw.noShowMinutes, 5, 240);
  if (noShowMinutes === null) return { ok: false, error: "Not clocked in after: enter 5 to 240 minutes." };
  const alertMinutes = int(raw.alertMinutes, 1, 240);
  if (alertMinutes === null) return { ok: false, error: "Alert after: enter 1 to 240 minutes." };
  const deductionAfterMinutes = int(raw.deductionAfterMinutes, 5, 240);
  if (deductionAfterMinutes === null) return { ok: false, error: "Late by more than: enter 5 to 240 minutes." };
  const deductionCount = int(raw.deductionCount, 1, 31);
  if (deductionCount === null) return { ok: false, error: "Times a month: enter 1 to 31." };
  const deductionDays = Number(raw.deductionDays);
  if (!Number.isFinite(deductionDays) || deductionDays < 0.5 || deductionDays > 5 || Math.round(deductionDays * 2) !== deductionDays * 2) {
    return { ok: false, error: "Deduction: choose between half a day and 5 days, in half days." };
  }
  return {
    ok: true,
    value: {
      alertPhones: phones,
      alertGroupJid: groupJid || null,
      alertGroupName: groupJid ? raw.groupName.trim().slice(0, 100) || "WhatsApp group" : null,
      noShowEnabled: raw.noShowEnabled,
      noShowMinutes,
      punchAlertsEnabled: Boolean(raw.punchAlertsEnabled && groupJid),
      alertMinutes,
      deductionEnabled: raw.deductionEnabled,
      deductionAfterMinutes,
      deductionCount,
      deductionDays,
      deductionRepeats: raw.deductionRepeats
    }
  };
}

/**
 * One person's arrivals more than `afterMinutes` late between two local dates
 * (first clock-in of each day vs that day's first rostered shift).
 */
export function countLateArrivals(input: {
  entries: ReadonlyArray<ShiftEntry & { work_date: string }>;
  sessions: ReadonlyArray<{ work_date: string; clock_in_at: string }>;
  utcOffset: string;
  afterMinutes: number;
  from: string;
  to: string;
}): number {
  const firstIn = new Map<string, string>();
  for (const session of input.sessions) {
    if (session.work_date < input.from || session.work_date > input.to) continue;
    const current = firstIn.get(session.work_date);
    if (!current || session.clock_in_at < current) firstIn.set(session.work_date, session.clock_in_at);
  }
  let count = 0;
  for (const [date, clockIn] of firstIn) {
    const start = firstShiftStartIso(
      date,
      input.entries.filter((entry) => entry.work_date === date),
      input.utcOffset
    );
    if (start && lateMinutesAt(start, clockIn) > input.afterMinutes) count += 1;
  }
  return count;
}
