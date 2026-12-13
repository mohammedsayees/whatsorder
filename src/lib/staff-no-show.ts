import "server-only";

import { formatRestaurantTime } from "@/lib/date-time";
import { getRestaurantLocalization } from "@/lib/localization";
import type { RestaurantLocalization } from "@/lib/types";
import { sendStaffAlert, staffAlertHasTargets } from "@/lib/staff-alerts";
import { staffAlertNeedsRetry } from "@/lib/staff-team-alerts";
import { isoToLocal, localToIso } from "@/lib/staff-attendance";
import { getLateRules } from "@/lib/staff-attendance-data";
import { findNoShows, noShowAlertMessage } from "@/lib/staff-late";
import { getApprovedLeave } from "@/lib/staff-leave-data";
import { worksOn } from "@/lib/staff-roster";
import { getRosterEntries } from "@/lib/staff-roster-data";
import { getSupabaseAdmin } from "@/lib/supabase";

export type NoShowCheckResult = { alerted: number; skipped?: string };

/**
 * For one restaurant: find rostered staff whose first shift today started at
 * least the owner's "not clocked in after" minutes ago with no clock-in, and
 * send one combined WhatsApp alert. Each person is alerted once per day
 * (claimed in staff_no_show_alerts before sending; released if every send
 * fails so the next check retries).
 */
export async function runNoShowCheck(restaurantId: string, nowIso: string): Promise<NoShowCheckResult> {
  const admin = getSupabaseAdmin();
  if (!admin) return { alerted: 0, skipped: "database" };

  const rules = await getLateRules(restaurantId);
  if (!rules.noShowEnabled) return { alerted: 0, skipped: "disabled" };
  if (!(await staffAlertHasTargets(restaurantId, rules))) return { alerted: 0, skipped: "no_targets" };

  const { data: restaurant } = await admin
    .from("restaurants")
    .select("name,country_code,currency_code,locale,phone_country_code,time_zone")
    .eq("id", restaurantId)
    .maybeSingle();
  const localized = restaurant as (Partial<RestaurantLocalization> & { name?: string; phone_country_code?: string | null }) | null;
  const { utcOffset } = getRestaurantLocalization(localized);
  const today = isoToLocal(nowIso, utcOffset).date;

  const entries = (await getRosterEntries(restaurantId, today, today)).filter((entry) => entry.entry_kind === "shift");
  if (entries.length === 0) return { alerted: 0, skipped: "no_shifts" };
  const rosteredIds = [...new Set(entries.map((entry) => entry.staff_id))];

  const midnight = localToIso(today, "00:00", utcOffset);
  if (!midnight) return { alerted: 0, skipped: "date" };
  // Clock-ins from 6 hours before local midnight count (early starts after midnight).
  const clockInsFrom = new Date(Date.parse(midnight) - 6 * 3_600_000).toISOString();

  const [staffResult, leave, sessionsResult, alreadyResult] = await Promise.all([
    admin
      .from("staff_members")
      .select("id,full_name,status,joining_date,leaving_date")
      .eq("restaurant_id", restaurantId)
      .in("id", rosteredIds),
    getApprovedLeave(restaurantId, today, today),
    admin
      .from("staff_attendance_sessions")
      .select("staff_id")
      .eq("restaurant_id", restaurantId)
      .or(`clock_in_at.gte.${clockInsFrom},clock_out_at.is.null`)
      .limit(2000),
    admin
      .from("staff_no_show_alerts")
      .select("staff_id")
      .eq("restaurant_id", restaurantId)
      .eq("work_date", today)
  ]);
  if (staffResult.error || sessionsResult.error || alreadyResult.error) throw new Error("No-show check lookup failed.");

  const onLeave = new Set(leave.map((request) => request.staff_id));
  const alreadyAlerted = new Set((alreadyResult.data ?? []).map((row) => row.staff_id as string));
  const staff = ((staffResult.data ?? []) as Array<{
    id: string;
    full_name: string;
    status: string;
    joining_date: string;
    leaving_date: string | null;
  }>).filter(
    (member) => member.status !== "left" && worksOn(member, today) && !onLeave.has(member.id) && !alreadyAlerted.has(member.id)
  );
  if (staff.length === 0) return { alerted: 0 };

  const noShows = findNoShows({
    date: today,
    nowIso,
    utcOffset,
    minutes: rules.noShowMinutes,
    staffIds: staff.map((member) => member.id),
    entries,
    clockedInStaffIds: new Set((sessionsResult.data ?? []).map((row) => row.staff_id as string))
  });
  if (noShows.length === 0) return { alerted: 0 };

  // Claim first so overlapping checks never send the same alert twice.
  const { data: claimed, error: claimError } = await admin
    .from("staff_no_show_alerts")
    .upsert(
      noShows.map((row) => ({
        restaurant_id: restaurantId,
        staff_id: row.staffId,
        work_date: today,
        shift_start: row.shiftStartIso
      })),
      { onConflict: "restaurant_id,staff_id,work_date", ignoreDuplicates: true }
    )
    .select("staff_id");
  if (claimError) throw new Error("No-show alert could not be recorded.");
  const claimedIds = new Set((claimed ?? []).map((row) => row.staff_id as string));
  const toAlert = noShows.filter((row) => claimedIds.has(row.staffId));
  if (toAlert.length === 0) return { alerted: 0 };

  const names = new Map(staff.map((member) => [member.id, member.full_name]));
  const now = Date.parse(nowIso);
  const message = noShowAlertMessage({
    restaurantName: localized?.name ?? "Staff",
    people: toAlert.map((row) => ({
      name: names.get(row.staffId) ?? "A staff member",
      shiftStart: formatRestaurantTime(row.shiftStartIso, localized),
      minutesAgo: Math.max(0, Math.floor((now - Date.parse(row.shiftStartIso)) / 60_000))
    }))
  });
  const alertedIds = toAlert.map((row) => row.staffId).sort();
  const result = await sendStaffAlert({
    restaurantId,
    rules,
    phoneCountryCode: localized?.phone_country_code,
    message,
    team: {
      kind: "no_show",
      title:
        toAlert.length === 1
          ? `🚫 ${names.get(toAlert[0].staffId) ?? "A staff member"} hasn't clocked in`
          : `🚫 ${toAlert.length} people haven't clocked in`,
      subjectStaffId: toAlert.length === 1 ? toAlert[0].staffId : null,
      restaurantName: localized?.name,
      dedupeKey: `no_show:${today}:${alertedIds.join(",")}`
    }
  });
  if (staffAlertNeedsRetry(result)) {
    await admin
      .from("staff_no_show_alerts")
      .delete()
      .eq("restaurant_id", restaurantId)
      .eq("work_date", today)
      .in(
        "staff_id",
        toAlert.map((row) => row.staffId)
      );
    return { alerted: 0, skipped: "send_failed" };
  }
  return { alerted: toAlert.length };
}
