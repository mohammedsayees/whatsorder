"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { canManageStaff, canViewStaffSalaries } from "@/lib/staff";
import {
  announceStaffDecision,
  decideAdvanceRequest,
  decideClockRequest,
  decideLeaveRequest,
  loadDecisionMember,
  notifyStaffMember,
  type Decider
} from "@/lib/staff-decisions";
import { FEEDBACK_REPLY_MAX, isFeedbackStatus } from "@/lib/staff-feedback";
import { saveFeedbackUpdate } from "@/lib/staff-feedback-reply";
import { formatDays } from "@/lib/staff-leave";
import { checkStaffPagePin } from "@/lib/staff-page-pin";
import { STAFF_DEVICE_COOKIE, STAFF_TOKEN_PATTERN, resolveStaffForDevice } from "@/lib/staff-portal-data";
import { getTeamIdentityForStaff } from "@/lib/staff-team-alerts-data";
import { getSupabaseAdmin } from "@/lib/supabase";
import type { RestaurantLocalization } from "@/lib/types";

// Leave, clock and (owners only, with a PIN) advance requests, plus staff
// feedback replies, decided from the staff page of a linked owner or
// manager. Each call re-checks the link, the phone it is locked to and the
// linked login's live dashboard role, then runs the same decision code as the
// dashboard. Nobody decides their own request.

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type TeamDecisionState = { error?: string; success?: string; warning?: string; manualWhatsAppUrl?: string };

function field(formData: FormData, key: string, maxLength: number) {
  return String(formData.get(key) ?? "").trim().slice(0, maxLength);
}

type Resolved = { error: string } | { decider: Decider; role: string; token: string };

async function resolveDecider(formData: FormData): Promise<Resolved> {
  const token = field(formData, "token", 80);
  if (!STAFF_TOKEN_PATTERN.test(token)) return { error: "Refresh the page and try again." };
  const jar = await cookies();
  try {
    const staff = await resolveStaffForDevice(token, jar.get(STAFF_DEVICE_COOKIE)?.value);
    if (!staff) return { error: "This link isn't active on this phone." };
    const identity = await getTeamIdentityForStaff(staff.restaurantId, staff.staffId);
    if (!identity || !canManageStaff(identity.role)) {
      return { error: "Only owners and managers can decide requests." };
    }
    const admin = getSupabaseAdmin();
    if (!admin) return { error: "Something went wrong. Please try again." };
    const { data } = await admin
      .from("restaurants")
      .select("name,country_code,currency_code,locale,phone_country_code,time_zone")
      .eq("id", staff.restaurantId)
      .maybeSingle();
    const restaurant = (data ?? {}) as Partial<RestaurantLocalization> & { name?: string; phone_country_code?: string | null };
    return {
      token,
      role: identity.role,
      decider: {
        restaurantId: staff.restaurantId,
        userId: identity.userId,
        via: "staff_page",
        staffId: staff.staffId,
        restaurant: { ...restaurant, name: restaurant.name ?? "Staff" }
      }
    };
  } catch {
    return { error: "Something went wrong. Please try again." };
  }
}

function decision(formData: FormData): "approve" | "reject" | null {
  const value = field(formData, "decision", 10);
  return value === "approve" || value === "reject" ? value : null;
}

function fallbackName(role: string) {
  return role === "manager" ? "a manager" : "an owner";
}

function revalidate(token: string) {
  revalidatePath(`/staff/${token}`);
  revalidatePath("/admin/staff/leave");
  revalidatePath("/admin/staff/roster");
  revalidatePath("/admin/staff/attendance");
  revalidatePath("/admin/staff/advances");
  revalidatePath("/admin/staff/feedback");
}

/** Approve or reject a leave request, then tell the person on WhatsApp and on their staff page. */
export async function decideLeaveFromStaffPageAction(
  _previous: TeamDecisionState,
  formData: FormData
): Promise<TeamDecisionState> {
  const requestId = field(formData, "request_id", 80);
  const choice = decision(formData);
  if (!UUID_PATTERN.test(requestId) || !choice) return { error: "Refresh the page and try again." };
  const resolved = await resolveDecider(formData);
  if ("error" in resolved) return { error: resolved.error };
  const { decider, role, token } = resolved;

  let result: Awaited<ReturnType<typeof decideLeaveRequest>>;
  try {
    result = await decideLeaveRequest(decider, {
      requestId,
      decision: choice,
      note: field(formData, "note", 300) || null,
      daysRaw: field(formData, "days", 6)
    });
  } catch {
    return { error: "The decision could not be saved. Please try again." };
  }
  if ("error" in result) return { error: result.error };
  revalidate(token);
  after(() =>
    announceStaffDecision({
      decider,
      deciderFallbackName: fallbackName(role),
      kind: "leave_decided",
      approved: result.approved,
      subjectStaffId: result.member.id,
      subjectName: result.member.full_name,
      what: `leave (${formatDays(result.days)})`
    })
  );
  return {
    success: result.success,
    ...(await notifyStaffMember({
      restaurantId: decider.restaurantId,
      phoneCountryCode: decider.restaurant.phone_country_code,
      phone: result.member.phone,
      message: result.message
    }))
  };
}

/** Approve (clocking them in or out at the time they asked) or reject a clock request. */
export async function decideClockRequestFromStaffPageAction(
  _previous: TeamDecisionState,
  formData: FormData
): Promise<TeamDecisionState> {
  const requestId = field(formData, "request_id", 80);
  const choice = decision(formData);
  if (!UUID_PATTERN.test(requestId) || !choice) return { error: "Refresh the page and try again." };
  const resolved = await resolveDecider(formData);
  if ("error" in resolved) return { error: resolved.error };
  const { decider, role, token } = resolved;

  let result: Awaited<ReturnType<typeof decideClockRequest>>;
  try {
    result = await decideClockRequest(decider, { requestId, decision: choice });
  } catch {
    return { error: "Couldn't save. Please try again." };
  }
  if ("error" in result) return { error: result.error };
  revalidate(token);
  const { request } = result;
  after(async () => {
    const member = await loadDecisionMember(decider.restaurantId, request.staff_id).catch(() => null);
    await announceStaffDecision({
      decider,
      deciderFallbackName: fallbackName(role),
      kind: "clock_request_decided",
      approved: result.approved,
      subjectStaffId: request.staff_id,
      subjectName: member?.full_name ?? "A staff member",
      what: `clock-${request.intent} request`
    });
  });
  return { success: result.success };
}

/**
 * Owners only, with their PIN: approve (optionally a different amount) or
 * reject a salary advance request. Paying it out stays in the dashboard.
 */
export async function decideAdvanceFromStaffPageAction(
  _previous: TeamDecisionState,
  formData: FormData
): Promise<TeamDecisionState> {
  const advanceId = field(formData, "advance_id", 80);
  const choice = decision(formData);
  if (!UUID_PATTERN.test(advanceId) || !choice) return { error: "Refresh the page and try again." };
  const pin = field(formData, "pin", 6);
  if (!/^\d{4,6}$/.test(pin)) return { error: "Enter your PIN." };
  const resolved = await resolveDecider(formData);
  if ("error" in resolved) return { error: resolved.error };
  const { decider, role, token } = resolved;
  if (!canViewStaffSalaries(role)) return { error: "Only owners can decide salary advances." };

  let result: Awaited<ReturnType<typeof decideAdvanceRequest>>;
  try {
    const pinCheck = await checkStaffPagePin(decider.restaurantId, decider.staffId as string, pin);
    if (!pinCheck.ok) return { error: pinCheck.error };
    result = await decideAdvanceRequest(decider, {
      advanceId,
      decision: choice,
      note: field(formData, "note", 300) || null,
      amountRaw: field(formData, "amount", 14),
      overLimit: formData.get("over_limit") === "on"
    });
  } catch {
    return { error: "The decision could not be saved. Please try again." };
  }
  if ("error" in result) return { error: result.error };
  revalidate(token);
  revalidatePath("/admin/staff/payroll", "layout");
  after(() =>
    announceStaffDecision({
      decider,
      deciderFallbackName: fallbackName(role),
      kind: "advance_decided",
      audience: "owners",
      approved: result.approved,
      subjectStaffId: result.member.id,
      subjectName: result.member.full_name,
      what: "salary advance request"
    })
  );
  return {
    success: result.success,
    ...(await notifyStaffMember({
      restaurantId: decider.restaurantId,
      phoneCountryCode: decider.restaurant.phone_country_code,
      phone: result.member.phone,
      message: result.message
    }))
  };
}

/** Reply to a staff message and/or change its status, like the dashboard's Feedback page. */
export async function replyFeedbackFromStaffPageAction(
  _previous: TeamDecisionState,
  formData: FormData
): Promise<TeamDecisionState> {
  const feedbackId = field(formData, "feedback_id", 80);
  if (!UUID_PATTERN.test(feedbackId)) return { error: "Message not found." };
  const chosenStatus = field(formData, "status", 20);
  if (!isFeedbackStatus(chosenStatus)) return { error: "Choose a status." };
  const reply = String(formData.get("reply") ?? "").replace(/\r\n/g, "\n").trim();
  if (reply.length > FEEDBACK_REPLY_MAX) return { error: `Keep the reply under ${FEEDBACK_REPLY_MAX} characters.` };
  const resolved = await resolveDecider(formData);
  if ("error" in resolved) return { error: resolved.error };
  const { decider, role, token } = resolved;

  let result: TeamDecisionState;
  try {
    result = await saveFeedbackUpdate(
      {
        restaurantId: decider.restaurantId,
        userId: decider.userId,
        via: "staff_page",
        restaurant: decider.restaurant,
        includeOwnerOnly: canViewStaffSalaries(role)
      },
      { feedbackId, chosenStatus, reply }
    );
  } catch {
    return { error: "Could not save. Please try again." };
  }
  if (!result.error) {
    revalidate(token);
    revalidatePath("/admin");
  }
  return result;
}
