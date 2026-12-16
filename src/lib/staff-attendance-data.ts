import "server-only";

import type { AttendanceSession, CafeLocation, ClockLocationMode, LocationStatus } from "@/lib/staff-attendance";
import { DEFAULT_ATTENDANCE_RADIUS_M } from "@/lib/staff-attendance";
import { DEFAULT_LATE_RULES, type LateRules } from "@/lib/staff-late";
import { DEFAULT_SHIFT_REMINDER_SETTINGS, type ShiftReminderSettings } from "@/lib/staff-shift-reminder";
import { getSupabaseAdmin } from "@/lib/supabase";

// Attendance reads. Callers must already have checked the session's role or
// resolved the staff link for this phone; every query is scoped by
// restaurant_id.

export const SESSION_COLUMNS =
  "id,staff_id,work_date,clock_in_at,clock_out_at,in_source,out_source,in_location_status,in_distance_m,out_location_status,out_distance_m";

function requireAdmin() {
  const admin = getSupabaseAdmin();
  if (!admin) throw new Error("Attendance is unavailable.");
  return admin;
}

export type CafeLocationInfo = {
  cafe: CafeLocation;
  /** Where the point comes from: set here, the restaurant's address pin, or nowhere. */
  source: "custom" | "restaurant" | null;
  radiusM: number;
  custom: { latitude: number; longitude: number } | null;
  /** Whether punches away from the cafe are only flagged or refused. */
  mode: ClockLocationMode;
};

type LateRulesRow = {
  daily_summary_enabled: boolean;
  late_alert_phones: string[] | null;
  late_alert_group_jid: string | null;
  late_alert_group_name: string | null;
  no_show_alerts_enabled: boolean | null;
  clock_punch_alerts_enabled: boolean | null;
  no_show_alert_minutes: number | null;
  late_alert_minutes: number | null;
  late_deduction_enabled: boolean | null;
  late_deduction_after_minutes: number | null;
  late_deduction_count: number | null;
  late_deduction_days: number | string | null;
  late_deduction_repeats: boolean | null;
};

/** The owner's late-arrival rules (defaults when none are saved). */
export async function getLateRules(restaurantId: string): Promise<LateRules> {
  const { data, error } = await requireAdmin()
    .from("staff_attendance_settings")
    .select(
      "daily_summary_enabled,late_alert_phones,late_alert_group_jid,late_alert_group_name,no_show_alerts_enabled,no_show_alert_minutes,clock_punch_alerts_enabled,late_alert_minutes,late_deduction_enabled,late_deduction_after_minutes,late_deduction_count,late_deduction_days,late_deduction_repeats"
    )
    .eq("restaurant_id", restaurantId)
    .maybeSingle();
  if (error) throw new Error("Late rules could not be loaded.");
  const row = data as LateRulesRow | null;
  if (!row) return { ...DEFAULT_LATE_RULES };
  return {
    dailySummaryEnabled: Boolean(row.daily_summary_enabled),
    alertPhones: row.late_alert_phones ?? [],
    alertGroupJid: row.late_alert_group_jid ?? null,
    alertGroupName: row.late_alert_group_name ?? null,
    noShowEnabled: row.no_show_alerts_enabled ?? DEFAULT_LATE_RULES.noShowEnabled,
    noShowMinutes: Number(row.no_show_alert_minutes ?? DEFAULT_LATE_RULES.noShowMinutes),
    punchAlertsEnabled: Boolean(row.clock_punch_alerts_enabled),
    alertMinutes: Number(row.late_alert_minutes ?? DEFAULT_LATE_RULES.alertMinutes),
    deductionEnabled: Boolean(row.late_deduction_enabled),
    deductionAfterMinutes: Number(row.late_deduction_after_minutes ?? DEFAULT_LATE_RULES.deductionAfterMinutes),
    deductionCount: Number(row.late_deduction_count ?? DEFAULT_LATE_RULES.deductionCount),
    deductionDays: Number(row.late_deduction_days ?? DEFAULT_LATE_RULES.deductionDays),
    deductionRepeats: row.late_deduction_repeats ?? DEFAULT_LATE_RULES.deductionRepeats
  };
}

/** Shift reminder settings (off when none are saved). */
export async function getShiftReminderSettings(restaurantId: string): Promise<ShiftReminderSettings> {
  const { data, error } = await requireAdmin()
    .from("staff_attendance_settings")
    .select("shift_reminders_enabled,shift_reminder_minutes")
    .eq("restaurant_id", restaurantId)
    .maybeSingle();
  if (error) throw new Error("Shift reminder settings could not be loaded.");
  if (!data) return { ...DEFAULT_SHIFT_REMINDER_SETTINGS };
  return {
    enabled: Boolean(data.shift_reminders_enabled),
    minutes: Number(data.shift_reminder_minutes ?? DEFAULT_SHIFT_REMINDER_SETTINGS.minutes)
  };
}

export async function getCafeLocation(restaurantId: string): Promise<CafeLocationInfo> {
  const admin = requireAdmin();
  const [settings, restaurant] = await Promise.all([
    admin
      .from("staff_attendance_settings")
      .select("latitude,longitude,radius_m,clock_location_mode")
      .eq("restaurant_id", restaurantId)
      .maybeSingle(),
    admin.from("restaurants").select("latitude,longitude").eq("id", restaurantId).maybeSingle()
  ]);
  if (settings.error || restaurant.error) throw new Error("Attendance settings could not be loaded.");
  const radiusM = Number(settings.data?.radius_m ?? DEFAULT_ATTENDANCE_RADIUS_M);
  const mode: ClockLocationMode = settings.data?.clock_location_mode === "require" ? "require" : "flag";
  const custom =
    settings.data?.latitude != null && settings.data?.longitude != null
      ? { latitude: Number(settings.data.latitude), longitude: Number(settings.data.longitude) }
      : null;
  if (custom) return { cafe: { ...custom, radiusM }, source: "custom", radiusM, custom, mode };
  const lat = restaurant.data?.latitude;
  const lng = restaurant.data?.longitude;
  if (lat != null && lng != null) {
    return {
      cafe: { latitude: Number(lat), longitude: Number(lng), radiusM },
      source: "restaurant",
      radiusM,
      custom: null,
      mode
    };
  }
  return { cafe: null, source: null, radiusM, custom: null, mode };
}

export async function getOpenSession(restaurantId: string, staffId: string): Promise<AttendanceSession | null> {
  const { data, error } = await requireAdmin()
    .from("staff_attendance_sessions")
    .select(SESSION_COLUMNS)
    .eq("restaurant_id", restaurantId)
    .eq("staff_id", staffId)
    .is("clock_out_at", null)
    .maybeSingle();
  if (error) throw new Error("Attendance could not be loaded.");
  return (data as AttendanceSession | null) ?? null;
}

/** Sessions whose work_date falls in the range, plus any still open. */
export async function getAttendanceSessions(
  restaurantId: string,
  fromDate: string,
  toDate: string,
  staffId?: string
): Promise<AttendanceSession[]> {
  let query = requireAdmin()
    .from("staff_attendance_sessions")
    .select(SESSION_COLUMNS)
    .eq("restaurant_id", restaurantId)
    .gte("work_date", fromDate)
    .lte("work_date", toDate);
  if (staffId) query = query.eq("staff_id", staffId);
  const { data, error } = await query.order("clock_in_at", { ascending: true }).limit(5000);
  if (error) throw new Error("Attendance could not be loaded.");
  return (data ?? []) as AttendanceSession[];
}

export async function getOpenSessions(restaurantId: string): Promise<AttendanceSession[]> {
  const { data, error } = await requireAdmin()
    .from("staff_attendance_sessions")
    .select(SESSION_COLUMNS)
    .eq("restaurant_id", restaurantId)
    .is("clock_out_at", null)
    .order("clock_in_at", { ascending: true })
    .limit(500);
  if (error) throw new Error("Attendance could not be loaded.");
  return (data ?? []) as AttendanceSession[];
}

export type AttendanceCorrection = {
  id: string;
  staff_id: string;
  action: "added" | "edited" | "clocked_out" | "removed";
  old_clock_in_at: string | null;
  old_clock_out_at: string | null;
  new_clock_in_at: string | null;
  new_clock_out_at: string | null;
  reason: string;
  created_at: string;
};

export async function getRecentCorrections(restaurantId: string, limit = 20): Promise<AttendanceCorrection[]> {
  const { data, error } = await requireAdmin()
    .from("staff_attendance_corrections")
    .select("id,staff_id,action,old_clock_in_at,old_clock_out_at,new_clock_in_at,new_clock_out_at,reason,created_at")
    .eq("restaurant_id", restaurantId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error("Attendance changes could not be loaded.");
  return (data ?? []) as AttendanceCorrection[];
}

export type ClockRequest = {
  id: string;
  staff_id: string;
  intent: "in" | "out";
  requested_at: string;
  session_id: string | null;
  latitude: number | null;
  longitude: number | null;
  accuracy_m: number | null;
  distance_m: number | null;
  location_status: LocationStatus;
  note: string | null;
  status: "pending" | "approved" | "rejected" | "cancelled";
};

export const CLOCK_REQUEST_COLUMNS =
  "id,staff_id,intent,requested_at,session_id,latitude,longitude,accuracy_m,distance_m,location_status,note,status";

/** Waiting "clock me in/out" requests, oldest first (one person: theirs only). */
export async function getPendingClockRequests(restaurantId: string, staffId?: string): Promise<ClockRequest[]> {
  let query = requireAdmin()
    .from("staff_clock_requests")
    .select(CLOCK_REQUEST_COLUMNS)
    .eq("restaurant_id", restaurantId)
    .eq("status", "pending");
  if (staffId) query = query.eq("staff_id", staffId);
  const { data, error } = await query.order("requested_at", { ascending: true }).limit(100);
  if (error) throw new Error("Clock requests could not be loaded.");
  return (data ?? []) as ClockRequest[];
}

/** The latest decided request for one person (to tell them the outcome). */
export async function getLatestDecidedClockRequest(restaurantId: string, staffId: string): Promise<ClockRequest | null> {
  const { data, error } = await requireAdmin()
    .from("staff_clock_requests")
    .select(CLOCK_REQUEST_COLUMNS)
    .eq("restaurant_id", restaurantId)
    .eq("staff_id", staffId)
    .in("status", ["approved", "rejected"])
    .order("decided_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) return null;
  return (data ?? null) as ClockRequest | null;
}
