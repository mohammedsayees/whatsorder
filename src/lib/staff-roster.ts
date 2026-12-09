// Duty roster (staff/admin path). Pure helpers shared by the dashboard, the
// private staff page and tests. Dates are local restaurant dates
// (YYYY-MM-DD); times are local wall-clock times (HH:MM). A shift whose end
// is not after its start runs past midnight.

import { parseDateKey } from "@/lib/staff";
import { LEAVE_TYPE_LABELS, type LeaveType } from "@/lib/staff-leave";

export const WEEKLY_HOURS_LIMIT = 48;
export const MAX_BREAK_MINUTES = 240;

export const WEEKDAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
export const WEEKDAY_NAMES = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday"
] as const;

export type RosterEntryKind = "shift" | "day_off";

export type RosterEntry = {
  id: string;
  staff_id: string;
  work_date: string;
  entry_kind: RosterEntryKind;
  start_time: string | null;
  end_time: string | null;
  break_minutes: number;
  template_id: string | null;
  note: string | null;
};

export type ShiftTemplate = {
  id: string;
  name: string;
  start_time: string;
  end_time: string;
  break_minutes: number;
};

const TIME = /^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/;

/** Minutes after midnight for "HH:MM" or "HH:MM:SS", or null. */
export function parseClock(value: string | null | undefined): number | null {
  const match = TIME.exec(String(value ?? "").trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

/** "HH:MM" for the database (drops seconds). */
export function toClock(value: string): string | null {
  const minutes = parseClock(value);
  if (minutes === null) return null;
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

/** "7am", "3:30pm", "12pm" — short, readable on a phone. */
export function formatClock(value: string | null | undefined): string {
  const minutes = parseClock(value);
  if (minutes === null) return "";
  const hours24 = Math.floor(minutes / 60);
  const mins = minutes % 60;
  const suffix = hours24 < 12 ? "am" : "pm";
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return mins === 0 ? `${hours12}${suffix}` : `${hours12}:${String(mins).padStart(2, "0")}${suffix}`;
}

export function formatShiftTimes(start: string | null, end: string | null): string {
  return `${formatClock(start)}–${formatClock(end)}`;
}

/** Start and end in minutes from the work date's midnight (end may pass 1440). */
export function shiftSpan(start: string, end: string): { start: number; end: number } | null {
  const from = parseClock(start);
  const to = parseClock(end);
  if (from === null || to === null || from === to) return null;
  return { start: from, end: to > from ? to : to + 1440 };
}

/** Paid working minutes of a shift (length minus break, never negative). */
export function shiftWorkedMinutes(start: string, end: string, breakMinutes: number): number {
  const span = shiftSpan(start, end);
  if (!span) return 0;
  return Math.max(0, span.end - span.start - Math.max(0, breakMinutes));
}

export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (!mins) return `${hours}h`;
  if (!hours) return `${mins}m`;
  return `${hours}h ${mins}m`;
}

export type ShiftInput = { start: string; end: string; breakMinutes: number };

export function validateShift(
  raw: { start: string; end: string; breakMinutes: string }
): { ok: true; value: ShiftInput } | { ok: false; error: string } {
  const start = toClock(raw.start);
  const end = toClock(raw.end);
  if (!start || !end) return { ok: false, error: "Enter a start and end time." };
  if (start === end) return { ok: false, error: "The shift must end at a different time than it starts." };
  const breakText = raw.breakMinutes.trim();
  const breakMinutes = breakText ? Number(breakText) : 0;
  if (!Number.isInteger(breakMinutes) || breakMinutes < 0 || breakMinutes > MAX_BREAK_MINUTES) {
    return { ok: false, error: `Break must be between 0 and ${MAX_BREAK_MINUTES} minutes.` };
  }
  const span = shiftSpan(start, end) as { start: number; end: number };
  if (breakMinutes >= span.end - span.start) {
    return { ok: false, error: "The break is longer than the shift." };
  }
  return { ok: true, value: { start, end, breakMinutes } };
}

/** Whether two shifts on the same work date overlap in time. */
export function shiftsOverlap(
  a: { start: string; end: string },
  b: { start: string; end: string }
): boolean {
  const first = shiftSpan(a.start, a.end);
  const second = shiftSpan(b.start, b.end);
  if (!first || !second) return false;
  return first.start < second.end && second.start < first.end;
}

// ---------------------------------------------------------------------------
// Week dates (weeks run Monday to Sunday).
// ---------------------------------------------------------------------------

function toUtc(dateKey: string) {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function fromUtc(date: Date) {
  return date.toISOString().slice(0, 10);
}

export function addDays(dateKey: string, days: number): string {
  const date = toUtc(dateKey);
  date.setUTCDate(date.getUTCDate() + days);
  return fromUtc(date);
}

/** ISO weekday: 1 = Monday … 7 = Sunday. */
export function isoWeekday(dateKey: string): number {
  const day = toUtc(dateKey).getUTCDay();
  return day === 0 ? 7 : day;
}

export function mondayOf(dateKey: string): string {
  return addDays(dateKey, 1 - isoWeekday(dateKey));
}

export function weekDates(weekStart: string): string[] {
  return Array.from({ length: 7 }, (_, index) => addDays(weekStart, index));
}

/** The Monday of the requested week, falling back to this week's Monday. */
export function resolveWeekStart(requested: string | null | undefined, today: string): string {
  const parsed = parseDateKey(requested);
  return mondayOf(parsed ?? today);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "6 Dec" */
export function shortDate(dateKey: string): string {
  const [, m, d] = dateKey.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]}`;
}

/** "8–14 Dec" or "29 Dec – 4 Jan" */
export function weekRangeLabel(weekStart: string): string {
  const end = addDays(weekStart, 6);
  const [, sm, sd] = weekStart.split("-").map(Number);
  const [, em, ed] = end.split("-").map(Number);
  return sm === em ? `${sd}–${ed} ${MONTHS[em - 1]}` : `${shortDate(weekStart)} – ${shortDate(end)}`;
}

/** Whether the staff member is employed on that date. */
export function worksOn(
  member: { joining_date: string; leaving_date: string | null },
  dateKey: string
): boolean {
  if (dateKey < member.joining_date) return false;
  if (member.leaving_date && dateKey > member.leaving_date) return false;
  return true;
}

export function sortEntries<T extends Pick<RosterEntry, "work_date" | "entry_kind" | "start_time">>(entries: T[]): T[] {
  return [...entries].sort(
    (a, b) =>
      a.work_date.localeCompare(b.work_date) ||
      (a.entry_kind === b.entry_kind ? 0 : a.entry_kind === "day_off" ? -1 : 1) ||
      (parseClock(a.start_time) ?? 0) - (parseClock(b.start_time) ?? 0)
  );
}

/** Paid minutes per staff member over the given entries. */
export function weeklyMinutesByStaff(entries: ReadonlyArray<RosterEntry>): Map<string, number> {
  const totals = new Map<string, number>();
  for (const entry of entries) {
    if (entry.entry_kind !== "shift" || !entry.start_time || !entry.end_time) continue;
    totals.set(
      entry.staff_id,
      (totals.get(entry.staff_id) ?? 0) + shiftWorkedMinutes(entry.start_time, entry.end_time, entry.break_minutes)
    );
  }
  return totals;
}

/** One line per day for the WhatsApp message and the staff page. */
export function dayLines(
  weekStart: string,
  entries: ReadonlyArray<Pick<RosterEntry, "work_date" | "entry_kind" | "start_time" | "end_time" | "note">>,
  leave?: ReadonlyMap<string, LeaveType>
): { date: string; label: string; text: string }[] {
  return weekDates(weekStart).map((date, index) => {
    const day = sortEntries(entries.filter((entry) => entry.work_date === date));
    const leaveType = leave?.get(date);
    let text: string;
    if (leaveType) text = `On leave (${LEAVE_TYPE_LABELS[leaveType]})`;
    else if (day.length === 0) text = "Not scheduled";
    else if (day.some((entry) => entry.entry_kind === "day_off")) text = "Day off";
    else text = day.map((entry) => formatShiftTimes(entry.start_time, entry.end_time)).join(" & ");
    const notes = day.map((entry) => entry.note?.trim()).filter(Boolean);
    if (notes.length) text += ` (${notes.join("; ")})`;
    return { date, label: `${WEEKDAY_LABELS[index]} ${shortDate(date)}`, text };
  });
}

export function buildRosterMessage(input: {
  staffName: string;
  restaurantName: string;
  weekStart: string;
  entries: ReadonlyArray<Pick<RosterEntry, "work_date" | "entry_kind" | "start_time" | "end_time" | "note">>;
  updated: boolean;
  leave?: ReadonlyMap<string, LeaveType>;
}): string {
  const firstName = input.staffName.trim().split(/\s+/)[0] || input.staffName;
  return [
    `Hi ${firstName}, your ${input.updated ? "updated " : ""}duty roster at ${input.restaurantName} for ${weekRangeLabel(input.weekStart)}:`,
    "",
    ...dayLines(input.weekStart, input.entries, input.leave).map((line) => `${line.label}: ${line.text}`),
    "",
    "You can also see it on your staff page."
  ].join("\n");
}

/**
 * The whole week for the staff WhatsApp group: one block per day listing who
 * works when. People with nothing that day are left out of that day.
 */
export function buildRosterGroupMessage(input: {
  restaurantName: string;
  weekStart: string;
  updated: boolean;
  people: ReadonlyArray<{
    name: string;
    entries: ReadonlyArray<Pick<RosterEntry, "work_date" | "entry_kind" | "start_time" | "end_time" | "note">>;
    leave?: ReadonlyMap<string, LeaveType>;
  }>;
}): string {
  const perPerson = input.people.map((person) => ({
    name: person.name.trim(),
    lines: dayLines(input.weekStart, person.entries, person.leave)
  }));
  const days = weekDates(input.weekStart).flatMap((date, index) => {
    const rows = perPerson
      .map((person) => ({ name: person.name, text: person.lines[index].text }))
      .filter((row) => row.text !== "Not scheduled");
    return [
      "",
      `*${WEEKDAY_LABELS[index]} ${shortDate(date)}*`,
      ...(rows.length ? rows.map((row) => `${row.name}: ${row.text}`) : ["No one scheduled"])
    ];
  });
  return [
    `${input.updated ? "Updated duty" : "Duty"} roster at ${input.restaurantName} for ${weekRangeLabel(input.weekStart)}:`,
    ...days,
    "",
    "Everyone can also see their own week on their staff page."
  ].join("\n");
}
