"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { getRestaurantDateKey } from "@/lib/date-time";
import { sendStaffAlert, staffAlertHasTargets } from "@/lib/staff-alerts";
import { getLateRules } from "@/lib/staff-attendance-data";
import { formatDays, leaveRequestAlert, validateLeaveRequest } from "@/lib/staff-leave";
import { hasOverlappingLeave } from "@/lib/staff-leave-data";
import { publicAppUrl } from "@/lib/public-app-url";
import { shortDate } from "@/lib/staff-roster";
import { STAFF_DEVICE_COOKIE, STAFF_TOKEN_PATTERN, resolveStaffForDevice } from "@/lib/staff-portal-data";
import { getSupabaseAdmin } from "@/lib/supabase";
import type { RestaurantLocalization } from "@/lib/types";

// Leave requests from the private staff link. Only the phone the link is
// locked to can request or cancel; requests always start as pending. The
// alert to the owner's numbers/group names the type and dates, never the reason.

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type StaffLeaveState = { error?: string; success?: string };

function field(formData: FormData, key: string, maxLength: number) {
  return String(formData.get(key) ?? "").trim().slice(0, maxLength);
}

async function resolve(token: string) {
  if (!STAFF_TOKEN_PATTERN.test(token)) return null;
  const jar = await cookies();
  return resolveStaffForDevice(token, jar.get(STAFF_DEVICE_COOKIE)?.value);
}

export async function requestLeaveAction(_previous: StaffLeaveState, formData: FormData): Promise<StaffLeaveState> {
  const token = field(formData, "token", 80);
  let staff: Awaited<ReturnType<typeof resolve>>;
  try {
    staff = await resolve(token);
  } catch {
    return { error: "Something went wrong. Please try again." };
  }
  if (!staff) return { error: "This link isn't active on this phone. Ask your manager." };
  const admin = getSupabaseAdmin();
  if (!admin) return { error: "Something went wrong. Please try again." };

  const [memberResult, restaurantResult] = await Promise.all([
    admin
      .from("staff_members")
      .select("joining_date,leaving_date")
      .eq("id", staff.staffId)
      .eq("restaurant_id", staff.restaurantId)
      .maybeSingle(),
    admin
      .from("restaurants")
      .select("name,country_code,currency_code,locale,phone_country_code,time_zone")
      .eq("id", staff.restaurantId)
      .maybeSingle()
  ]);
  const member = memberResult.data as { joining_date: string; leaving_date: string | null } | null;
  if (!member) return { error: "Something went wrong. Please try again." };
  const restaurant = (restaurantResult.data ?? null) as
    | (Partial<RestaurantLocalization> & { name?: string; phone_country_code?: string | null })
    | null;

  const parsed = validateLeaveRequest(
    {
      leaveType: field(formData, "leave_type", 20),
      start: field(formData, "start_date", 20),
      end: field(formData, "end_date", 20),
      reason: field(formData, "reason", 500)
    },
    {
      today: getRestaurantDateKey(new Date(), restaurant),
      joiningDate: member.joining_date,
      leavingDate: member.leaving_date,
      byStaff: true
    }
  );
  if (!parsed.ok) return { error: parsed.error };
  const leave = parsed.value;

  try {
    if (await hasOverlappingLeave(staff.restaurantId, staff.staffId, leave.start, leave.end)) {
      return { error: "You already have leave requested or approved on some of these days." };
    }
  } catch {
    return { error: "Something went wrong. Please try again." };
  }

  const { error } = await admin.from("staff_leave_requests").insert({
    restaurant_id: staff.restaurantId,
    staff_id: staff.staffId,
    leave_type: leave.leaveType,
    start_date: leave.start,
    end_date: leave.end,
    days: leave.days,
    reason: leave.reason,
    status: "pending",
    requested_via: "staff_link"
  });
  if (error) return { error: "Your request could not be sent. Please try again." };

  const restaurantId = staff.restaurantId;
  const message = leaveRequestAlert({
    staffName: staff.fullName,
    restaurantName: restaurant?.name ?? "Staff",
    leaveType: leave.leaveType,
    days: leave.days,
    startLabel: shortDate(leave.start),
    endLabel: shortDate(leave.end),
    appUrl: publicAppUrl()
  });
  const phoneCountryCode = restaurant?.phone_country_code;
  const subjectStaffId = staff.staffId;
  const title = `🌴 ${staff.fullName} asks for ${formatDays(leave.days)} leave`;
  after(async () => {
    try {
      const rules = await getLateRules(restaurantId);
      if (!(await staffAlertHasTargets(restaurantId, rules))) return;
      await sendStaffAlert({
        restaurantId,
        rules,
        phoneCountryCode,
        message,
        team: { kind: "leave_request", title, subjectStaffId, restaurantName: restaurant?.name }
      });
    } catch {
      // Best effort: the request is on the Leave page and dashboard either way.
    }
  });

  revalidatePath(`/staff/${token}`);
  revalidatePath("/admin/staff/leave");
  return { success: `Request for ${formatDays(leave.days)} sent. You'll get a WhatsApp message when it's decided.` };
}

/** Cancel one of your own requests while it is still waiting for approval. */
export async function cancelLeaveRequestAction(formData: FormData) {
  const token = field(formData, "token", 80);
  const requestId = field(formData, "request_id", 80);
  if (!UUID_PATTERN.test(requestId)) return;
  let staff: Awaited<ReturnType<typeof resolve>>;
  try {
    staff = await resolve(token);
  } catch {
    return;
  }
  if (!staff) return;
  const admin = getSupabaseAdmin();
  if (!admin) return;
  await admin
    .from("staff_leave_requests")
    .update({ status: "cancelled" })
    .eq("id", requestId)
    .eq("restaurant_id", staff.restaurantId)
    .eq("staff_id", staff.staffId)
    .eq("status", "pending");
  revalidatePath(`/staff/${token}`);
  revalidatePath("/admin/staff/leave");
}
