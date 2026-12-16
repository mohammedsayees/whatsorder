"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { formatRestaurantTime } from "@/lib/date-time";
import { getRestaurantLocalization } from "@/lib/localization";
import {
  ATTENDANCE_GRACE_MINUTES,
  LOCATION_STATUS_LABELS,
  blockedClockMessage,
  classifyLocation,
  clockLocationDecision,
  clockRequestAlert,
  fromLocalInputValue,
  isFlaggedLocation,
  isoToLocal,
  parseLocationError,
  parseReportedPosition,
  punchAlertMessage,
  selfReportedClockOutMessage,
  type ClockBlockReason
} from "@/lib/staff-attendance";
import { getAttendanceSessions, getCafeLocation, getLateRules, getOpenSession } from "@/lib/staff-attendance-data";
import { firstShiftStartIso, lateAlertMessage, lateMinutesAt, lateWarningText } from "@/lib/staff-late";
import { sendStaffAlert, staffAlertHasTargets } from "@/lib/staff-alerts";
import { CHECKLIST_SKIP_REASON_MAX, checklistMissedAlertMessage, type ChecklistOutcome } from "@/lib/staff-checklist";
import { closeChecklistRuns, getChecklistAlertsEnabled } from "@/lib/staff-checklist-data";
import { shortDate } from "@/lib/staff-roster";
import { getRosterEntries } from "@/lib/staff-roster-data";
import { STAFF_DEVICE_COOKIE, STAFF_TOKEN_PATTERN, resolveStaffForDevice } from "@/lib/staff-portal-data";
import { getSupabaseAdmin } from "@/lib/supabase";
import type { RestaurantLocalization } from "@/lib/types";

export type ClockState = {
  error?: string;
  success?: string;
  warning?: string;
  /** Set when the location rule refused the punch: the person can ask a manager. */
  blocked?: { intent: "in" | "out"; reason: ClockBlockReason };
};

export type ClockRequestState = { error?: string; success?: string };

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
      .select("name,country_code,currency_code,locale,phone_country_code,time_zone")
      .eq("id", staff.restaurantId)
      .maybeSingle()
  ]);
  const restaurant = (restaurantResult.data ?? null) as (Partial<RestaurantLocalization> & { name?: string }) | null;
  const { utcOffset } = getRestaurantLocalization(restaurant);

  const position = parseReportedPosition({
    latitude: field(formData, "latitude", 30),
    longitude: field(formData, "longitude", 30),
    accuracy: field(formData, "accuracy", 30)
  });
  const location = classifyLocation(cafeInfo.cafe, position);
  const decision = clockLocationDecision({
    mode: cafeInfo.mode === "require" ? "require" : "flag",
    status: location.status,
    distanceM: location.distanceM,
    accuracyM: position?.accuracyM ?? null,
    radiusM: cafeInfo.radiusM
  });
  if (!decision.allowed) {
    return {
      error: blockedClockMessage({
        reason: decision.reason,
        intent,
        distanceM: location.distanceM,
        locationError: parseLocationError(field(formData, "location_error", 20))
      }),
      blocked: { intent, reason: decision.reason }
    };
  }
  const now = new Date().toISOString();
  const prefix = intent === "in" ? "in" : "out";
  const punch = {
    [`${prefix}_latitude`]: position?.latitude ?? null,
    [`${prefix}_longitude`]: position?.longitude ?? null,
    [`${prefix}_accuracy_m`]: position?.accuracyM ?? null,
    [`${prefix}_distance_m`]: location.distanceM,
    [`${prefix}_location_status`]: location.status
  };

  let lateWarning: string | null = null;
  let lateAlerted = false;
  let checklistOutcomes: ChecklistOutcome[] = [];
  const skipReason = field(formData, "checklist_skip_reason", CHECKLIST_SKIP_REASON_MAX) || null;
  if (intent === "in") {
    const workDate = isoToLocal(now, utcOffset).date;
    const { error } = await admin.from("staff_attendance_sessions").insert({
      restaurant_id: staff.restaurantId,
      staff_id: staff.staffId,
      work_date: workDate,
      clock_in_at: now,
      in_source: "staff_link",
      ...punch
    });
    if (error) {
      return {
        error: error.code === "23505" ? "You're already clocked in." : "Couldn't clock you in. Please try again."
      };
    }
    ({ warning: lateWarning, alerted: lateAlerted } = await checkLateClockIn({
      restaurantId: staff.restaurantId,
      staffId: staff.staffId,
      staffName: staff.fullName,
      workDate,
      nowIso: now,
      utcOffset,
      restaurant
    }));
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
    // Record the shift's checklists. Never fails the punch.
    try {
      checklistOutcomes = await closeChecklistRuns({
        restaurantId: staff.restaurantId,
        staffId: staff.staffId,
        sessionId: open.id,
        workDate: open.work_date,
        clockInAt: open.clock_in_at,
        skipReason,
        closedBy: "staff",
        closedAt: now
      });
    } catch {
      checklistOutcomes = [];
    }
  }

  // The punch went through, so any waiting "clock me in/out" request is moot.
  await admin
    .from("staff_clock_requests")
    .update({ status: "cancelled" })
    .eq("restaurant_id", staff.restaurantId)
    .eq("staff_id", staff.staffId)
    .eq("status", "pending");

  revalidatePath(`/staff/${token}`);
  const time = formatRestaurantTime(now, restaurant);
  if (!lateAlerted) {
    const restaurantId = staff.restaurantId;
    const message = punchAlertMessage({
      staffName: staff.fullName,
      restaurantName: restaurant?.name ?? "Staff",
      intent,
      time,
      status: location.status,
      distanceM: location.distanceM
    });
    const missed = checklistOutcomes.some((outcome) => outcome.missed.length > 0);
    const checklistMessage = missed
      ? checklistMissedAlertMessage({
          restaurantName: restaurant?.name ?? "Staff",
          staffName: staff.fullName,
          time,
          outcomes: checklistOutcomes,
          reason: skipReason
        })
      : null;
    const phoneCountryCode = restaurant?.phone_country_code ?? null;
    const restaurantName = restaurant?.name ?? "Staff";
    const subjectStaffId = staff.staffId;
    const staffName = staff.fullName;
    // Optional group post (owner's setting), after the response; never fails the punch.
    // Duties left undone go to the group and the alert numbers instead.
    // Both also go to the staff page of linked owners/managers.
    after(async () => {
      try {
        const rules = await getLateRules(restaurantId);
        if (
          checklistMessage &&
          (await staffAlertHasTargets(restaurantId, rules)) &&
          (await getChecklistAlertsEnabled(restaurantId))
        ) {
          await sendStaffAlert({
            restaurantId,
            rules,
            phoneCountryCode,
            message: checklistMessage,
            team: { kind: "checklist_missed", title: `📋 ${staffName} left checklist items undone`, subjectStaffId, restaurantName }
          });
          return;
        }
        if (!rules.punchAlertsEnabled) return;
        const groupOnly = { alertPhones: [], alertGroupJid: rules.alertGroupJid };
        if (!(await staffAlertHasTargets(restaurantId, groupOnly))) return;
        await sendStaffAlert({
          restaurantId,
          rules: groupOnly,
          message,
          team: {
            kind: "punch",
            title: `${staffName} clocked ${intent} at ${time}`,
            subjectStaffId,
            restaurantName
          }
        });
      } catch {
        // Best effort.
      }
    });
  }
  const doneCount = checklistOutcomes.reduce((sum, outcome) => sum + outcome.doneCount, 0);
  const itemCount = checklistOutcomes.reduce((sum, outcome) => sum + outcome.itemCount, 0);
  const checklistNote =
    itemCount === 0 ? "" : doneCount === itemCount ? " Checklist done, thank you." : ` Checklist: ${doneCount}/${itemCount} done.`;
  const success = intent === "in" ? `Clocked in at ${time}.` : `Clocked out at ${time}.${checklistNote}`;
  if (isFlaggedLocation(location.status)) {
    return {
      success,
      warning:
        (lateWarning ? `${lateWarning} ` : "") +
        (location.status === "unavailable"
          ? "Your location wasn't shared, so your manager will check this punch. Allow location for this page next time."
          : `${LOCATION_STATUS_LABELS[location.status]}${
              location.distanceM !== null ? ` (about ${location.distanceM} m away)` : ""
            }. Your manager will check this punch.`)
    };
  }
  return lateWarning ? { success, warning: lateWarning } : { success };
}

/**
 * When the location rule blocked a punch: ask a manager to clock this person
 * in or out at this moment. Saves the request with where the phone said it
 * was, and WhatsApps the owner's alert numbers/group.
 */
export async function requestClockAction(_previous: ClockRequestState, formData: FormData): Promise<ClockRequestState> {
  const token = field(formData, "token", 80);
  const intent = field(formData, "intent", 10);
  const note = field(formData, "note", 200) || null;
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

  let cafeInfo: Awaited<ReturnType<typeof getCafeLocation>>;
  let open: Awaited<ReturnType<typeof getOpenSession>>;
  try {
    [cafeInfo, open] = await Promise.all([
      getCafeLocation(staff.restaurantId),
      getOpenSession(staff.restaurantId, staff.staffId)
    ]);
  } catch {
    return { error: "Something went wrong. Please try again." };
  }
  if (intent === "in" && open) return { error: "You're already clocked in." };
  if (intent === "out" && !open) return { error: "You're not clocked in." };

  const position = parseReportedPosition({
    latitude: field(formData, "latitude", 30),
    longitude: field(formData, "longitude", 30),
    accuracy: field(formData, "accuracy", 30)
  });
  const location = classifyLocation(cafeInfo.cafe, position);
  const now = new Date().toISOString();
  const { error } = await admin.from("staff_clock_requests").insert({
    restaurant_id: staff.restaurantId,
    staff_id: staff.staffId,
    intent,
    requested_at: now,
    session_id: intent === "out" ? open?.id : null,
    latitude: position?.latitude ?? null,
    longitude: position?.longitude ?? null,
    accuracy_m: position?.accuracyM ?? null,
    distance_m: location.distanceM,
    location_status: location.status,
    note
  });
  if (error) {
    return {
      error: error.code === "23505" ? "You've already asked. Wait for your manager." : "Couldn't send the request. Please try again."
    };
  }

  const { data: restaurantRow } = await admin
    .from("restaurants")
    .select("name,country_code,currency_code,locale,phone_country_code,time_zone")
    .eq("id", staff.restaurantId)
    .maybeSingle();
  const restaurant = (restaurantRow ?? null) as (Partial<RestaurantLocalization> & { name?: string }) | null;
  const time = formatRestaurantTime(now, restaurant);
  const restaurantId = staff.restaurantId;
  const subjectStaffId = staff.staffId;
  const staffName = staff.fullName;
  const message = clockRequestAlert({
    staffName: staff.fullName,
    restaurantName: restaurant?.name ?? "Staff",
    intent,
    time,
    status: location.status,
    distanceM: location.distanceM,
    note
  });
  after(async () => {
    try {
      const rules = await getLateRules(restaurantId);
      await sendStaffAlert({
        restaurantId,
        rules,
        phoneCountryCode: restaurant?.phone_country_code,
        message,
        team: {
          kind: "clock_request",
          title: `🕒 ${staffName} asks to be clocked ${intent}`,
          subjectStaffId,
          restaurantName: restaurant?.name
        }
      });
    } catch {
      // Best effort: the request is on the attendance page either way.
    }
  });

  revalidatePath(`/staff/${token}`);
  revalidatePath("/admin/staff/attendance");
  return { success: `Asked your manager to clock you ${intent} at ${time}. You'll see here when they approve.` };
}

/**
 * Forgot to clock out: the person enters the time they actually left. The
 * shift is closed at that time (not now), logged as a correction and the
 * managers are told, so they can check it and use Fix if it's wrong. No
 * location check: they're usually not at the cafe when they notice. Then
 * they can clock in for today as usual.
 */
export async function clockOutEarlierAction(_previous: ClockState, formData: FormData): Promise<ClockState> {
  const token = field(formData, "token", 80);
  const leftRaw = field(formData, "left_at", 20);
  if (!STAFF_TOKEN_PATTERN.test(token)) return { error: "Refresh the page and try again." };
  if (!leftRaw) return { error: "Enter the date and time you left." };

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

  let open: Awaited<ReturnType<typeof getOpenSession>>;
  try {
    open = await getOpenSession(staff.restaurantId, staff.staffId);
  } catch {
    return { error: "Something went wrong. Please try again." };
  }
  if (!open) return { error: "You're not clocked in." };

  const { data: restaurantRow } = await admin
    .from("restaurants")
    .select("name,country_code,currency_code,locale,phone_country_code,time_zone")
    .eq("id", staff.restaurantId)
    .maybeSingle();
  const restaurant = (restaurantRow ?? null) as (Partial<RestaurantLocalization> & { name?: string }) | null;
  const { utcOffset } = getRestaurantLocalization(restaurant);
  const leftAt = fromLocalInputValue(leftRaw, utcOffset);
  if (!leftAt) return { error: "Enter a valid date and time." };
  if (Date.parse(leftAt) <= Date.parse(open.clock_in_at)) return { error: "That's before you clocked in. Check the date." };
  if (Date.parse(leftAt) > Date.now() + 60_000) return { error: "That time is in the future." };

  const { data, error } = await admin
    .from("staff_attendance_sessions")
    .update({ clock_out_at: leftAt, out_source: "staff_link" })
    .eq("id", open.id)
    .eq("restaurant_id", staff.restaurantId)
    .eq("staff_id", staff.staffId)
    .is("clock_out_at", null)
    .select("id");
  if (error) return { error: "Couldn't clock you out. Please try again." };
  if (!data || data.length === 0) return { error: "You're not clocked in." };

  const reason = "Forgot to clock out: time entered by the staff member on their staff page.";
  // The audit trail: shows on the Attendance page's recent changes. Best effort.
  await admin.from("staff_attendance_corrections").insert({
    restaurant_id: staff.restaurantId,
    staff_id: staff.staffId,
    session_id: open.id,
    action: "clocked_out",
    old_clock_in_at: open.clock_in_at,
    old_clock_out_at: null,
    new_clock_in_at: open.clock_in_at,
    new_clock_out_at: leftAt,
    reason,
    corrected_by_user_id: null
  });
  try {
    await closeChecklistRuns({
      restaurantId: staff.restaurantId,
      staffId: staff.staffId,
      sessionId: open.id,
      workDate: open.work_date,
      clockInAt: open.clock_in_at,
      skipReason: "Forgot to clock out",
      closedBy: "staff",
      closedAt: leftAt
    });
  } catch {
    // Never fails the clock-out.
  }
  await admin
    .from("staff_clock_requests")
    .update({ status: "cancelled" })
    .eq("restaurant_id", staff.restaurantId)
    .eq("staff_id", staff.staffId)
    .eq("status", "pending");

  const restaurantId = staff.restaurantId;
  const subjectStaffId = staff.staffId;
  const staffName = staff.fullName;
  const sessionId = open.id;
  const leftTime = formatRestaurantTime(leftAt, restaurant);
  const day = shortDate(isoToLocal(leftAt, utcOffset).date);
  const message = selfReportedClockOutMessage({
    restaurantName: restaurant?.name ?? "Staff",
    staffName,
    day: shortDate(open.work_date),
    clockIn: formatRestaurantTime(open.clock_in_at, restaurant),
    leftAt: `${leftTime} (${day})`
  });
  after(async () => {
    try {
      const rules = await getLateRules(restaurantId);
      await sendStaffAlert({
        restaurantId,
        rules,
        phoneCountryCode: restaurant?.phone_country_code,
        message,
        team: {
          kind: "punch",
          title: `⏰ ${staffName} forgot to clock out`,
          subjectStaffId,
          restaurantName: restaurant?.name,
          dedupeKey: `self_reported_clock_out:${sessionId}`
        }
      });
    } catch {
      // Best effort: the change is on the attendance page either way.
    }
  });

  revalidatePath(`/staff/${token}`);
  revalidatePath("/admin/staff/attendance");
  return { success: `Clocked out at ${leftTime} on ${day}. Your manager has been told. You can clock in for today now.` };
}

/** Withdraw this person's waiting clock request. */
export async function cancelClockRequestAction(formData: FormData): Promise<void> {
  const token = field(formData, "token", 80);
  const requestId = field(formData, "request_id", 80);
  if (!STAFF_TOKEN_PATTERN.test(token)) return;
  const jar = await cookies();
  const staff = await resolveStaffForDevice(token, jar.get(STAFF_DEVICE_COOKIE)?.value).catch(() => null);
  const admin = getSupabaseAdmin();
  if (!staff || !admin) return;
  await admin
    .from("staff_clock_requests")
    .update({ status: "cancelled" })
    .eq("id", requestId)
    .eq("restaurant_id", staff.restaurantId)
    .eq("staff_id", staff.staffId)
    .eq("status", "pending");
  revalidatePath(`/staff/${token}`);
  revalidatePath("/admin/staff/attendance");
}

/**
 * After a clock-in: if it is the person's first clock-in of the day and comes
 * after their first rostered shift started, return the warning for the staff
 * member and (in the background) WhatsApp the owner's alert numbers. Never
 * fails the punch.
 */
async function checkLateClockIn(input: {
  restaurantId: string;
  staffId: string;
  staffName: string;
  workDate: string;
  nowIso: string;
  utcOffset: string;
  restaurant: (Partial<RestaurantLocalization> & { name?: string }) | null;
}): Promise<{ warning: string | null; alerted: boolean }> {
  const none = { warning: null, alerted: false };
  try {
    const [entries, sessions, rules] = await Promise.all([
      getRosterEntries(input.restaurantId, input.workDate, input.workDate),
      getAttendanceSessions(input.restaurantId, input.workDate, input.workDate, input.staffId),
      getLateRules(input.restaurantId)
    ]);
    if (sessions.some((session) => session.clock_in_at < input.nowIso)) return none;
    const shiftStart = firstShiftStartIso(
      input.workDate,
      entries.filter((entry) => entry.staff_id === input.staffId),
      input.utcOffset
    );
    if (!shiftStart) return none;
    const lateMinutes = lateMinutesAt(shiftStart, input.nowIso);
    if (lateMinutes <= ATTENDANCE_GRACE_MINUTES) return none;
    const shiftStartLabel = formatRestaurantTime(shiftStart, input.restaurant);

    const alerted = lateMinutes > rules.alertMinutes && (await staffAlertHasTargets(input.restaurantId, rules));
    if (alerted) {
      const message = lateAlertMessage({
        staffName: input.staffName,
        restaurantName: input.restaurant?.name ?? "Staff",
        lateMinutes,
        clockIn: formatRestaurantTime(input.nowIso, input.restaurant),
        shiftStart: shiftStartLabel
      });
      // Best effort, after the response; the attendance page still shows the late arrival.
      after(async () => {
        await sendStaffAlert({
          restaurantId: input.restaurantId,
          rules,
          phoneCountryCode: input.restaurant?.phone_country_code,
          message,
          team: {
            kind: "late",
            title: `⏰ ${input.staffName} is ${lateMinutes} min late`,
            subjectStaffId: input.staffId,
            restaurantName: input.restaurant?.name
          }
        });
      });
    }
    return { warning: lateWarningText({ lateMinutes, shiftStart: shiftStartLabel, rules }), alerted };
  } catch {
    return none;
  }
}
