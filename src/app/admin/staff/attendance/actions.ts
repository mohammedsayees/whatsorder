"use server";

import { revalidatePath } from "next/cache";
import { getRestaurantLocalization } from "@/lib/localization";
import { STAFF_MANAGEMENT_ROLES, STAFF_SALARY_ROLES } from "@/lib/staff";
import { parseLateRules } from "@/lib/staff-late";
import { BREAK_ALERT_MODE_LABELS, parseBreakSettings } from "@/lib/staff-breaks";
import { normalizeCustomerPhone } from "@/lib/whatsapp";
import { listWhatsAppWebGroups } from "@/lib/whatsapp-integration";
import {
  LOCATION_STATUS_LABELS,
  fromLocalInputValue,
  isoToLocal,
  parseReportedPosition,
  rangesOverlap,
  type AttendanceSession
} from "@/lib/staff-attendance";
import { CLOCK_REQUEST_COLUMNS, SESSION_COLUMNS, type ClockRequest } from "@/lib/staff-attendance-data";
import { closeChecklistRuns } from "@/lib/staff-checklist-data";
import { worksOn } from "@/lib/staff-roster";
import { requireRestaurantRole } from "@/lib/super-admin-auth";
import { getSupabaseAdmin } from "@/lib/supabase";

// Manager attendance writes. Every change to a punch needs a reason and is
// written to staff_attendance_corrections. All queries are scoped by the
// session's restaurant_id.

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type AttendanceFormState = { error?: string; success?: string };

function field(formData: FormData, key: string, maxLength: number) {
  return String(formData.get(key) ?? "").trim().slice(0, maxLength);
}

function managers() {
  return requireRestaurantRole([...STAFF_MANAGEMENT_ROLES]);
}

function revalidateAttendance() {
  revalidatePath("/admin/staff/attendance");
}

/** A manager clocked someone out: record their checklists as they stand. Best effort. */
async function closeChecklistsForManagerClockOut(input: {
  restaurantId: string;
  staffId: string;
  sessionId: string;
  workDate: string;
  clockInAt: string;
  closedAt: string;
}) {
  try {
    await closeChecklistRuns({ ...input, skipReason: null, closedBy: "manager" });
  } catch {
    // The checklist stays open; the clock-out is what matters.
  }
}

export async function saveAttendanceSettingsAction(
  _previous: AttendanceFormState,
  formData: FormData
): Promise<AttendanceFormState> {
  const session = await managers();
  const admin = getSupabaseAdmin();
  if (!admin) return { error: "Attendance is unavailable." };

  const latitudeRaw = field(formData, "latitude", 30);
  const longitudeRaw = field(formData, "longitude", 30);
  let point: { latitude: number; longitude: number } | null = null;
  if (latitudeRaw || longitudeRaw) {
    const parsed = parseReportedPosition({ latitude: latitudeRaw, longitude: longitudeRaw, accuracy: "" });
    if (!parsed) return { error: "Enter a valid latitude and longitude, or use this phone's location." };
    point = { latitude: parsed.latitude, longitude: parsed.longitude };
  }
  const radius = Number(field(formData, "radius_m", 6) || "100");
  if (!Number.isInteger(radius) || radius < 25 || radius > 2000) {
    return { error: "The radius must be between 25 and 2000 metres." };
  }
  const mode = field(formData, "clock_location_mode", 10) === "require" ? "require" : "flag";
  if (mode === "require" && !point) {
    const { data: pin } = await admin
      .from("restaurants")
      .select("latitude,longitude")
      .eq("id", session.restaurantId)
      .maybeSingle();
    if (pin?.latitude == null || pin?.longitude == null) {
      return { error: "Set the cafe location before requiring staff to be at the cafe." };
    }
  }

  const { error } = await admin.from("staff_attendance_settings").upsert(
    {
      restaurant_id: session.restaurantId,
      latitude: point?.latitude ?? null,
      longitude: point?.longitude ?? null,
      radius_m: radius,
      clock_location_mode: mode,
      updated_by_user_id: session.userId,
      updated_at: new Date().toISOString()
    },
    { onConflict: "restaurant_id" }
  );
  if (error) return { error: "The cafe location could not be saved. Please try again." };
  revalidateAttendance();
  return {
    success:
      mode === "require"
        ? "Saved. Staff now have to be at the cafe to clock in or out."
        : "Saved. Punches away from the cafe are flagged, not blocked."
  };
}

/** Owner only: late-arrival alerts and the optional payroll deduction. */
export async function saveLateRulesAction(_previous: AttendanceFormState, formData: FormData): Promise<AttendanceFormState> {
  const session = await requireRestaurantRole([...STAFF_SALARY_ROLES]);
  const admin = getSupabaseAdmin();
  if (!admin) return { error: "Attendance is unavailable." };
  const countryCode = session.restaurant.phone_country_code ?? "971";
  const parsed = parseLateRules(
    {
      phones: formData.getAll("alert_phone").map((value) => String(value).slice(0, 30)),
      groupJid: field(formData, "alert_group_jid", 60),
      groupName: field(formData, "alert_group_name", 100),
      noShowEnabled: formData.get("no_show_enabled") === "on",
      noShowMinutes: field(formData, "no_show_minutes", 4),
      punchAlertsEnabled: formData.get("punch_alerts_enabled") === "on",
      alertMinutes: field(formData, "alert_minutes", 4),
      deductionEnabled: formData.get("deduction_enabled") === "on",
      deductionAfterMinutes: field(formData, "deduction_after_minutes", 4),
      deductionCount: field(formData, "deduction_count", 3),
      deductionDays: field(formData, "deduction_days", 4),
      deductionRepeats: formData.get("deduction_repeats") === "on"
    },
    (value) => normalizeCustomerPhone(value, countryCode)
  );
  if (!parsed.ok) return { error: parsed.error };
  const rules = parsed.value;

  const { error } = await admin.from("staff_attendance_settings").upsert(
    {
      restaurant_id: session.restaurantId,
      late_alert_phones: rules.alertPhones,
      late_alert_minutes: rules.alertMinutes,
      late_alert_group_jid: rules.alertGroupJid,
      late_alert_group_name: rules.alertGroupName,
      no_show_alerts_enabled: rules.noShowEnabled,
      no_show_alert_minutes: rules.noShowMinutes,
      clock_punch_alerts_enabled: rules.punchAlertsEnabled,
      late_deduction_enabled: rules.deductionEnabled,
      late_deduction_after_minutes: rules.deductionAfterMinutes,
      late_deduction_count: rules.deductionCount,
      late_deduction_days: rules.deductionDays,
      late_deduction_repeats: rules.deductionRepeats,
      updated_by_user_id: session.userId,
      updated_at: new Date().toISOString()
    },
    { onConflict: "restaurant_id" }
  );
  if (error) return { error: "The late rules could not be saved. Please try again." };
  revalidateAttendance();
  revalidatePath("/admin/staff/payroll");
  return { success: "Late rules saved." };
}

/**
 * Owner only: what the alert group sees about breaks, errands and staff
 * delivery trips, and how long a break may last. (Managers can't quieten the
 * reporting on themselves.)
 */
export async function saveBreakSettingsAction(_previous: AttendanceFormState, formData: FormData): Promise<AttendanceFormState> {
  const session = await requireRestaurantRole([...STAFF_SALARY_ROLES]);
  const admin = getSupabaseAdmin();
  if (!admin) return { error: "Attendance is unavailable." };
  const parsed = parseBreakSettings({
    alertsMode: field(formData, "break_alerts_mode", 10),
    breakAllowanceMinutes: field(formData, "break_allowance_minutes", 4),
    errandAllowanceMinutes: field(formData, "errand_allowance_minutes", 4),
    deliveryAllowanceMinutes: field(formData, "delivery_allowance_minutes", 4),
    riderTripAlertsEnabled: formData.get("rider_trip_alerts_enabled") === "on"
  });
  if (!parsed.ok) return { error: parsed.error };
  const settings = parsed.value;
  const { error } = await admin.from("staff_attendance_settings").upsert(
    {
      restaurant_id: session.restaurantId,
      break_alerts_mode: settings.alertsMode,
      break_allowance_minutes: settings.breakAllowanceMinutes,
      errand_allowance_minutes: settings.errandAllowanceMinutes,
      delivery_allowance_minutes: settings.deliveryAllowanceMinutes,
      rider_trip_alerts_enabled: settings.riderTripAlertsEnabled,
      updated_by_user_id: session.userId,
      updated_at: new Date().toISOString()
    },
    { onConflict: "restaurant_id" }
  );
  if (error) return { error: "The break settings could not be saved. Please try again." };
  revalidateAttendance();
  return { success: `Saved. Group sees: ${BREAK_ALERT_MODE_LABELS[settings.alertsMode].toLowerCase()}.` };
}

export type WhatsAppGroupsState = {
  error?: string;
  groups?: Array<{ id: string; name: string; size: number }>;
};

/** Owner only: groups the restaurant's WhatsApp number is in, to pick an alert group. */
export async function loadWhatsAppGroupsAction(): Promise<WhatsAppGroupsState> {
  const session = await requireRestaurantRole([...STAFF_SALARY_ROLES]);
  const result = await listWhatsAppWebGroups(session.restaurantId);
  if (!result.ok) return { error: result.error };
  if (result.groups.length === 0) {
    return { error: "This WhatsApp number isn't in any groups yet. Add it to the staff group, then try again." };
  }
  return { groups: result.groups };
}

async function staffSessions(restaurantId: string, staffId: string, aroundIso: string) {
  // Sessions starting within 2 days either side are enough to find overlaps.
  const from = new Date(Date.parse(aroundIso) - 2 * 86_400_000).toISOString();
  const to = new Date(Date.parse(aroundIso) + 2 * 86_400_000).toISOString();
  const { data, error } = await (getSupabaseAdmin() as NonNullable<ReturnType<typeof getSupabaseAdmin>>)
    .from("staff_attendance_sessions")
    .select(SESSION_COLUMNS)
    .eq("restaurant_id", restaurantId)
    .eq("staff_id", staffId)
    .gte("clock_in_at", from)
    .lte("clock_in_at", to);
  if (error) throw new Error("Attendance could not be loaded.");
  return (data ?? []) as AttendanceSession[];
}

function readTimes(formData: FormData, utcOffset: string) {
  const inRaw = field(formData, "clock_in", 20);
  const outRaw = field(formData, "clock_out", 20);
  const clockIn = fromLocalInputValue(inRaw, utcOffset);
  const clockOut = outRaw ? fromLocalInputValue(outRaw, utcOffset) : null;
  if (!clockIn) return { error: "Enter the clock-in date and time." } as const;
  if (outRaw && !clockOut) return { error: "Enter a valid clock-out time." } as const;
  if (clockOut && Date.parse(clockOut) <= Date.parse(clockIn)) {
    return { error: "Clock-out must be after clock-in." } as const;
  }
  const now = Date.now() + 60_000;
  if (Date.parse(clockIn) > now || (clockOut && Date.parse(clockOut) > now)) {
    return { error: "Times can't be in the future." } as const;
  }
  return { clockIn, clockOut } as const;
}

/** Record attendance the staff member forgot to punch (or punch for them). */
export async function addAttendanceSessionAction(
  _previous: AttendanceFormState,
  formData: FormData
): Promise<AttendanceFormState> {
  const session = await managers();
  const admin = getSupabaseAdmin();
  if (!admin) return { error: "Attendance is unavailable." };
  const { utcOffset } = getRestaurantLocalization(session.restaurant);

  const staffId = field(formData, "staff_id", 80);
  const reason = field(formData, "reason", 300);
  if (!UUID_PATTERN.test(staffId)) return { error: "Choose a staff member." };
  if (!reason) return { error: "Give a reason, like 'Forgot to clock in'." };
  const times = readTimes(formData, utcOffset);
  if ("error" in times) return { error: times.error };

  const { data: member } = await admin
    .from("staff_members")
    .select("id,joining_date,leaving_date")
    .eq("id", staffId)
    .eq("restaurant_id", session.restaurantId)
    .maybeSingle();
  if (!member) return { error: "Staff member not found." };
  const workDate = isoToLocal(times.clockIn, utcOffset).date;
  if (!worksOn(member as { joining_date: string; leaving_date: string | null }, workDate)) {
    return { error: "They weren't employed on that date." };
  }

  const existing = await staffSessions(session.restaurantId, staffId, times.clockIn);
  if (existing.some((other) => rangesOverlap({ start: times.clockIn, end: times.clockOut }, { start: other.clock_in_at, end: other.clock_out_at }))) {
    return { error: "This overlaps attendance already recorded for them." };
  }

  const { data, error } = await admin
    .from("staff_attendance_sessions")
    .insert({
      restaurant_id: session.restaurantId,
      staff_id: staffId,
      work_date: workDate,
      clock_in_at: times.clockIn,
      clock_out_at: times.clockOut,
      in_source: "manager",
      out_source: times.clockOut ? "manager" : null
    })
    .select("id")
    .single();
  if (error || !data) {
    return {
      error: error?.code === "23505" ? "They are already clocked in. Fix that session instead." : "Couldn't save. Please try again."
    };
  }
  await admin.from("staff_attendance_corrections").insert({
    restaurant_id: session.restaurantId,
    staff_id: staffId,
    session_id: data.id,
    action: "added",
    new_clock_in_at: times.clockIn,
    new_clock_out_at: times.clockOut,
    reason,
    corrected_by_user_id: session.userId
  });

  revalidateAttendance();
  return { success: "Attendance added." };
}

/** Change a session's times (including clocking out someone who forgot). */
export async function editAttendanceSessionAction(
  _previous: AttendanceFormState,
  formData: FormData
): Promise<AttendanceFormState> {
  const session = await managers();
  const admin = getSupabaseAdmin();
  if (!admin) return { error: "Attendance is unavailable." };
  const { utcOffset } = getRestaurantLocalization(session.restaurant);

  const sessionId = field(formData, "session_id", 80);
  const reason = field(formData, "reason", 300);
  if (!UUID_PATTERN.test(sessionId)) return { error: "Refresh and try again." };
  if (!reason) return { error: "Give a reason for the change." };
  const times = readTimes(formData, utcOffset);
  if ("error" in times) return { error: times.error };

  const { data: current } = await admin
    .from("staff_attendance_sessions")
    .select(SESSION_COLUMNS)
    .eq("id", sessionId)
    .eq("restaurant_id", session.restaurantId)
    .maybeSingle();
  const before = current as AttendanceSession | null;
  if (!before) return { error: "That attendance record no longer exists." };
  if (before.clock_out_at && !times.clockOut) {
    return { error: "Enter the clock-out time. A finished session can't be reopened." };
  }
  if (before.clock_in_at === times.clockIn && before.clock_out_at === times.clockOut) {
    return { error: "Nothing changed." };
  }

  const existing = await staffSessions(session.restaurantId, before.staff_id, times.clockIn);
  if (
    existing.some(
      (other) =>
        other.id !== sessionId &&
        rangesOverlap({ start: times.clockIn, end: times.clockOut }, { start: other.clock_in_at, end: other.clock_out_at })
    )
  ) {
    return { error: "This overlaps other attendance recorded for them." };
  }

  const clockingOut = !before.clock_out_at && Boolean(times.clockOut);
  const { error } = await admin
    .from("staff_attendance_sessions")
    .update({
      clock_in_at: times.clockIn,
      clock_out_at: times.clockOut,
      work_date: isoToLocal(times.clockIn, utcOffset).date,
      out_source: times.clockOut ? (before.clock_out_at === times.clockOut ? before.out_source : "manager") : null
    })
    .eq("id", sessionId)
    .eq("restaurant_id", session.restaurantId);
  if (error) return { error: "Couldn't save. Please try again." };

  await admin.from("staff_attendance_corrections").insert({
    restaurant_id: session.restaurantId,
    staff_id: before.staff_id,
    session_id: sessionId,
    action: clockingOut && before.clock_in_at === times.clockIn ? "clocked_out" : "edited",
    old_clock_in_at: before.clock_in_at,
    old_clock_out_at: before.clock_out_at,
    new_clock_in_at: times.clockIn,
    new_clock_out_at: times.clockOut,
    reason,
    corrected_by_user_id: session.userId
  });
  if (clockingOut && times.clockOut) {
    await closeChecklistsForManagerClockOut({
      restaurantId: session.restaurantId,
      staffId: before.staff_id,
      sessionId,
      workDate: isoToLocal(times.clockIn, utcOffset).date,
      clockInAt: times.clockIn,
      closedAt: times.clockOut
    });
  }

  revalidateAttendance();
  return { success: "Saved." };
}

export async function removeAttendanceSessionAction(
  _previous: AttendanceFormState,
  formData: FormData
): Promise<AttendanceFormState> {
  const session = await managers();
  const admin = getSupabaseAdmin();
  if (!admin) return { error: "Attendance is unavailable." };
  const sessionId = field(formData, "session_id", 80);
  const reason = field(formData, "reason", 300);
  if (!UUID_PATTERN.test(sessionId)) return { error: "Refresh and try again." };
  if (!reason) return { error: "Give a reason for removing it." };

  const { data, error } = await admin
    .from("staff_attendance_sessions")
    .delete()
    .eq("id", sessionId)
    .eq("restaurant_id", session.restaurantId)
    .select("id,staff_id,clock_in_at,clock_out_at");
  if (error) return { error: "Couldn't remove it. Please try again." };
  const removed = (data ?? [])[0] as
    | { id: string; staff_id: string; clock_in_at: string; clock_out_at: string | null }
    | undefined;
  if (!removed) return { error: "That attendance record no longer exists." };

  await admin.from("staff_attendance_corrections").insert({
    restaurant_id: session.restaurantId,
    staff_id: removed.staff_id,
    session_id: removed.id,
    action: "removed",
    old_clock_in_at: removed.clock_in_at,
    old_clock_out_at: removed.clock_out_at,
    reason,
    corrected_by_user_id: session.userId
  });

  revalidateAttendance();
  return { success: "Removed." };
}

/**
 * Approve or reject a staff "clock me in/out" request (made when the location
 * rule blocked their punch). Approving records the punch at the time they
 * asked, marked as added by a manager, and logs a correction.
 */
export async function decideClockRequestAction(
  _previous: AttendanceFormState,
  formData: FormData
): Promise<AttendanceFormState> {
  const session = await managers();
  const admin = getSupabaseAdmin();
  if (!admin) return { error: "Attendance is unavailable." };
  const { utcOffset } = getRestaurantLocalization(session.restaurant);
  const requestId = field(formData, "request_id", 80);
  const decision = field(formData, "decision", 10);
  if (!UUID_PATTERN.test(requestId) || (decision !== "approve" && decision !== "reject")) {
    return { error: "Refresh and try again." };
  }

  const { data } = await admin
    .from("staff_clock_requests")
    .select(CLOCK_REQUEST_COLUMNS)
    .eq("id", requestId)
    .eq("restaurant_id", session.restaurantId)
    .maybeSingle();
  const request = data as ClockRequest | null;
  if (!request || request.status !== "pending") return { error: "This request was already handled." };
  if (decision === "approve" && request.intent === "in") {
    const nearby = await staffSessions(session.restaurantId, request.staff_id, request.requested_at);
    if (nearby.some((other) => rangesOverlap({ start: request.requested_at, end: null }, { start: other.clock_in_at, end: other.clock_out_at }))) {
      return { error: "This overlaps attendance already recorded for them. Reject it, or fix the day view." };
    }
  }

  // Claim it first, so two managers can't both approve it.
  const decidedAt = new Date().toISOString();
  const { data: claimed, error: claimError } = await admin
    .from("staff_clock_requests")
    .update({
      status: decision === "approve" ? "approved" : "rejected",
      decided_by_user_id: session.userId,
      decided_at: decidedAt
    })
    .eq("id", requestId)
    .eq("restaurant_id", session.restaurantId)
    .eq("status", "pending")
    .select("id");
  if (claimError) return { error: "Couldn't save. Please try again." };
  if (!claimed || claimed.length === 0) return { error: "This request was already handled." };
  if (decision === "reject") {
    revalidateAttendance();
    return { success: "Rejected." };
  }

  const reason = `Approved clock-${request.intent} request (${LOCATION_STATUS_LABELS[request.location_status].toLowerCase()}${
    request.distance_m !== null ? `, ${Math.round(request.distance_m)} m away` : ""
  })`;
  const location = (prefix: "in" | "out") => ({
    [`${prefix}_latitude`]: request.latitude,
    [`${prefix}_longitude`]: request.longitude,
    [`${prefix}_accuracy_m`]: request.accuracy_m,
    [`${prefix}_distance_m`]: request.distance_m,
    [`${prefix}_location_status`]: request.location_status
  });
  const undo = async () => {
    await admin
      .from("staff_clock_requests")
      .update({ status: "pending", decided_by_user_id: null, decided_at: null })
      .eq("id", requestId)
      .eq("restaurant_id", session.restaurantId);
  };

  if (request.intent === "in") {
    const { data: created, error } = await admin
      .from("staff_attendance_sessions")
      .insert({
        restaurant_id: session.restaurantId,
        staff_id: request.staff_id,
        work_date: isoToLocal(request.requested_at, utcOffset).date,
        clock_in_at: request.requested_at,
        in_source: "manager",
        ...location("in")
      })
      .select("id")
      .single();
    if (error || !created) {
      await undo();
      return {
        error: error?.code === "23505" ? "They're already clocked in. Reject this request instead." : "Couldn't save. Please try again."
      };
    }
    await admin.from("staff_clock_requests").update({ session_id: created.id }).eq("id", requestId).eq("restaurant_id", session.restaurantId);
    await admin.from("staff_attendance_corrections").insert({
      restaurant_id: session.restaurantId,
      staff_id: request.staff_id,
      session_id: created.id,
      action: "added",
      new_clock_in_at: request.requested_at,
      reason,
      corrected_by_user_id: session.userId
    });
  } else {
    const { data: updated, error } = await admin
      .from("staff_attendance_sessions")
      .update({ clock_out_at: request.requested_at, out_source: "manager", ...location("out") })
      .eq("id", request.session_id as string)
      .eq("restaurant_id", session.restaurantId)
      .eq("staff_id", request.staff_id)
      .is("clock_out_at", null)
      .lt("clock_in_at", request.requested_at)
      .select("id,clock_in_at,work_date");
    const closed = (updated ?? [])[0] as { id: string; clock_in_at: string; work_date: string } | undefined;
    if (error || !closed) {
      await undo();
      return { error: "That shift is no longer open. Fix it in the day view and reject this request." };
    }
    await admin.from("staff_attendance_corrections").insert({
      restaurant_id: session.restaurantId,
      staff_id: request.staff_id,
      session_id: closed.id,
      action: "clocked_out",
      old_clock_in_at: closed.clock_in_at,
      new_clock_in_at: closed.clock_in_at,
      new_clock_out_at: request.requested_at,
      reason,
      corrected_by_user_id: session.userId
    });
    await closeChecklistsForManagerClockOut({
      restaurantId: session.restaurantId,
      staffId: request.staff_id,
      sessionId: closed.id,
      workDate: closed.work_date,
      clockInAt: closed.clock_in_at,
      closedAt: request.requested_at
    });
  }

  revalidateAttendance();
  return { success: request.intent === "in" ? "Approved: clocked in." : "Approved: clocked out." };
}
