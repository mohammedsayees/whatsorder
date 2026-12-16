"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { STAFF_MANAGEMENT_ROLES, STAFF_SALARY_ROLES } from "@/lib/staff";
import {
  announceStaffDecision,
  clearRosterForLeave,
  decideLeaveRequest,
  flagRosterWeeks,
  loadDecisionMember,
  loadLeaveRequest,
  notifyStaffMember,
  type Decider
} from "@/lib/staff-decisions";
import { staffToday } from "@/lib/staff-data";
import { LEAVE_COLUMNS, hasOverlappingLeave } from "@/lib/staff-leave-data";
import {
  calendarDays,
  formatDays,
  leaveDecisionMessage,
  validateLeaveRequest,
  type LeaveRequest
} from "@/lib/staff-leave";
import { mondayOf, shortDate } from "@/lib/staff-roster";
import { requireRestaurantRole } from "@/lib/super-admin-auth";
import { getSupabaseAdmin } from "@/lib/supabase";

// Manager leave writes: approve / reject requests, record leave on someone's
// behalf, cancel approved leave, and adjust balances. Every query is scoped
// by the session's restaurant_id.

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type LeaveFormState = { error?: string; success?: string; warning?: string; manualWhatsAppUrl?: string };

function field(formData: FormData, key: string, maxLength: number) {
  return String(formData.get(key) ?? "").trim().slice(0, maxLength);
}

function managers() {
  return requireRestaurantRole([...STAFF_MANAGEMENT_ROLES], { area: "staff" });
}

function requireAdmin() {
  const admin = getSupabaseAdmin();
  if (!admin) throw new Error("Leave is unavailable.");
  return admin;
}

function revalidateLeave(staffId?: string) {
  revalidatePath("/admin/staff/leave");
  revalidatePath("/admin/staff/roster");
  revalidatePath("/admin/staff/attendance");
  if (staffId) revalidatePath(`/admin/staff/${staffId}`);
}

const loadMember = loadDecisionMember;
const loadRequest = loadLeaveRequest;

/** Approve or reject a pending request, then tell the person on WhatsApp. */
export async function decideLeaveAction(_previous: LeaveFormState, formData: FormData): Promise<LeaveFormState> {
  const session = await managers();
  const requestId = field(formData, "request_id", 80);
  const decision = field(formData, "decision", 10);
  const note = field(formData, "note", 300) || null;
  if (!UUID_PATTERN.test(requestId) || (decision !== "approve" && decision !== "reject")) {
    return { error: "Refresh the page and try again." };
  }

  const decider: Decider = {
    restaurantId: session.restaurantId,
    userId: session.userId,
    via: "dashboard",
    restaurant: session.restaurant
  };
  const result = await decideLeaveRequest(decider, { requestId, decision, note, daysRaw: field(formData, "days", 6) });
  if ("error" in result) return { error: result.error };
  revalidateLeave(result.request.staff_id);
  after(() =>
    announceStaffDecision({
      decider,
      deciderFallbackName: session.role === "manager" ? "a manager" : "an owner",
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
      restaurantId: session.restaurantId,
      phoneCountryCode: session.restaurant.phone_country_code,
      phone: result.member.phone,
      message: result.message
    }))
  };
}

/** Record leave on someone's behalf (already approved), e.g. sick leave reported by phone. */
export async function recordLeaveAction(_previous: LeaveFormState, formData: FormData): Promise<LeaveFormState> {
  const session = await managers();
  const admin = requireAdmin();
  const staffId = field(formData, "staff_id", 80);
  if (!UUID_PATTERN.test(staffId)) return { error: "Choose a staff member." };
  const member = await loadMember(session.restaurantId, staffId);
  if (!member) return { error: "Staff member not found." };
  if (member.status === "left") return { error: `${member.full_name} has left.` };

  const parsed = validateLeaveRequest(
    {
      leaveType: field(formData, "leave_type", 20),
      start: field(formData, "start_date", 20),
      end: field(formData, "end_date", 20),
      reason: field(formData, "reason", 500),
      days: field(formData, "days", 6)
    },
    {
      today: staffToday(session.restaurant),
      joiningDate: member.joining_date,
      leavingDate: member.leaving_date,
      byStaff: false
    }
  );
  if (!parsed.ok) return { error: parsed.error };
  const leave = parsed.value;
  if (await hasOverlappingLeave(session.restaurantId, staffId, leave.start, leave.end)) {
    return { error: `${member.full_name} already has leave requested or approved on some of these days.` };
  }

  const now = new Date().toISOString();
  const { error } = await admin.from("staff_leave_requests").insert({
    restaurant_id: session.restaurantId,
    staff_id: staffId,
    leave_type: leave.leaveType,
    start_date: leave.start,
    end_date: leave.end,
    days: leave.days,
    reason: leave.reason,
    status: "approved",
    requested_via: "manager",
    requested_by_user_id: session.userId,
    decided_by_user_id: session.userId,
    decided_at: now
  });
  if (error) return { error: "The leave could not be saved. Please try again." };
  await clearRosterForLeave(session.restaurantId, staffId, leave.start, leave.end);
  revalidateLeave(staffId);
  return { success: `Recorded ${formatDays(leave.days)} of leave for ${member.full_name}.` };
}

/** Cancel approved leave (e.g. plans changed). Shifts removed on approval are not restored. */
export async function cancelApprovedLeaveAction(formData: FormData) {
  const session = await managers();
  const requestId = field(formData, "request_id", 80);
  if (!UUID_PATTERN.test(requestId)) return;
  const request = await loadRequest(session.restaurantId, requestId);
  if (!request || request.status !== "approved") return;
  const { error } = await requireAdmin()
    .from("staff_leave_requests")
    .update({ status: "cancelled", decided_by_user_id: session.userId, decided_at: new Date().toISOString() })
    .eq("id", requestId)
    .eq("restaurant_id", session.restaurantId)
    .eq("status", "approved");
  if (error) return;
  await flagRosterWeeks(session.restaurantId, request.start_date, request.end_date);
  revalidateLeave(request.staff_id);
}

/** Owner only: give (or take back) annual leave days for one staff member, with a reason. */
export async function addLeaveAdjustmentAction(_previous: LeaveFormState, formData: FormData): Promise<LeaveFormState> {
  const session = await requireRestaurantRole([...STAFF_SALARY_ROLES], { area: "staff" });
  const staffId = field(formData, "staff_id", 80);
  if (!UUID_PATTERN.test(staffId)) return { error: "Choose a staff member." };
  const days = Number(field(formData, "days", 8));
  if (!Number.isFinite(days) || days === 0 || Math.abs(days) > 366 || Math.round(days * 2) !== days * 2) {
    return { error: "Enter the days to give (e.g. 14) or take back (e.g. -2), in half days." };
  }
  const reason = field(formData, "reason", 300);
  if (!reason) return { error: "Add a reason, e.g. “2027 annual leave”." };
  const member = await loadMember(session.restaurantId, staffId);
  if (!member) return { error: "Staff member not found." };

  const { error } = await requireAdmin().from("staff_leave_adjustments").insert({
    restaurant_id: session.restaurantId,
    staff_id: staffId,
    leave_type: "annual",
    days,
    reason,
    created_by_user_id: session.userId
  });
  if (error) return { error: "The adjustment could not be saved. Please try again." };
  revalidateLeave(staffId);
  return {
    success: `${days > 0 ? "Gave" : "Took back"} ${formatDays(Math.abs(days))} of annual leave ${days > 0 ? "to" : "from"} ${member.full_name}.`
  };
}
