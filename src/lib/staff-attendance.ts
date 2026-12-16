// Staff clock in / clock out (staff/admin path). Pure helpers shared by the
// staff page, the dashboard and tests.
//
// Times: sessions are stored as instants (timestamptz); the roster uses local
// dates and wall-clock times. Restaurant zones (Asia/Dubai, Asia/Kolkata) have
// fixed UTC offsets, so converting with the profile's utcOffset is exact.

import { haversineKm } from "@/lib/geo";
import type { LeaveType } from "@/lib/staff-leave";
import { parseClock, shiftSpan, shortDate, type RosterEntry } from "@/lib/staff-roster";

export const DEFAULT_ATTENDANCE_RADIUS_M = 100;
/** A reported position this imprecise can't confirm where the phone is. */
export const LOW_ACCURACY_M = 150;
/** Minutes of slack before a clock-in counts as late or a clock-out as early. */
export const ATTENDANCE_GRACE_MINUTES = 5;
/** An open session older than this is treated as a forgotten clock-out. */
export const STALE_OPEN_SESSION_HOURS = 16;

export type LocationStatus = "inside" | "outside" | "low_accuracy" | "unavailable" | "not_configured";

export const LOCATION_STATUS_LABELS: Record<LocationStatus, string> = {
  inside: "At the cafe",
  outside: "Outside the cafe",
  low_accuracy: "Location unclear",
  unavailable: "No location",
  not_configured: "Location not checked"
};

/** Statuses the manager should look at. */
export function isFlaggedLocation(status: LocationStatus | null | undefined): boolean {
  return status === "outside" || status === "low_accuracy" || status === "unavailable";
}

export type ReportedPosition = { latitude: number; longitude: number; accuracyM: number | null };

/** Validate what the browser sent; null when missing or nonsense. */
export function parseReportedPosition(raw: {
  latitude: string;
  longitude: string;
  accuracy: string;
}): ReportedPosition | null {
  if (!raw.latitude.trim() || !raw.longitude.trim()) return null;
  const latitude = Number(raw.latitude);
  const longitude = Number(raw.longitude);
  const accuracy = raw.accuracy.trim() ? Number(raw.accuracy) : null;
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) return null;
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) return null;
  if (accuracy !== null && (!Number.isFinite(accuracy) || accuracy < 0)) return null;
  return { latitude, longitude, accuracyM: accuracy === null ? null : Math.min(accuracy, 100_000) };
}

export type CafeLocation = { latitude: number; longitude: number; radiusM: number } | null;

export function classifyLocation(
  cafe: CafeLocation,
  position: ReportedPosition | null
): { status: LocationStatus; distanceM: number | null } {
  if (!cafe) return { status: "not_configured", distanceM: null };
  if (!position) return { status: "unavailable", distanceM: null };
  const distanceM = Math.round(
    haversineKm(cafe.latitude, cafe.longitude, position.latitude, position.longitude) * 1000
  );
  if (distanceM <= cafe.radiusM) return { status: "inside", distanceM };
  if (position.accuracyM !== null && position.accuracyM > LOW_ACCURACY_M) {
    return { status: "low_accuracy", distanceM };
  }
  return { status: "outside", distanceM };
}

// ---------------------------------------------------------------------------
// Location rule: flag doubtful punches, or require being at the cafe
// ---------------------------------------------------------------------------

/**
 * "flag": every punch is saved; doubtful ones are flagged (the original rule).
 * "require": staff can only clock in or out at the cafe; otherwise they ask a
 * manager, who approves or rejects the punch.
 */
export const CLOCK_LOCATION_MODES = ["flag", "require"] as const;
export type ClockLocationMode = (typeof CLOCK_LOCATION_MODES)[number];

export const CLOCK_LOCATION_MODE_LABELS: Record<ClockLocationMode, string> = {
  flag: "Flag only: always record, flag punches away from the cafe",
  require: "Must be at the cafe: block punches away from the cafe"
};

/** Beyond this a GPS fix is too vague to give the benefit of the doubt. */
export const MAX_UNCLEAR_ACCURACY_M = 1000;

/** Why the browser had no position (sent by the staff page). */
export type LocationErrorCode = "denied" | "unavailable" | "timeout" | "unsupported";

export function parseLocationError(raw: string): LocationErrorCode | null {
  return raw === "denied" || raw === "unavailable" || raw === "timeout" || raw === "unsupported" ? raw : null;
}

export type ClockBlockReason = "no_location" | "outside" | "unclear";

/**
 * Whether a punch may go through. In "require" mode: at the cafe, or an
 * imprecise fix whose error circle still reaches the cafe (indoor GPS), is
 * allowed; no location, clearly outside, or a hopelessly vague fix is
 * blocked. Without a cafe point nothing can be checked, so it is allowed.
 */
export function clockLocationDecision(input: {
  mode: ClockLocationMode;
  status: LocationStatus;
  distanceM: number | null;
  accuracyM: number | null;
  radiusM: number;
}): { allowed: true } | { allowed: false; reason: ClockBlockReason } {
  if (input.mode === "flag") return { allowed: true };
  switch (input.status) {
    case "inside":
    case "not_configured":
      return { allowed: true };
    case "unavailable":
      return { allowed: false, reason: "no_location" };
    case "outside":
      return { allowed: false, reason: "outside" };
    case "low_accuracy": {
      const accuracy = input.accuracyM ?? Infinity;
      const distance = input.distanceM ?? Infinity;
      return accuracy <= MAX_UNCLEAR_ACCURACY_M && distance - accuracy <= input.radiusM
        ? { allowed: true }
        : { allowed: false, reason: "unclear" };
    }
  }
}

function distanceText(distanceM: number | null): string {
  if (distanceM === null) return "";
  return distanceM >= 1000 ? `about ${(distanceM / 1000).toFixed(1)} km` : `about ${Math.round(distanceM)} m`;
}

/** What the staff member sees when a punch is blocked. */
export function blockedClockMessage(input: {
  reason: ClockBlockReason;
  intent: "in" | "out";
  distanceM: number | null;
  locationError: LocationErrorCode | null;
}): string {
  const action = input.intent === "in" ? "clock in" : "clock out";
  if (input.reason === "outside") {
    return `You're ${distanceText(input.distanceM)} from the cafe. You can only ${action} at the cafe.`;
  }
  if (input.reason === "unclear") {
    return `Your phone couldn't find where you are precisely enough. Step near a window or the door and try again.`;
  }
  if (input.locationError === "denied") {
    return `Location is blocked for this page, and it's needed to ${action}. If you opened this from WhatsApp, open it in Chrome or Safari instead. Otherwise allow location for this site in your phone's settings, then try again.`;
  }
  if (input.locationError === "unsupported") {
    return `This browser can't share your location. Open this page in Chrome or Safari to ${action}.`;
  }
  return `Your phone didn't share a location in time. Check that location is on, step near a window and try again.`;
}

/** WhatsApp alert to the owner when someone asks to be clocked in or out. */
export function clockRequestAlert(input: {
  staffName: string;
  restaurantName: string;
  intent: "in" | "out";
  time: string;
  status: LocationStatus;
  distanceM: number | null;
  note: string | null;
}): string {
  const where =
    input.status === "unavailable"
      ? "location not shared"
      : input.status === "outside" || input.status === "low_accuracy"
        ? `${distanceText(input.distanceM)} from the cafe`
        : LOCATION_STATUS_LABELS[input.status].toLowerCase();
  const lines = [
    `🕒 ${input.restaurantName}: ${input.staffName} asked to be clocked ${input.intent} at ${input.time} (${where}). Approve or reject in Staff → Attendance.`
  ];
  if (input.note) lines.push(`Note: ${input.note}`);
  return lines.join("\n");
}

/** Optional group post for every staff clock-in/out (owner's on/off setting). */
export function punchAlertMessage(input: {
  staffName: string;
  restaurantName: string;
  intent: "in" | "out";
  time: string;
  status: LocationStatus;
  distanceM: number | null;
}): string {
  const where =
    input.status === "not_configured"
      ? ""
      : input.status === "outside" || input.status === "low_accuracy"
        ? ` · ${LOCATION_STATUS_LABELS[input.status].toLowerCase()}${input.distanceM !== null ? ` (${distanceText(input.distanceM)} away)` : ""}`
        : ` · ${LOCATION_STATUS_LABELS[input.status].toLowerCase()}`;
  return `${input.intent === "in" ? "✅" : "👋"} ${input.restaurantName}: ${input.staffName} clocked ${input.intent} at ${input.time}${where}`;
}

/**
 * Group reminder when a manager clocks out someone who left without
 * clocking out. Names and times only.
 */
export function missedClockOutMessage(input: {
  staffName: string;
  restaurantName: string;
  /** e.g. "7 Dec" */
  day: string;
  clockIn: string;
  clockOut: string;
  by: string;
}): string {
  return [
    `⏰ ${input.restaurantName}: ${input.staffName} forgot to clock out (${input.day}, in at ${input.clockIn}).`,
    `${input.by} clocked them out at ${input.clockOut}.`,
    `${input.staffName}, please clock out on your staff page before you leave.`
  ].join("\n");
}

/**
 * Group alert when someone who forgot to clock out enters, on their staff
 * page, the time they left. Names and times only.
 */
export function selfReportedClockOutMessage(input: {
  restaurantName: string;
  staffName: string;
  /** e.g. "14 Dec" */
  day: string;
  clockIn: string;
  leftAt: string;
}): string {
  return [
    `⏰ ${input.restaurantName}: ${input.staffName} forgot to clock out (${input.day}, in at ${input.clockIn}).`,
    `They entered that they left at ${input.leftAt}. Check it on the Attendance page and use Fix if it's wrong.`
  ].join("\n");
}

/** Automatic reminder: this long after the rostered shift ends with no clock-out. */
export const MISSED_CLOCK_OUT_GRACE_MINUTES = 60;
/** With no shift rostered that day: this long after clocking in. */
export const MISSED_CLOCK_OUT_UNROSTERED_HOURS = 14;
/** Older open sessions are left to managers (no reminder about last week). */
export const MISSED_CLOCK_OUT_MAX_AGE_HOURS = 36;

export type MissedClockOut = {
  session: Pick<AttendanceSession, "id" | "staff_id" | "work_date" | "clock_in_at">;
  /** End of their last rostered shift that day, or null when not rostered. */
  shiftEndIso: string | null;
};

/**
 * Open sessions that should have been clocked out by now: an hour past the
 * end of the person's last rostered shift that work day (overnight shifts end
 * the next morning), or 14 hours after clocking in when not rostered.
 */
export function findMissedClockOuts(input: {
  sessions: ReadonlyArray<Pick<AttendanceSession, "id" | "staff_id" | "work_date" | "clock_in_at" | "clock_out_at">>;
  entries: ReadonlyArray<Pick<RosterEntry, "staff_id" | "work_date" | "entry_kind" | "start_time" | "end_time">>;
  nowIso: string;
  utcOffset: string;
}): MissedClockOut[] {
  const now = Date.parse(input.nowIso);
  const missed: MissedClockOut[] = [];
  for (const session of input.sessions) {
    if (session.clock_out_at) continue;
    const clockIn = Date.parse(session.clock_in_at);
    if (!Number.isFinite(clockIn) || now - clockIn > MISSED_CLOCK_OUT_MAX_AGE_HOURS * 3_600_000) continue;
    const shiftEnd = rosteredShiftEnd(session, input.entries, input.utcOffset);
    const due =
      shiftEnd !== null
        ? shiftEnd + MISSED_CLOCK_OUT_GRACE_MINUTES * 60_000
        : clockIn + MISSED_CLOCK_OUT_UNROSTERED_HOURS * 3_600_000;
    if (now < due) continue;
    missed.push({
      session: { id: session.id, staff_id: session.staff_id, work_date: session.work_date, clock_in_at: session.clock_in_at },
      shiftEndIso: shiftEnd !== null ? new Date(shiftEnd).toISOString() : null
    });
  }
  return missed;
}

type RosterSpanEntry = Pick<RosterEntry, "staff_id" | "work_date" | "entry_kind" | "start_time" | "end_time">;

/** [start, end] instants (ms) of someone's rostered shifts on one work date. */
function rosteredSpans(staffId: string, workDate: string, entries: ReadonlyArray<RosterSpanEntry>, utcOffset: string) {
  const midnight = Date.parse(localToIso(workDate, "00:00", utcOffset) ?? "");
  if (!Number.isFinite(midnight)) return [];
  return entries
    .filter(
      (entry) =>
        entry.staff_id === staffId &&
        entry.work_date === workDate &&
        entry.entry_kind === "shift" &&
        entry.start_time &&
        entry.end_time
    )
    .map((entry) => shiftSpan(entry.start_time as string, entry.end_time as string))
    .filter((span): span is { start: number; end: number } => Boolean(span))
    .map((span) => ({ start: midnight + span.start * 60_000, end: midnight + span.end * 60_000 }));
}

/**
 * End (ms) of the last rostered shift on the session's work date that ends
 * after they clocked in (overnight shifts end the next morning), or null.
 */
export function rosteredShiftEnd(
  session: Pick<AttendanceSession, "staff_id" | "work_date" | "clock_in_at">,
  entries: ReadonlyArray<RosterSpanEntry>,
  utcOffset: string
): number | null {
  const clockIn = Date.parse(session.clock_in_at);
  const ends = rosteredSpans(session.staff_id, session.work_date, entries, utcOffset)
    .map((span) => span.end)
    .filter((end) => end > clockIn);
  return ends.length ? Math.max(...ends) : null;
}

// ---------------------------------------------------------------------------
// Automatic clock-out
// ---------------------------------------------------------------------------

export const AUTO_CLOCK_OUT_DEFAULT_HOURS = 6;
export const AUTO_CLOCK_OUT_MIN_HOURS = 2;
export const AUTO_CLOCK_OUT_MAX_HOURS = 12;

/** Hours from the settings form ("" = off), or an error. */
export function parseAutoClockOutHours(value: string): { ok: true; value: number | null } | { ok: false; error: string } {
  const raw = value.trim();
  if (raw === "" || raw === "off") return { ok: true, value: null };
  const hours = Number(raw);
  if (!Number.isInteger(hours) || hours < AUTO_CLOCK_OUT_MIN_HOURS || hours > AUTO_CLOCK_OUT_MAX_HOURS) {
    return { ok: false, error: `Choose between ${AUTO_CLOCK_OUT_MIN_HOURS} and ${AUTO_CLOCK_OUT_MAX_HOURS} hours, or off.` };
  }
  return { ok: true, value: hours };
}

export type AutoClockOut = {
  session: Pick<AttendanceSession, "id" | "staff_id" | "work_date" | "clock_in_at">;
  /** The clock-out to record: the rostered shift end (ISO). */
  clockOutAt: string;
};

/**
 * Open sessions to close automatically: `hours` after the person's last
 * rostered shift that work day ended, or as soon as their next rostered
 * shift starts if that comes first. They're closed AT the rostered shift
 * end, so forgetting never adds paid hours. Sessions with no rostered shift
 * are left alone (no end time to use).
 */
export function findAutoClockOuts(input: {
  sessions: ReadonlyArray<Pick<AttendanceSession, "id" | "staff_id" | "work_date" | "clock_in_at" | "clock_out_at">>;
  entries: ReadonlyArray<RosterSpanEntry>;
  nowIso: string;
  utcOffset: string;
  hours: number | null;
}): AutoClockOut[] {
  if (!input.hours) return [];
  const now = Date.parse(input.nowIso);
  const found: AutoClockOut[] = [];
  for (const session of input.sessions) {
    if (session.clock_out_at) continue;
    const shiftEnd = rosteredShiftEnd(session, input.entries, input.utcOffset);
    if (shiftEnd === null) continue;
    const nextStart = input.entries
      .filter((entry) => entry.staff_id === session.staff_id && entry.work_date > session.work_date)
      .flatMap((entry) => rosteredSpans(session.staff_id, entry.work_date, [entry], input.utcOffset))
      .map((span) => span.start)
      .filter((start) => start > shiftEnd)
      .reduce((earliest, start) => Math.min(earliest, start), Number.POSITIVE_INFINITY);
    const due = Math.min(shiftEnd + input.hours * 3_600_000, nextStart);
    if (now < due) continue;
    found.push({
      session: { id: session.id, staff_id: session.staff_id, work_date: session.work_date, clock_in_at: session.clock_in_at },
      clockOutAt: new Date(shiftEnd).toISOString()
    });
  }
  return found;
}

/** Group alert after an automatic clock-out. Names and times only. */
export function autoClockOutMessage(input: {
  restaurantName: string;
  staffName: string;
  /** e.g. "14 Dec" */
  day: string;
  clockIn: string;
  shiftEnd: string;
  hours: number;
}): string {
  return [
    `⏰ ${input.restaurantName}: ${input.staffName} didn't clock out (${input.day}, in at ${input.clockIn}).`,
    `Clocked out automatically at ${input.shiftEnd}, the end of their rostered shift, after ${input.hours} hours. Use Fix on the Attendance page if they stayed later.`
  ].join("\n");
}

/** Automatic group reminder for a missed clock-out. Names and times only. */
export function autoMissedClockOutMessage(input: {
  restaurantName: string;
  staffName: string;
  clockIn: string;
  /** Formatted end of the rostered shift, or null when not rostered. */
  shiftEnd: string | null;
}): string {
  return [
    `⏰ ${input.restaurantName}: ${input.staffName} hasn't clocked out (in at ${input.clockIn}${
      input.shiftEnd ? `, shift ended ${input.shiftEnd}` : ""
    }).`,
    `${input.staffName}, if you've left, open your staff page, tap Clock out and choose "I left earlier". Managers can fix the time on the Attendance page.`
  ].join("\n");
}

// ---------------------------------------------------------------------------
// Local time conversion (fixed-offset zones)
// ---------------------------------------------------------------------------

function offsetMinutes(utcOffset: string): number {
  const match = /^([+-])(\d{2}):(\d{2})$/.exec(utcOffset);
  if (!match) return 0;
  const minutes = Number(match[2]) * 60 + Number(match[3]);
  return match[1] === "-" ? -minutes : minutes;
}

/** The instant for a local date and "HH:MM" (plus whole days). */
export function localToIso(dateKey: string, clock: string, utcOffset: string, plusDays = 0): string | null {
  const minutes = parseClock(clock);
  if (minutes === null || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return null;
  const [y, m, d] = dateKey.split("-").map(Number);
  const ms = Date.UTC(y, m - 1, d + plusDays, 0, minutes) - offsetMinutes(utcOffset) * 60_000;
  return new Date(ms).toISOString();
}

/** Local date and "HH:MM" for an instant. */
export function isoToLocal(iso: string, utcOffset: string): { date: string; clock: string } {
  const shifted = new Date(Date.parse(iso) + offsetMinutes(utcOffset) * 60_000).toISOString();
  return { date: shifted.slice(0, 10), clock: shifted.slice(11, 16) };
}

/** Value for an <input type="datetime-local">. */
export function toLocalInputValue(iso: string | null, utcOffset: string): string {
  if (!iso) return "";
  const { date, clock } = isoToLocal(iso, utcOffset);
  return `${date}T${clock}`;
}

/** Parse an <input type="datetime-local"> value as restaurant local time. */
export function fromLocalInputValue(value: string, utcOffset: string): string | null {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::\d{2})?$/.exec(value.trim());
  if (!match) return null;
  return localToIso(match[1], match[2], utcOffset);
}

export function minutesBetween(fromIso: string, toIso: string): number {
  return Math.round((Date.parse(toIso) - Date.parse(fromIso)) / 60_000);
}

// ---------------------------------------------------------------------------
// Sessions vs roster
// ---------------------------------------------------------------------------

export type AttendanceSession = {
  id: string;
  staff_id: string;
  work_date: string;
  clock_in_at: string;
  clock_out_at: string | null;
  in_source: "staff_link" | "manager";
  /** auto: closed automatically at the rostered shift end (forgot to clock out). */
  out_source: "staff_link" | "manager" | "auto" | null;
  in_location_status: LocationStatus | null;
  in_distance_m: number | null;
  out_location_status: LocationStatus | null;
  out_distance_m: number | null;
};

/**
 * A finished session longer than the stale cut-off: almost always a forgotten
 * clock-out that was closed much later (e.g. at the next day's "clock in" tap).
 */
export function isOverlongSession(session: Pick<AttendanceSession, "clock_in_at" | "clock_out_at">) {
  return Boolean(session.clock_out_at) && minutesBetween(session.clock_in_at, session.clock_out_at!) > STALE_OPEN_SESSION_HOURS * 60;
}

export function isStaleOpenSession(session: Pick<AttendanceSession, "clock_in_at" | "clock_out_at">, nowIso: string) {
  return !session.clock_out_at && minutesBetween(session.clock_in_at, nowIso) > STALE_OPEN_SESSION_HOURS * 60;
}

/** Minutes worked; open sessions count up to now (but not past the stale cut-off). */
export function sessionMinutes(session: Pick<AttendanceSession, "clock_in_at" | "clock_out_at">, nowIso: string) {
  if (session.clock_out_at) return Math.max(0, minutesBetween(session.clock_in_at, session.clock_out_at));
  if (isStaleOpenSession(session, nowIso)) return 0;
  return Math.max(0, minutesBetween(session.clock_in_at, nowIso));
}

export type DayStatus =
  | "day_off"
  | "on_leave"
  | "upcoming"
  | "absent"
  | "working"
  | "present"
  | "not_rostered"
  | "none";

export type DayAttendance = {
  status: DayStatus;
  /** Minutes after the first shift's start (beyond the grace period). */
  lateMinutes: number;
  /** Minutes before the last shift's end (beyond the grace period). */
  earlyLeaveMinutes: number;
  workedMinutes: number;
  /** Rostered paid minutes (breaks excluded). */
  rosteredMinutes: number;
  missingClockOut: boolean;
  flaggedPunches: number;
};

/**
 * Compare one person's roster and sessions for one local date.
 * `shifts` are that day's roster entries; `sessions` those with this work_date.
 */
export function dayAttendance(input: {
  date: string;
  entries: ReadonlyArray<Pick<RosterEntry, "entry_kind" | "start_time" | "end_time" | "break_minutes">>;
  sessions: ReadonlyArray<AttendanceSession>;
  nowIso: string;
  utcOffset: string;
  /** Approved leave on this date, if any. */
  leaveType?: LeaveType | null;
}): DayAttendance {
  const { date, nowIso, utcOffset } = input;
  const midnight = Date.parse(localToIso(date, "00:00", utcOffset) ?? "");
  const at = (minutes: number) => new Date(midnight + minutes * 60_000).toISOString();
  const shifts = Number.isNaN(midnight)
    ? []
    : input.entries
        .filter((entry) => entry.entry_kind === "shift" && entry.start_time && entry.end_time)
        .map((entry) => ({ entry, span: shiftSpan(entry.start_time as string, entry.end_time as string) }))
        .filter((item): item is { entry: (typeof item)["entry"]; span: { start: number; end: number } } =>
          Boolean(item.span)
        )
        .map(({ entry, span }) => ({
          startIso: at(span.start),
          endIso: at(span.end),
          paid: Math.max(0, span.end - span.start - entry.break_minutes)
        }))
        .sort((a, b) => a.startIso.localeCompare(b.startIso));
  const sessions = [...input.sessions].sort((a, b) => a.clock_in_at.localeCompare(b.clock_in_at));
  const dayOff = input.entries.some((entry) => entry.entry_kind === "day_off");

  const workedMinutes = sessions.reduce((sum, session) => sum + sessionMinutes(session, nowIso), 0);
  const rosteredMinutes = shifts.reduce((sum, shift) => sum + shift.paid, 0);
  const missingClockOut = sessions.some((session) => isStaleOpenSession(session, nowIso));
  const flaggedPunches = sessions.reduce(
    (sum, session) =>
      sum +
      (isFlaggedLocation(session.in_location_status) ? 1 : 0) +
      (isFlaggedLocation(session.out_location_status) ? 1 : 0),
    0
  );

  let lateMinutes = 0;
  let earlyLeaveMinutes = 0;
  if (shifts.length && sessions.length) {
    const late = minutesBetween(shifts[0].startIso, sessions[0].clock_in_at);
    if (late > ATTENDANCE_GRACE_MINUTES) lateMinutes = late;
    const lastOut = sessions[sessions.length - 1].clock_out_at;
    if (lastOut) {
      const early = minutesBetween(lastOut, shifts[shifts.length - 1].endIso);
      if (early > ATTENDANCE_GRACE_MINUTES) earlyLeaveMinutes = early;
    }
  }

  let status: DayStatus;
  if (sessions.some((session) => !session.clock_out_at && !isStaleOpenSession(session, nowIso))) status = "working";
  else if (sessions.length) status = shifts.length ? "present" : "not_rostered";
  else if (input.leaveType) status = "on_leave";
  else if (dayOff) status = "day_off";
  else if (!shifts.length) status = "none";
  else {
    const graceEnd = Date.parse(shifts[0].startIso) + ATTENDANCE_GRACE_MINUTES * 60_000;
    status = Date.parse(nowIso) > graceEnd ? "absent" : "upcoming";
  }

  return { status, lateMinutes, earlyLeaveMinutes, workedMinutes, rosteredMinutes, missingClockOut, flaggedPunches };
}

export type AttendanceSummary = {
  daysWorked: number;
  workedMinutes: number;
  rosteredMinutes: number;
  lateDays: number;
  lateMinutes: number;
  earlyLeaves: number;
  absences: number;
  leaveDays: number;
  missingClockOuts: number;
  flaggedPunches: number;
};

export function summarizeDays(days: ReadonlyArray<DayAttendance>): AttendanceSummary {
  return days.reduce<AttendanceSummary>(
    (sum, day) => ({
      daysWorked: sum.daysWorked + (day.status === "present" || day.status === "working" || day.status === "not_rostered" ? 1 : 0),
      workedMinutes: sum.workedMinutes + day.workedMinutes,
      rosteredMinutes: sum.rosteredMinutes + day.rosteredMinutes,
      lateDays: sum.lateDays + (day.lateMinutes > 0 ? 1 : 0),
      lateMinutes: sum.lateMinutes + day.lateMinutes,
      earlyLeaves: sum.earlyLeaves + (day.earlyLeaveMinutes > 0 ? 1 : 0),
      absences: sum.absences + (day.status === "absent" ? 1 : 0),
      leaveDays: sum.leaveDays + (day.status === "on_leave" ? 1 : 0),
      missingClockOuts: sum.missingClockOuts + (day.missingClockOut ? 1 : 0),
      flaggedPunches: sum.flaggedPunches + day.flaggedPunches
    }),
    {
      daysWorked: 0,
      workedMinutes: 0,
      rosteredMinutes: 0,
      lateDays: 0,
      lateMinutes: 0,
      earlyLeaves: 0,
      absences: 0,
      leaveDays: 0,
      missingClockOuts: 0,
      flaggedPunches: 0
    }
  );
}

/** Whether two time ranges overlap; a missing end means still open (no end yet). */
export function rangesOverlap(
  a: { start: string; end: string | null },
  b: { start: string; end: string | null }
): boolean {
  const aEnd = a.end ? Date.parse(a.end) : Number.POSITIVE_INFINITY;
  const bEnd = b.end ? Date.parse(b.end) : Number.POSITIVE_INFINITY;
  return Date.parse(a.start) < bEnd && Date.parse(b.start) < aEnd;
}

/**
 * Overlap error that names the clashing session, so the manager knows which
 * day to open and fix. `format` renders an instant in restaurant time.
 */
export function overlapMessage(
  other: Pick<AttendanceSession, "work_date" | "clock_in_at" | "clock_out_at">,
  format: (iso: string) => string
): string {
  const span = other.clock_out_at
    ? `${format(other.clock_in_at)} to ${format(other.clock_out_at)}`
    : `${format(other.clock_in_at)}, still clocked in`;
  return `This overlaps their ${shortDate(other.work_date)} shift (${span}). Fix that shift first: open ${shortDate(other.work_date)} and use Fix.`;
}
