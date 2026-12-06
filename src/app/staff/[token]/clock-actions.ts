"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { formatRestaurantTime } from "@/lib/date-time";
import { getRestaurantLocalization } from "@/lib/localization";
import {
  LOCATION_STATUS_LABELS,
  classifyLocation,
  isFlaggedLocation,
  isoToLocal,
  parseReportedPosition
} from "@/lib/staff-attendance";
import { getCafeLocation, getOpenSession } from "@/lib/staff-attendance-data";
import { STAFF_DEVICE_COOKIE, STAFF_TOKEN_PATTERN, resolveStaffForDevice } from "@/lib/staff-portal-data";
import { getSupabaseAdmin } from "@/lib/supabase";
import type { RestaurantLocalization } from "@/lib/types";

export type ClockState = { error?: string; success?: string; warning?: string };

function field(formData: FormData, key: string, maxLength: number) {
  return String(formData.get(key) ?? "").trim().slice(0, maxLength);
}

/**
 * Clock in or out from the private staff link. Only works on the phone the
 * link is locked to. The punch is always recorded with where the phone said
 * it was; punches away from the cafe are flagged for the manager.
 */
export async function clockAction(_previous: ClockState, formData: FormData): Promise<ClockState> {
  const token = field(formData, "token", 80);
  const intent = field(formData, "intent", 10);
  if (!STAFF_TOKEN_PATTERN.test(token) || (intent !== "in" && intent !== "out")) {
    return { error: "Refresh the page and try again." };
  }

  const jar = await cookies();
  let staff: Awaited<ReturnType<typeof resolveStaffForDevice>>;
  try {
    staff = await resolveStaffForDevice(token, jar.get(STAFF_DEVICE_COOKIE)?.value);
  } catch {
    return { error: "Something went wrong. Please try again." };
  }
  if (!staff) return { error: "This link isn't active on this phone. Ask your manager." };

  const admin = getSupabaseAdmin();
  if (!admin) return { error: "Something went wrong. Please try again." };

  const [cafeInfo, restaurantResult] = await Promise.all([
    getCafeLocation(staff.restaurantId),
    admin
      .from("restaurants")
      .select("country_code,currency_code,locale,phone_country_code,time_zone")
      .eq("id", staff.restaurantId)
      .maybeSingle()
  ]);
  const restaurant = (restaurantResult.data ?? null) as Partial<RestaurantLocalization> | null;
  const { utcOffset } = getRestaurantLocalization(restaurant);

  const position = parseReportedPosition({
    latitude: field(formData, "latitude", 30),
    longitude: field(formData, "longitude", 30),
    accuracy: field(formData, "accuracy", 30)
  });
  const location = classifyLocation(cafeInfo.cafe, position);
  const now = new Date().toISOString();
  const prefix = intent === "in" ? "in" : "out";
  const punch = {
    [`${prefix}_latitude`]: position?.latitude ?? null,
    [`${prefix}_longitude`]: position?.longitude ?? null,
    [`${prefix}_accuracy_m`]: position?.accuracyM ?? null,
    [`${prefix}_distance_m`]: location.distanceM,
    [`${prefix}_location_status`]: location.status
  };

  if (intent === "in") {
    const { error } = await admin.from("staff_attendance_sessions").insert({
      restaurant_id: staff.restaurantId,
      staff_id: staff.staffId,
      work_date: isoToLocal(now, utcOffset).date,
      clock_in_at: now,
      in_source: "staff_link",
      ...punch
    });
    if (error) {
      return {
        error: error.code === "23505" ? "You're already clocked in." : "Couldn't clock you in. Please try again."
      };
    }
  } else {
    const open = await getOpenSession(staff.restaurantId, staff.staffId);
    if (!open) return { error: "You're not clocked in." };
    if (Date.parse(now) <= Date.parse(open.clock_in_at)) return { error: "Please wait a moment and try again." };
    const { data, error } = await admin
      .from("staff_attendance_sessions")
      .update({ clock_out_at: now, out_source: "staff_link", ...punch })
      .eq("id", open.id)
      .eq("restaurant_id", staff.restaurantId)
      .eq("staff_id", staff.staffId)
      .is("clock_out_at", null)
      .select("id");
    if (error) return { error: "Couldn't clock you out. Please try again." };
    if (!data || data.length === 0) return { error: "You're not clocked in." };
  }

  revalidatePath(`/staff/${token}`);
  const time = formatRestaurantTime(now, restaurant);
  const success = intent === "in" ? `Clocked in at ${time}.` : `Clocked out at ${time}.`;
  if (isFlaggedLocation(location.status)) {
    return {
      success,
      warning:
        location.status === "unavailable"
          ? "Your location wasn't shared, so your manager will check this punch. Allow location for this page next time."
          : `${LOCATION_STATUS_LABELS[location.status]}${
              location.distanceM !== null ? ` (about ${location.distanceM} m away)` : ""
            }. Your manager will check this punch.`
    };
  }
  return { success };
}
