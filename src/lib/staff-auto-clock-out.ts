import "server-only";

import { formatRestaurantTime } from "@/lib/date-time";
import { getRestaurantLocalization } from "@/lib/localization";
import type { RestaurantLocalization } from "@/lib/types";
import { sendStaffAlert, staffAlertHasTargets } from "@/lib/staff-alerts";
import {
  AUTO_CLOCK_OUT_DEFAULT_HOURS,
  autoClockOutMessage,
  findAutoClockOuts,
  isoToLocal
} from "@/lib/staff-attendance";
import { getLateRules, getOpenSessions } from "@/lib/staff-attendance-data";
import { closeChecklistRuns } from "@/lib/staff-checklist-data";
import { addDays, shortDate } from "@/lib/staff-roster";
import { getRosterEntries } from "@/lib/staff-roster-data";
import { getSupabaseAdmin } from "@/lib/supabase";

// Automatic clock-out (staff/admin path). Closes shifts left open N hours
// after the rostered shift ended, AT the rostered shift end. Runs from the
// periodic staff check and whenever the staff page or the Attendance page
// loads, so it works even when the WhatsApp connector is offline. Every
// write is scoped by restaurant_id and claims the open session (clock_out_at
// is null), so overlapping runs never close a shift twice.

export const AUTO_CLOCK_OUT_REASON = "Auto clock-out: didn't clock out, so closed at the rostered shift end.";

/** The restaurant's setting: hours after shift end, or null when off. Errors read as off. */
export async function getAutoClockOutHours(restaurantId: string): Promise<number | null> {
  const admin = getSupabaseAdmin();
  if (!admin) return null;
  const { data, error } = await admin
    .from("staff_attendance_settings")
    .select("auto_clock_out_hours")
    .eq("restaurant_id", restaurantId)
    .maybeSingle();
  if (error) return null;
  if (!data) return AUTO_CLOCK_OUT_DEFAULT_HOURS;
  const hours = (data as { auto_clock_out_hours?: number | null }).auto_clock_out_hours;
  return typeof hours === "number" ? hours : null;
}

export type AutoClockOutResult = { closed: number; skipped?: string };

export async function runAutoClockOut(restaurantId: string, nowIso: string): Promise<AutoClockOutResult> {
  const admin = getSupabaseAdmin();
  if (!admin) return { closed: 0, skipped: "database" };

  const sessions = await getOpenSessions(restaurantId);
  if (sessions.length === 0) return { closed: 0 };
  const hours = await getAutoClockOutHours(restaurantId);
  if (!hours) return { closed: 0, skipped: "disabled" };

  const { data: restaurant } = await admin
    .from("restaurants")
    .select("name,country_code,currency_code,locale,phone_country_code,time_zone")
    .eq("id", restaurantId)
    .maybeSingle();
  const localized = restaurant as (Partial<RestaurantLocalization> & { name?: string; phone_country_code?: string | null }) | null;
  const { utcOffset } = getRestaurantLocalization(localized);

  const dates = sessions.map((session) => session.work_date).sort();
  // The day after the last open shift too: an earlier next shift closes it sooner.
  const entries = await getRosterEntries(restaurantId, dates[0], addDays(dates[dates.length - 1], 1));
  const due = findAutoClockOuts({ sessions, entries, nowIso, utcOffset, hours });
  if (due.length === 0) return { closed: 0 };

  const { data: staffRows } = await admin
    .from("staff_members")
    .select("id,full_name")
    .eq("restaurant_id", restaurantId)
    .in("id", [...new Set(due.map((row) => row.session.staff_id))]);
  const names = new Map(((staffRows ?? []) as Array<{ id: string; full_name: string }>).map((m) => [m.id, m.full_name]));
  const restaurantName = localized?.name ?? "Staff";

  let closed = 0;
  for (const row of due) {
    const { data, error } = await admin
      .from("staff_attendance_sessions")
      .update({ clock_out_at: row.clockOutAt, out_source: "auto" })
      .eq("id", row.session.id)
      .eq("restaurant_id", restaurantId)
      .is("clock_out_at", null)
      .select("id");
    if (error || !data || data.length === 0) continue;
    closed += 1;

    await admin.from("staff_attendance_corrections").insert({
      restaurant_id: restaurantId,
      staff_id: row.session.staff_id,
      session_id: row.session.id,
      action: "clocked_out",
      old_clock_in_at: row.session.clock_in_at,
      old_clock_out_at: null,
      new_clock_in_at: row.session.clock_in_at,
      new_clock_out_at: row.clockOutAt,
      reason: AUTO_CLOCK_OUT_REASON,
      corrected_by_user_id: null
    });
    try {
      await closeChecklistRuns({
        restaurantId,
        staffId: row.session.staff_id,
        sessionId: row.session.id,
        workDate: row.session.work_date,
        clockInAt: row.session.clock_in_at,
        skipReason: "Auto clock-out (didn't clock out)",
        closedBy: "manager",
        closedAt: row.clockOutAt
      });
    } catch {
      // Never undoes the clock-out.
    }

    try {
      const rules = await getLateRules(restaurantId);
      if (!(await staffAlertHasTargets(restaurantId, rules))) continue;
      const staffName = names.get(row.session.staff_id) ?? "A staff member";
      await sendStaffAlert({
        restaurantId,
        rules,
        phoneCountryCode: localized?.phone_country_code,
        message: autoClockOutMessage({
          restaurantName,
          staffName,
          day: shortDate(row.session.work_date),
          clockIn: formatRestaurantTime(row.session.clock_in_at, localized),
          shiftEnd: `${formatRestaurantTime(row.clockOutAt, localized)} (${shortDate(isoToLocal(row.clockOutAt, utcOffset).date)})`,
          hours
        }),
        team: {
          kind: "punch",
          title: `⏰ ${staffName} was clocked out automatically`,
          subjectStaffId: row.session.staff_id,
          restaurantName,
          dedupeKey: `auto_clock_out:${row.session.id}`,
          onlyOnce: true
        }
      });
    } catch {
      // Best effort: the change is on the Attendance page either way.
    }
  }
  return { closed };
}
