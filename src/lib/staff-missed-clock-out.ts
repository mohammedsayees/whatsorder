import "server-only";

import { formatRestaurantTime } from "@/lib/date-time";
import { getRestaurantLocalization } from "@/lib/localization";
import type { RestaurantLocalization } from "@/lib/types";
import { sendStaffAlert, staffAlertHasTargets } from "@/lib/staff-alerts";
import { autoMissedClockOutMessage, findMissedClockOuts } from "@/lib/staff-attendance";
import { getLateRules, getOpenSessions } from "@/lib/staff-attendance-data";
import { getRosterEntries } from "@/lib/staff-roster-data";
import { getSupabaseAdmin } from "@/lib/supabase";

export type MissedClockOutCheckResult = { alerted: number; skipped?: string };

/**
 * For one restaurant: remind the alert group about anyone still clocked in an
 * hour after their rostered shift ended (14 hours after clocking in when not
 * rostered). On with the owner's no-show alerts. Each open session is
 * reminded once: the saved team alert (unique dedupe key) is the claim.
 */
export async function runMissedClockOutCheck(restaurantId: string, nowIso: string): Promise<MissedClockOutCheckResult> {
  const admin = getSupabaseAdmin();
  if (!admin) return { alerted: 0, skipped: "database" };

  const rules = await getLateRules(restaurantId);
  if (!rules.noShowEnabled) return { alerted: 0, skipped: "disabled" };

  const sessions = await getOpenSessions(restaurantId);
  if (sessions.length === 0) return { alerted: 0 };
  if (!(await staffAlertHasTargets(restaurantId, rules))) return { alerted: 0, skipped: "no_targets" };

  const { data: restaurant } = await admin
    .from("restaurants")
    .select("name,country_code,currency_code,locale,phone_country_code,time_zone")
    .eq("id", restaurantId)
    .maybeSingle();
  const localized = restaurant as (Partial<RestaurantLocalization> & { name?: string; phone_country_code?: string | null }) | null;
  const { utcOffset } = getRestaurantLocalization(localized);

  const dates = sessions.map((session) => session.work_date).sort();
  const entries = await getRosterEntries(restaurantId, dates[0], dates[dates.length - 1]);
  const missed = findMissedClockOuts({ sessions, entries, nowIso, utcOffset });
  if (missed.length === 0) return { alerted: 0 };

  const { data: staffRows, error } = await admin
    .from("staff_members")
    .select("id,full_name,status")
    .eq("restaurant_id", restaurantId)
    .in("id", [...new Set(missed.map((row) => row.session.staff_id))]);
  if (error) throw new Error("Missed clock-out lookup failed.");
  const members = new Map(
    ((staffRows ?? []) as Array<{ id: string; full_name: string; status: string }>).map((member) => [member.id, member])
  );

  const restaurantName = localized?.name ?? "Staff";
  let alerted = 0;
  for (const row of missed) {
    const member = members.get(row.session.staff_id);
    if (!member || member.status === "left") continue;
    const result = await sendStaffAlert({
      restaurantId,
      rules,
      phoneCountryCode: localized?.phone_country_code,
      message: autoMissedClockOutMessage({
        restaurantName,
        staffName: member.full_name,
        clockIn: formatRestaurantTime(row.session.clock_in_at, localized),
        shiftEnd: row.shiftEndIso ? formatRestaurantTime(row.shiftEndIso, localized) : null
      }),
      team: {
        kind: "punch",
        title: `⏰ ${member.full_name} hasn't clocked out`,
        subjectStaffId: member.id,
        restaurantName,
        dedupeKey: `missed_clock_out_auto:${row.session.id}`,
        onlyOnce: true
      }
    });
    if (result.recorded) alerted += 1;
  }
  return { alerted };
}
