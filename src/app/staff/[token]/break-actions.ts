"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { formatRestaurantTime } from "@/lib/date-time";
import { getLateRules, getOpenSession } from "@/lib/staff-attendance-data";
import { sendStaffAlert, staffAlertHasTargets } from "@/lib/staff-alerts";
import {
  BREAK_KIND_LABELS,
  BREAK_REASON_MAX,
  aloneWarning,
  breakAllowanceMinutes,
  breakEndMessage,
  breakStartMessage,
  isBreakKind,
  minutesSince,
  overrunMinutes,
  type BreakKind
} from "@/lib/staff-breaks";
import { BREAK_COLUMNS, getBreakSettings, getOpenBreak, getStaffAtCafe } from "@/lib/staff-breaks-data";
import { getRosterEntries } from "@/lib/staff-roster-data";
import { STAFF_DEVICE_COOKIE, STAFF_TOKEN_PATTERN, resolveStaffForDevice } from "@/lib/staff-portal-data";
import { getSupabaseAdmin } from "@/lib/supabase";
import type { StaffBreak } from "@/lib/staff-breaks";
import type { RestaurantLocalization } from "@/lib/types";

export type BreakState = {
  error?: string;
  success?: string;
  /** Nobody else would be at the cafe: the person confirms before going. */
  confirmAlone?: { kind: BreakKind; reason: string | null; warning: string };
};

function field(formData: FormData, key: string, maxLength: number) {
  return String(formData.get(key) ?? "").trim().slice(0, maxLength);
}

async function resolve(token: string) {
  if (!STAFF_TOKEN_PATTERN.test(token)) return { error: "Refresh the page and try again." } as const;
  const jar = await cookies();
  try {
    const staff = await resolveStaffForDevice(token, jar.get(STAFF_DEVICE_COOKIE)?.value);
    if (!staff) return { error: "This link isn't active on this phone. Ask your manager." } as const;
    return { staff } as const;
  } catch {
    return { error: "Something went wrong. Please try again." } as const;
  }
}

async function restaurantFor(restaurantId: string) {
  const admin = getSupabaseAdmin();
  const { data } = admin
    ? await admin
        .from("restaurants")
        .select("name,country_code,currency_code,locale,phone_country_code,time_zone")
        .eq("id", restaurantId)
        .maybeSingle()
    : { data: null };
  return (data ?? null) as (Partial<RestaurantLocalization> & { name?: string }) | null;
}

/**
 * Start a break, errand or delivery trip from the private staff link. The shift keeps
 * running (breaks are paid); the alert group is told who is away and who is
 * still at the cafe. If no one else would be at the cafe, asks first.
 */
export async function startBreakAction(_previous: BreakState, formData: FormData): Promise<BreakState> {
  const token = field(formData, "token", 80);
  const kind = field(formData, "kind", 10);
  const reason = field(formData, "reason", BREAK_REASON_MAX) || null;
  const confirmedAlone = formData.get("confirm_alone") === "yes";
  if (!isBreakKind(kind)) return { error: "Refresh the page and try again." };
  if (kind === "errand" && !reason) return { error: "Say where you're going." };

  const resolved = await resolve(token);
  if ("error" in resolved) return { error: resolved.error };
  const { staff } = resolved;
  const admin = getSupabaseAdmin();
  if (!admin) return { error: "Something went wrong. Please try again." };

  const nowIso = new Date().toISOString();
  let open: Awaited<ReturnType<typeof getOpenSession>>;
  let stillAtCafe: string[];
  let settings: Awaited<ReturnType<typeof getBreakSettings>>;
  try {
    [open, stillAtCafe, settings] = await Promise.all([
      getOpenSession(staff.restaurantId, staff.staffId),
      getStaffAtCafe(staff.restaurantId, nowIso, staff.staffId),
      getBreakSettings(staff.restaurantId)
    ]);
  } catch {
    return { error: "Something went wrong. Please try again." };
  }
  if (!open) return { error: "Clock in first." };
  if (stillAtCafe.length === 0 && !confirmedAlone) {
    return { confirmAlone: { kind, reason, warning: aloneWarning(kind) } };
  }

  // A rostered break length is the total for the shift: earlier breaks use it up.
  let rosterBreakMinutes = 0;
  let usedBreakMinutes = 0;
  if (kind === "break") {
    try {
      const [entries, earlier] = await Promise.all([
        getRosterEntries(staff.restaurantId, open.work_date, open.work_date),
        admin
          .from("staff_attendance_breaks")
          .select("started_at,ended_at")
          .eq("restaurant_id", staff.restaurantId)
          .eq("session_id", open.id)
          .eq("kind", "break")
      ]);
      rosterBreakMinutes = entries
        .filter((entry) => entry.staff_id === staff.staffId && entry.entry_kind === "shift")
        .reduce((sum, entry) => sum + (entry.break_minutes ?? 0), 0);
      usedBreakMinutes = ((earlier.data ?? []) as Array<{ started_at: string; ended_at: string | null }>).reduce(
        (sum, row) => sum + minutesSince(row.started_at, row.ended_at ?? nowIso),
        0
      );
    } catch {
      rosterBreakMinutes = 0;
    }
  }
  const allowance = breakAllowanceMinutes({ kind, rosterBreakMinutes, usedBreakMinutes, settings });

  const { error } = await admin.from("staff_attendance_breaks").insert({
    restaurant_id: staff.restaurantId,
    staff_id: staff.staffId,
    session_id: open.id,
    kind,
    reason: kind === "break" ? null : reason,
    allowance_minutes: allowance,
    started_at: nowIso
  });
  if (error) {
    return {
      error: error.code === "23505" ? "You're already on a break." : "Couldn't start your break. Please try again."
    };
  }

  const restaurant = await restaurantFor(staff.restaurantId);
  const time = formatRestaurantTime(nowIso, restaurant);
  const restaurantId = staff.restaurantId;
  const subjectStaffId = staff.staffId;
  const startTitle = `☕ ${staff.fullName} ${kind === "break" ? "went on a break" : kind === "delivery" ? "went out on a delivery" : "stepped out"} at ${time}`;
  const message = breakStartMessage({
    restaurantName: restaurant?.name ?? "Staff",
    staffName: staff.fullName,
    kind,
    reason: kind === "break" ? null : reason,
    time,
    allowanceMinutes: allowance,
    stillOnShift: stillAtCafe
  });
  // An unattended cafe goes to the group even when only over-time alerts are on.
  const post = settings.alertsMode === "all" || (settings.alertsMode === "overrun" && stillAtCafe.length === 0);
  if (post) {
    after(async () => {
      try {
        const rules = await getLateRules(restaurantId);
        const groupOnly = { alertPhones: [], alertGroupJid: rules.alertGroupJid };
        if (!(await staffAlertHasTargets(restaurantId, groupOnly))) return;
        await sendStaffAlert({
          restaurantId,
          rules: groupOnly,
          message,
          team: { kind: "break", title: startTitle, subjectStaffId, restaurantName: restaurant?.name }
        });
      } catch {
        // Best effort.
      }
    });
  }

  revalidatePath(`/staff/${token}`);
  revalidatePath("/admin/staff/attendance");
  return {
    success: `${BREAK_KIND_LABELS[kind]} started at ${time}${allowance > 0 ? ` (${allowance} min)` : ""}. Tap “I'm back” when you return.`
  };
}

/** "I'm back": end the open break, errand or delivery trip. */
export async function endBreakAction(_previous: BreakState, formData: FormData): Promise<BreakState> {
  const token = field(formData, "token", 80);
  const resolved = await resolve(token);
  if ("error" in resolved) return { error: resolved.error };
  const { staff } = resolved;
  const admin = getSupabaseAdmin();
  if (!admin) return { error: "Something went wrong. Please try again." };

  let open: Awaited<ReturnType<typeof getOpenSession>>;
  let current: StaffBreak | null;
  try {
    open = await getOpenSession(staff.restaurantId, staff.staffId);
    current = open ? await getOpenBreak(staff.restaurantId, open.id) : null;
  } catch {
    return { error: "Something went wrong. Please try again." };
  }
  if (!open || !current) return { error: "You're not on a break." };

  const nowIso = new Date().toISOString();
  const { data, error } = await admin
    .from("staff_attendance_breaks")
    .update({ ended_at: nowIso, ended_by: "staff" })
    .eq("id", current.id)
    .eq("restaurant_id", staff.restaurantId)
    .eq("staff_id", staff.staffId)
    .is("ended_at", null)
    .select(BREAK_COLUMNS);
  if (error) return { error: "Couldn't save. Please try again." };
  const ended = ((data ?? []) as StaffBreak[])[0];
  if (!ended) return { error: "You're not on a break." };

  const restaurantId = staff.restaurantId;
  let settings: Awaited<ReturnType<typeof getBreakSettings>> | null = null;
  try {
    settings = await getBreakSettings(restaurantId);
  } catch {
    settings = null;
  }
  const restaurant = await restaurantFor(restaurantId);
  const time = formatRestaurantTime(nowIso, restaurant);
  const minutes = minutesSince(ended.started_at, nowIso);
  const over = overrunMinutes(ended, nowIso);
  // Everyone hears "back" in 'all' mode; in 'overrun' mode only after an over-time alert went out.
  const post = settings?.alertsMode === "all" || (settings?.alertsMode === "overrun" && Boolean(ended.overrun_alerted_at));
  if (post) {
    const endTitle = `${staff.fullName} is back${over > 0 ? `, ${over} min over` : ""} at ${time}`;
    const subjectStaffId = staff.staffId;
    const message = breakEndMessage({
      restaurantName: restaurant?.name ?? "Staff",
      staffName: staff.fullName,
      kind: ended.kind,
      time,
      minutes,
      overMinutes: over
    });
    after(async () => {
      try {
        const rules = await getLateRules(restaurantId);
        const groupOnly = { alertPhones: [], alertGroupJid: rules.alertGroupJid };
        if (!(await staffAlertHasTargets(restaurantId, groupOnly))) return;
        await sendStaffAlert({
          restaurantId,
          rules: groupOnly,
          message,
          team: { kind: "break", title: endTitle, subjectStaffId, restaurantName: restaurant?.name }
        });
      } catch {
        // Best effort.
      }
    });
  }

  revalidatePath(`/staff/${token}`);
  revalidatePath("/admin/staff/attendance");
  return { success: `Welcome back. ${BREAK_KIND_LABELS[ended.kind]}: ${minutes} min.` };
}
