import "server-only";

import { formatRestaurantTime } from "@/lib/date-time";
import { getRestaurantLocalization } from "@/lib/localization";
import type { RestaurantLocalization } from "@/lib/types";
import { sendRiderWhatsApp } from "@/lib/rider-whatsapp";
import { isoToLocal } from "@/lib/staff-attendance";
import { getShiftReminderSettings } from "@/lib/staff-attendance-data";
import { getApprovedLeave } from "@/lib/staff-leave-data";
import { addDays, mondayOf, worksOn } from "@/lib/staff-roster";
import { getRosterEntries } from "@/lib/staff-roster-data";
import { findDueShiftReminders, shiftReminderMessage } from "@/lib/staff-shift-reminder";
import { sendStaffPush, shiftReminderPushPayload, staffWithPush } from "@/lib/staff-push";
import { getSupabaseAdmin } from "@/lib/supabase";

export type ShiftReminderResult = { reminded: number; skipped?: string };

/**
 * For one restaurant: send each rostered person a WhatsApp reminder and a
 * staff-page push notification (where they turned shift alerts on) when one
 * of their shifts starts within the configured minutes. Published weeks only;
 * skips people who have left, aren't employed that day or are on approved
 * leave. Each shift is claimed in staff_shift_reminders before sending and
 * released if both channels fail, so the next check retries while still in
 * time.
 */
export async function runShiftReminders(restaurantId: string, nowIso: string): Promise<ShiftReminderResult> {
  const admin = getSupabaseAdmin();
  if (!admin) return { reminded: 0, skipped: "database" };

  const settings = await getShiftReminderSettings(restaurantId);
  if (!settings.enabled) return { reminded: 0, skipped: "disabled" };

  const { data: restaurant } = await admin
    .from("restaurants")
    .select("name,country_code,currency_code,locale,phone_country_code,time_zone")
    .eq("id", restaurantId)
    .maybeSingle();
  const localized = restaurant as (Partial<RestaurantLocalization> & { name?: string; phone_country_code?: string | null }) | null;
  const { utcOffset } = getRestaurantLocalization(localized);
  const today = isoToLocal(nowIso, utcOffset).date;
  // A reminder window can reach past midnight into tomorrow's first shifts.
  const tomorrow = addDays(today, 1);

  const entries = (await getRosterEntries(restaurantId, today, tomorrow)).filter((entry) => entry.entry_kind === "shift");
  if (entries.length === 0) return { reminded: 0, skipped: "no_shifts" };

  const staffIds = [...new Set(entries.map((entry) => entry.staff_id))];
  const weeks = [...new Set([mondayOf(today), mondayOf(tomorrow)])];
  const [staffResult, weeksResult, leave, withPush] = await Promise.all([
    admin
      .from("staff_members")
      .select("id,full_name,phone,status,joining_date,leaving_date")
      .eq("restaurant_id", restaurantId)
      .in("id", staffIds),
    admin.from("staff_roster_weeks").select("week_start").eq("restaurant_id", restaurantId).in("week_start", weeks),
    getApprovedLeave(restaurantId, today, tomorrow),
    staffWithPush(admin, restaurantId, staffIds)
  ]);
  if (staffResult.error || weeksResult.error) throw new Error("Shift reminder lookup failed.");

  const published = new Set((weeksResult.data ?? []).map((row) => String(row.week_start)));
  if (published.size === 0) return { reminded: 0, skipped: "not_published" };

  const staff = new Map(
    ((staffResult.data ?? []) as Array<{
      id: string;
      full_name: string;
      phone: string | null;
      status: string;
      joining_date: string;
      leaving_date: string | null;
    }>).map((member) => [member.id, member])
  );
  const onLeave = (staffId: string, date: string) =>
    leave.some((request) => request.staff_id === staffId && request.start_date <= date && request.end_date >= date);

  const due = findDueShiftReminders({
    nowIso,
    minutes: settings.minutes,
    utcOffset,
    entries,
    eligible: (staffId, date) => {
      const member = staff.get(staffId);
      return Boolean(
        member &&
          (member.phone || withPush.has(staffId)) &&
          member.status !== "left" &&
          worksOn(member, date) &&
          published.has(mondayOf(date)) &&
          !onLeave(staffId, date)
      );
    }
  });
  if (due.length === 0) return { reminded: 0 };

  // Claim first so overlapping checks never send the same reminder twice.
  const { data: claimed, error: claimError } = await admin
    .from("staff_shift_reminders")
    .upsert(
      due.map((row) => ({ restaurant_id: restaurantId, staff_id: row.staffId, shift_start: row.shiftStartIso })),
      { onConflict: "restaurant_id,staff_id,shift_start", ignoreDuplicates: true }
    )
    .select("staff_id,shift_start");
  if (claimError) throw new Error("Shift reminder could not be recorded.");
  const claimedKeys = new Set(
    (claimed ?? []).map((row) => `${row.staff_id as string}|${new Date(row.shift_start as string).toISOString()}`)
  );

  const now = Date.parse(nowIso);
  let reminded = 0;
  for (const row of due) {
    if (!claimedKeys.has(`${row.staffId}|${row.shiftStartIso}`)) continue;
    const member = staff.get(row.staffId);
    if (!member) continue;
    const restaurantName = localized?.name ?? "work";
    const shiftStart = formatRestaurantTime(row.shiftStartIso, localized);
    const minutesUntil = Math.max(1, Math.ceil((Date.parse(row.shiftStartIso) - now) / 60_000));
    let delivered = false;
    if (member.phone) {
      try {
        const result = await sendRiderWhatsApp({
          restaurantId,
          phone: member.phone,
          phoneCountryCode: localized?.phone_country_code,
          message: shiftReminderMessage({ staffName: member.full_name, restaurantName, shiftStart, minutesUntil })
        });
        delivered = result.delivered;
      } catch {
        delivered = false;
      }
    }
    if (withPush.has(row.staffId)) {
      const pushed = await sendStaffPush({
        admin,
        restaurantId,
        staffId: row.staffId,
        payload: shiftReminderPushPayload({ restaurantName, shiftStart, minutesUntil, shiftStartIso: row.shiftStartIso })
      });
      delivered = delivered || pushed > 0;
    }
    if (delivered) {
      reminded += 1;
    } else {
      await admin
        .from("staff_shift_reminders")
        .delete()
        .eq("restaurant_id", restaurantId)
        .eq("staff_id", row.staffId)
        .eq("shift_start", row.shiftStartIso);
    }
  }
  return { reminded };
}
