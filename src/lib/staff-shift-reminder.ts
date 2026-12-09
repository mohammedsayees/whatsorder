// Shift reminders (staff/admin path). Pure helpers: which shifts are due a
// "your shift starts soon" WhatsApp reminder, and the message itself.

import { localToIso } from "@/lib/staff-attendance";
import { shiftSpan, type RosterEntry } from "@/lib/staff-roster";

export type ShiftReminderSettings = { enabled: boolean; minutes: number };

export const DEFAULT_SHIFT_REMINDER_SETTINGS: ShiftReminderSettings = { enabled: false, minutes: 15 };
export const SHIFT_REMINDER_MIN_MINUTES = 5;
export const SHIFT_REMINDER_MAX_MINUTES = 240;

export function parseShiftReminderSettings(raw: {
  enabled: boolean;
  minutes: string;
}): { ok: true; value: ShiftReminderSettings } | { ok: false; error: string } {
  const minutes = Number(raw.minutes);
  if (!Number.isInteger(minutes) || minutes < SHIFT_REMINDER_MIN_MINUTES || minutes > SHIFT_REMINDER_MAX_MINUTES) {
    return {
      ok: false,
      error: `Remind before: enter ${SHIFT_REMINDER_MIN_MINUTES} to ${SHIFT_REMINDER_MAX_MINUTES} minutes.`
    };
  }
  return { ok: true, value: { enabled: raw.enabled, minutes } };
}

type ReminderEntry = Pick<RosterEntry, "staff_id" | "work_date" | "entry_kind" | "start_time" | "end_time">;

/**
 * Shifts starting within the next `minutes` (and not yet started). Every
 * shift counts, so split shifts get a reminder each. `eligible` decides
 * whether that person should be reminded on that date (employed, not on
 * leave, week published). Callers dedupe by staff and shift start.
 */
export function findDueShiftReminders(input: {
  nowIso: string;
  minutes: number;
  utcOffset: string;
  entries: ReadonlyArray<ReminderEntry>;
  eligible: (staffId: string, workDate: string) => boolean;
}): Array<{ staffId: string; workDate: string; shiftStartIso: string }> {
  const now = Date.parse(input.nowIso);
  const due = new Map<string, { staffId: string; workDate: string; shiftStartIso: string }>();
  for (const entry of input.entries) {
    if (entry.entry_kind !== "shift" || !entry.start_time || !entry.end_time) continue;
    const span = shiftSpan(entry.start_time, entry.end_time);
    if (!span) continue;
    const midnight = localToIso(entry.work_date, "00:00", input.utcOffset);
    if (!midnight) continue;
    const start = Date.parse(midnight) + span.start * 60_000;
    if (now >= start || now < start - input.minutes * 60_000) continue;
    if (!input.eligible(entry.staff_id, entry.work_date)) continue;
    const shiftStartIso = new Date(start).toISOString();
    due.set(`${entry.staff_id}|${shiftStartIso}`, { staffId: entry.staff_id, workDate: entry.work_date, shiftStartIso });
  }
  return [...due.values()].sort((a, b) => a.shiftStartIso.localeCompare(b.shiftStartIso));
}

export function shiftReminderMessage(input: {
  staffName: string;
  restaurantName: string;
  shiftStart: string;
  minutesUntil: number;
}): string {
  const firstName = input.staffName.trim().split(/\s+/)[0] || input.staffName;
  const until = input.minutesUntil <= 1 ? "in a minute" : `in ${input.minutesUntil} min`;
  return `⏰ Hi ${firstName}, reminder: your shift at ${input.restaurantName} starts at ${input.shiftStart} (${until}). Remember to clock in on your staff page.`;
}

/**
 * The person's next shift that hasn't started yet, skipping days on leave.
 * `entries` are their published roster entries.
 */
export function nextUpcomingShift(input: {
  nowIso: string;
  utcOffset: string;
  entries: ReadonlyArray<Pick<RosterEntry, "work_date" | "entry_kind" | "start_time" | "end_time">>;
  leaveDates?: { has(date: string): boolean };
}): { workDate: string; startIso: string } | null {
  const now = Date.parse(input.nowIso);
  let next: { workDate: string; startIso: string; start: number } | null = null;
  for (const entry of input.entries) {
    if (entry.entry_kind !== "shift" || !entry.start_time || !entry.end_time) continue;
    if (input.leaveDates?.has(entry.work_date)) continue;
    const span = shiftSpan(entry.start_time, entry.end_time);
    if (!span) continue;
    const midnight = localToIso(entry.work_date, "00:00", input.utcOffset);
    if (!midnight) continue;
    const start = Date.parse(midnight) + span.start * 60_000;
    if (start <= now || (next && next.start <= start)) continue;
    next = { workDate: entry.work_date, startIso: new Date(start).toISOString(), start };
  }
  return next ? { workDate: next.workDate, startIso: next.startIso } : null;
}

/** Whether a shift starting at `startIso` is inside the reminder window now. */
export function isWithinReminderWindow(startIso: string, nowIso: string, minutes: number): boolean {
  const lead = Date.parse(startIso) - Date.parse(nowIso);
  return lead > 0 && lead <= minutes * 60_000;
}
