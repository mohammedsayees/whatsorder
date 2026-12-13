import "server-only";

import { formatRestaurantTime } from "@/lib/date-time";
import { orderReference } from "@/lib/order-notifications";
import { sendStaffAlert, staffAlertHasTargets } from "@/lib/staff-alerts";
import { staffAlertNeedsRetry } from "@/lib/staff-team-alerts";
import { isStaleOpenSession } from "@/lib/staff-attendance";
import { getLateRules, getOpenSessions } from "@/lib/staff-attendance-data";
import {
  DEFAULT_BREAK_SETTINGS,
  breakOverrunMessage,
  findOverruns,
  minutesSince,
  riderTripMessage,
  type BreakAlertsMode,
  type BreakSettings,
  type StaffBreak
} from "@/lib/staff-breaks";
import { getSupabaseAdmin } from "@/lib/supabase";
import type { RestaurantLocalization } from "@/lib/types";

// Break reads and alerts. Callers must already have checked the session's
// role or resolved the staff link for this phone; every query is scoped by
// restaurant_id.

export const BREAK_COLUMNS =
  "id,staff_id,session_id,kind,reason,allowance_minutes,started_at,ended_at,ended_by,overrun_alerted_at";

/** A rider still counts as out with an order for at most this long after pickup. */
const RIDER_TRIP_MAX_HOURS = 3;

function requireAdmin() {
  const admin = getSupabaseAdmin();
  if (!admin) throw new Error("Attendance is unavailable.");
  return admin;
}

type RestaurantInfo = (Partial<RestaurantLocalization> & { name?: string; phone_country_code?: string | null }) | null;

async function getRestaurantInfo(restaurantId: string): Promise<RestaurantInfo> {
  const { data } = await requireAdmin()
    .from("restaurants")
    .select("name,country_code,currency_code,locale,phone_country_code,time_zone")
    .eq("id", restaurantId)
    .maybeSingle();
  return (data ?? null) as RestaurantInfo;
}

/** The owner's break settings (defaults when none are saved). */
export async function getBreakSettings(restaurantId: string): Promise<BreakSettings> {
  const { data, error } = await requireAdmin()
    .from("staff_attendance_settings")
    .select(
      "break_alerts_mode,break_allowance_minutes,errand_allowance_minutes,delivery_allowance_minutes,rider_trip_alerts_enabled"
    )
    .eq("restaurant_id", restaurantId)
    .maybeSingle();
  if (error) throw new Error("Break settings could not be loaded.");
  if (!data) return { ...DEFAULT_BREAK_SETTINGS };
  const mode = String(data.break_alerts_mode ?? DEFAULT_BREAK_SETTINGS.alertsMode);
  return {
    alertsMode: (["all", "overrun", "off"].includes(mode) ? mode : DEFAULT_BREAK_SETTINGS.alertsMode) as BreakAlertsMode,
    breakAllowanceMinutes: Number(data.break_allowance_minutes ?? DEFAULT_BREAK_SETTINGS.breakAllowanceMinutes),
    errandAllowanceMinutes: Number(data.errand_allowance_minutes ?? DEFAULT_BREAK_SETTINGS.errandAllowanceMinutes),
    deliveryAllowanceMinutes: Number(data.delivery_allowance_minutes ?? DEFAULT_BREAK_SETTINGS.deliveryAllowanceMinutes),
    riderTripAlertsEnabled: data.rider_trip_alerts_enabled ?? DEFAULT_BREAK_SETTINGS.riderTripAlertsEnabled
  };
}

/** The open break of an attendance session, if any. */
export async function getOpenBreak(restaurantId: string, sessionId: string): Promise<StaffBreak | null> {
  const { data, error } = await requireAdmin()
    .from("staff_attendance_breaks")
    .select(BREAK_COLUMNS)
    .eq("restaurant_id", restaurantId)
    .eq("session_id", sessionId)
    .is("ended_at", null)
    .maybeSingle();
  if (error) throw new Error("Breaks could not be loaded.");
  return (data as StaffBreak | null) ?? null;
}

/** Every break of these sessions. */
export async function getBreaksForSessions(restaurantId: string, sessionIds: ReadonlyArray<string>): Promise<StaffBreak[]> {
  if (sessionIds.length === 0) return [];
  const { data, error } = await requireAdmin()
    .from("staff_attendance_breaks")
    .select(BREAK_COLUMNS)
    .eq("restaurant_id", restaurantId)
    .in("session_id", [...new Set(sessionIds)].slice(0, 1000))
    .order("started_at", { ascending: true })
    .limit(5000);
  if (error) throw new Error("Breaks could not be loaded.");
  return (data ?? []) as StaffBreak[];
}

/** Staff linked to riders who picked up an order recently and haven't finished it. */
async function staffOutOnRiderTrips(restaurantId: string, nowIso: string): Promise<Set<string>> {
  const admin = requireAdmin();
  const { data: linked, error } = await admin
    .from("staff_members")
    .select("id,rider_id")
    .eq("restaurant_id", restaurantId)
    .not("rider_id", "is", null);
  if (error) throw new Error("Staff could not be loaded.");
  const byRider = new Map(((linked ?? []) as Array<{ id: string; rider_id: string }>).map((row) => [row.rider_id, row.id]));
  if (byRider.size === 0) return new Set();
  const since = new Date(Date.parse(nowIso) - RIDER_TRIP_MAX_HOURS * 3_600_000).toISOString();
  const { data: trips, error: tripError } = await admin
    .from("order_rider_assignments")
    .select("rider_id")
    .eq("restaurant_id", restaurantId)
    .in("rider_id", [...byRider.keys()])
    .gte("picked_up_at", since)
    .is("outcome", null);
  if (tripError) throw new Error("Rider trips could not be loaded.");
  return new Set(
    ((trips ?? []) as Array<{ rider_id: string }>)
      .map((trip) => byRider.get(trip.rider_id))
      .filter((id): id is string => Boolean(id))
  );
}

/**
 * Who is at the cafe now: clocked in (not a forgotten session), not on a
 * break or errand and not out with a delivery. Names, excluding one person.
 */
export async function getStaffAtCafe(restaurantId: string, nowIso: string, excludeStaffId?: string): Promise<string[]> {
  const sessions = (await getOpenSessions(restaurantId)).filter(
    (session) => !isStaleOpenSession(session, nowIso) && session.staff_id !== excludeStaffId
  );
  if (sessions.length === 0) return [];
  const admin = requireAdmin();
  const [openBreaks, onTrips, staffResult] = await Promise.all([
    admin
      .from("staff_attendance_breaks")
      .select("session_id")
      .eq("restaurant_id", restaurantId)
      .is("ended_at", null),
    staffOutOnRiderTrips(restaurantId, nowIso),
    admin
      .from("staff_members")
      .select("id,full_name")
      .eq("restaurant_id", restaurantId)
      .in(
        "id",
        sessions.map((session) => session.staff_id)
      )
  ]);
  if (openBreaks.error || staffResult.error) throw new Error("Staff on shift could not be loaded.");
  const away = new Set(((openBreaks.data ?? []) as Array<{ session_id: string }>).map((row) => row.session_id));
  const names = new Map(((staffResult.data ?? []) as Array<{ id: string; full_name: string }>).map((row) => [row.id, row.full_name]));
  return sessions
    .filter((session) => !away.has(session.id) && !onTrips.has(session.staff_id))
    .map((session) => names.get(session.staff_id) ?? "Staff");
}

export type BreakOverrunResult = { alerted: number; skipped?: string };

/**
 * For one restaurant: alert once for every open break or errand that is past
 * its allowance plus the grace (claimed before sending; released if every
 * send fails so the next check retries).
 */
export async function runBreakOverrunCheck(restaurantId: string, nowIso: string): Promise<BreakOverrunResult> {
  const admin = getSupabaseAdmin();
  if (!admin) return { alerted: 0, skipped: "database" };
  const settings = await getBreakSettings(restaurantId);
  if (settings.alertsMode === "off") return { alerted: 0, skipped: "disabled" };
  const rules = await getLateRules(restaurantId);
  if (!(await staffAlertHasTargets(restaurantId, rules))) return { alerted: 0, skipped: "no_targets" };

  const { data, error } = await admin
    .from("staff_attendance_breaks")
    .select(BREAK_COLUMNS)
    .eq("restaurant_id", restaurantId)
    .is("ended_at", null)
    .is("overrun_alerted_at", null)
    .limit(200);
  if (error) throw new Error("Break check lookup failed.");
  const overruns = findOverruns((data ?? []) as StaffBreak[], nowIso);
  if (overruns.length === 0) return { alerted: 0 };

  const { data: claimed, error: claimError } = await admin
    .from("staff_attendance_breaks")
    .update({ overrun_alerted_at: nowIso })
    .eq("restaurant_id", restaurantId)
    .in(
      "id",
      overruns.map((item) => item.id)
    )
    .is("ended_at", null)
    .is("overrun_alerted_at", null)
    .select("id");
  if (claimError) throw new Error("Break alert could not be recorded.");
  const claimedIds = new Set(((claimed ?? []) as Array<{ id: string }>).map((row) => row.id));
  const toAlert = overruns.filter((item) => claimedIds.has(item.id));
  if (toAlert.length === 0) return { alerted: 0 };

  const [restaurant, staffResult] = await Promise.all([
    getRestaurantInfo(restaurantId),
    admin
      .from("staff_members")
      .select("id,full_name")
      .eq("restaurant_id", restaurantId)
      .in(
        "id",
        toAlert.map((item) => item.staff_id)
      )
  ]);
  const names = new Map(((staffResult.data ?? []) as Array<{ id: string; full_name: string }>).map((row) => [row.id, row.full_name]));
  const message = breakOverrunMessage({
    restaurantName: restaurant?.name ?? "Staff",
    people: toAlert.map((item) => ({
      name: names.get(item.staff_id) ?? "A staff member",
      kind: item.kind,
      reason: item.reason,
      startedAt: formatRestaurantTime(item.started_at, restaurant),
      minutes: minutesSince(item.started_at, nowIso),
      allowanceMinutes: item.allowance_minutes
    }))
  });
  const result = await sendStaffAlert({
    restaurantId,
    rules,
    phoneCountryCode: restaurant?.phone_country_code,
    message,
    team: {
      kind: "break_overrun",
      title:
        toAlert.length === 1
          ? `⌛ ${names.get(toAlert[0].staff_id) ?? "A staff member"} is over their break time`
          : `⌛ ${toAlert.length} people are over their break time`,
      subjectStaffId: toAlert.length === 1 ? toAlert[0].staff_id : null,
      restaurantName: restaurant?.name,
      dedupeKey: `break_overrun:${toAlert
        .map((item) => item.id)
        .sort()
        .join(",")}`
    }
  });
  if (staffAlertNeedsRetry(result)) {
    await admin
      .from("staff_attendance_breaks")
      .update({ overrun_alerted_at: null })
      .eq("restaurant_id", restaurantId)
      .in(
        "id",
        toAlert.map((item) => item.id)
      );
    return { alerted: 0, skipped: "send_failed" };
  }
  return { alerted: toAlert.length };
}

/**
 * After a rider's picked up / delivered / could-not-deliver tap: when the
 * rider is a staff member who is clocked in, post it to the alert group
 * (owner's setting). Best effort; never throws.
 */
export async function notifyRiderTrip(input: {
  restaurantId: string;
  assignmentId: string;
  action: "picked_up" | "delivered" | "failed";
  nowIso: string;
}): Promise<boolean> {
  try {
    const admin = getSupabaseAdmin();
    if (!admin) return false;
    const settings = await getBreakSettings(input.restaurantId);
    if (!settings.riderTripAlertsEnabled) return false;
    const rules = await getLateRules(input.restaurantId);
    const groupOnly = { alertPhones: [], alertGroupJid: rules.alertGroupJid };
    if (!(await staffAlertHasTargets(input.restaurantId, groupOnly))) return false;

    const { data: assignment } = await admin
      .from("order_rider_assignments")
      .select("rider_id,order_id")
      .eq("restaurant_id", input.restaurantId)
      .eq("id", input.assignmentId)
      .maybeSingle();
    if (!assignment) return false;
    const { data: staff } = await admin
      .from("staff_members")
      .select("id,full_name")
      .eq("restaurant_id", input.restaurantId)
      .eq("rider_id", assignment.rider_id as string)
      .neq("status", "left")
      .limit(1)
      .maybeSingle();
    if (!staff) return false;
    const { data: session } = await admin
      .from("staff_attendance_sessions")
      .select("id")
      .eq("restaurant_id", input.restaurantId)
      .eq("staff_id", staff.id as string)
      .is("clock_out_at", null)
      .maybeSingle();
    if (!session) return false;

    const [restaurant, order] = await Promise.all([
      getRestaurantInfo(input.restaurantId),
      admin
        .from("orders")
        .select("delivery_area")
        .eq("restaurant_id", input.restaurantId)
        .eq("id", assignment.order_id as string)
        .maybeSingle()
    ]);
    const message = riderTripMessage({
      restaurantName: restaurant?.name ?? "Staff",
      staffName: staff.full_name as string,
      action: input.action,
      orderRef: orderReference(assignment.order_id as string),
      area: (order.data?.delivery_area as string | null | undefined) ?? null,
      time: formatRestaurantTime(input.nowIso, restaurant)
    });
    const result = await sendStaffAlert({
      restaurantId: input.restaurantId,
      rules: groupOnly,
      message,
      team: {
        kind: "rider_trip",
        title: `🛵 ${staff.full_name as string} ${
          input.action === "picked_up" ? "picked up" : input.action === "delivered" ? "delivered" : "couldn't deliver"
        } order #${orderReference(assignment.order_id as string)}`,
        subjectStaffId: staff.id as string,
        restaurantName: restaurant?.name
      }
    });
    return result.sent > 0;
  } catch {
    return false;
  }
}
