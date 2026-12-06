import "server-only";

import type { AttendanceSession, CafeLocation } from "@/lib/staff-attendance";
import { DEFAULT_ATTENDANCE_RADIUS_M } from "@/lib/staff-attendance";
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
};

export async function getCafeLocation(restaurantId: string): Promise<CafeLocationInfo> {
  const admin = requireAdmin();
  const [settings, restaurant] = await Promise.all([
    admin
      .from("staff_attendance_settings")
      .select("latitude,longitude,radius_m")
      .eq("restaurant_id", restaurantId)
      .maybeSingle(),
    admin.from("restaurants").select("latitude,longitude").eq("id", restaurantId).maybeSingle()
  ]);
  if (settings.error || restaurant.error) throw new Error("Attendance settings could not be loaded.");
  const radiusM = Number(settings.data?.radius_m ?? DEFAULT_ATTENDANCE_RADIUS_M);
  const custom =
    settings.data?.latitude != null && settings.data?.longitude != null
      ? { latitude: Number(settings.data.latitude), longitude: Number(settings.data.longitude) }
      : null;
  if (custom) return { cafe: { ...custom, radiusM }, source: "custom", radiusM, custom };
  const lat = restaurant.data?.latitude;
  const lng = restaurant.data?.longitude;
  if (lat != null && lng != null) {
    return { cafe: { latitude: Number(lat), longitude: Number(lng), radiusM }, source: "restaurant", radiusM, custom: null };
  }
  return { cafe: null, source: null, radiusM, custom: null };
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
