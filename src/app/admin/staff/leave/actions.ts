"use server";

import { revalidatePath } from "next/cache";
import { sendRiderWhatsApp } from "@/lib/rider-whatsapp";
import { STAFF_MANAGEMENT_ROLES, STAFF_SALARY_ROLES } from "@/lib/staff";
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
import { buildWhatsAppUrl } from "@/lib/whatsapp";

// Manager leave writes: approve / reject requests, record leave on someone's
// behalf, cancel approved leave, and adjust balances. Every query is scoped
// by the session's restaurant_id.

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type LeaveFormState = { error?: string; success?: string; warning?: string; manualWhatsAppUrl?: string };

function field(formData: FormData, key: string, maxLength: number) {
  return String(formData.get(key) ?? "").trim().slice(0, maxLength);
}

function managers() {
  return requireRestaurantRole([...STAFF_MANAGEMENT_ROLES]);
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

type Member = { id: string; full_name: string; phone: string; status: string; joining_date: string; leaving_date: string | null };

async function loadMember(restaurantId: string, staffId: string): Promise<Member | null> {
  const { data, error } = await requireAdmin()
    .from("staff_members")
    .select("id,full_name,phone,status,joining_date,leaving_date")
    .eq("id", staffId)
    .eq("restaurant_id", restaurantId)
    .maybeSingle();
  if (error) throw new Error("Staff member could not be loaded.");
  return (data as Member | null) ?? null;
}

/**
 * Approved leave replaces the roster: remove that person's shifts and days
 * off in the range and flag any published weeks so the manager re-sends them.
 */
async function clearRosterForLeave(restaurantId: string, staffId: string, start: string, end: string) {
  const admin = requireAdmin();
  await admin
    .from("staff_roster_entries")
    .delete()
    .eq("restaurant_id", restaurantId)
    .eq("staff_id", staffId)
    .gte("work_date", start)
    .lte("work_date", end);
  await flagRosterWeeks(restaurantId, start, end);
}

async function flagRosterWeeks(restaurantId: string, start: string, end: string) {
  await requireAdmin()
    .from("staff_roster_weeks")
    .update({ changed_since_publish: true })
    .eq("restaurant_id", restaurantId)
    .gte("week_start", mondayOf(start))
    .lte("week_start", mondayOf(end));
}

async function loadRequest(restaurantId: string, requestId: string): Promise<LeaveRequest | null> {
  const { data, error } = await requireAdmin()
    .from("staff_leave_requests")
    .select(LEAVE_COLUMNS)
    .eq("id", requestId)
    .eq("restaurant_id", restaurantId)
    .maybeSingle();
  if (error) throw new Error("Leave could not be loaded.");
  return data ? ({ ...(data as LeaveRequest), days: Number((data as LeaveRequest).days) } as LeaveRequest) : null;
}

/** Approve or reject a pending request, then tell the person on WhatsApp. */
export async function decideLeaveAction(_previous: LeaveFormState, formData: FormData): Promise<LeaveFormState> {
  const session = await managers();
  const admin = requireAdmin();
  const requestId = field(formData, "request_id", 80);
  const decision = field(formData, "decision", 10);
  const note = field(formData, "note", 300) || null;
  if (!UUID_PATTERN.test(requestId) || (decision !== "approve" && decision !== "reject")) {
    return { error: "Refresh the page and try again." };
  }

  const request = await loadRequest(session.restaurantId, requestId);
  if (!request) return { error: "Leave request not found." };
  if (request.status !== "pending") return { error: "This request has already been decided." };
  const member = await loadMember(session.restaurantId, request.staff_id);
  if (!member) return { error: "Staff member not found." };

  const approved = decision === "approve";
  let days = request.days;
  if (approved) {
    const daysRaw = field(formData, "days", 6);
    if (daysRaw) {
      const parsed = Number(daysRaw);
      const span = calendarDays(request.start_date, request.end_date);
      if (!Number.isFinite(parsed) || parsed <= 0 || parsed > span || Math.round(parsed * 2) !== parsed * 2) {
        return { error: `Days counted must be between 0.5 and ${span}, in half days.` };
      }
      days = parsed;
    }
    const overlap = await hasOverlappingLeave(session.restaurantId, request.staff_id, request.start_date, request.end_date, {
      statuses: ["approved"],
      exceptId: request.id
    });
    if (overlap) {
      return { error: `${member.full_name} already has approved leave on some of these days.` };
    }
  }

  const { data, error } = await admin
    .from("staff_leave_requests")
    .update({
      status: approved ? "approved" : "rejected",
      days,
      decided_by_user_id: session.userId,
      decided_at: new Date().toISOString(),
      decision_note: note
    })
    .eq("id", requestId)
    .eq("restaurant_id", session.restaurantId)
    .eq("status", "pending")
    .select("id");
  if (error) return { error: "The decision could not be saved. Please try again." };
  if (!data || data.length === 0) return { error: "This request has already been decided." };

  if (approved) await clearRosterForLeave(session.restaurantId, request.staff_id, request.start_date, request.end_date);
  revalidateLeave(request.staff_id);

  const success = approved
    ? `Approved ${formatDays(days)} for ${member.full_name}.`
    : `Request from ${member.full_name} not approved.`;
  const message = leaveDecisionMessage({
    staffName: member.full_name,
    restaurantName: session.restaurant.name,
    leaveType: request.leave_type,
    startLabel: shortDate(request.start_date),
    endLabel: shortDate(request.end_date),
    approved,
    note
  });
  return { success, ...(await notify(session, member.phone, message)) };
}

/** Send the decision; when WhatsApp can't deliver, hand the manager a link to send it themselves. */
async function notify(
  session: Awaited<ReturnType<typeof managers>>,
  phone: string,
  message: string
): Promise<Pick<LeaveFormState, "warning" | "manualWhatsAppUrl">> {
  const manual = { manualWhatsAppUrl: buildWhatsAppUrl(phone, message, session.restaurant.phone_country_code) };
  try {
    const result = await sendRiderWhatsApp({
      restaurantId: session.restaurantId,
      phone,
      phoneCountryCode: session.restaurant.phone_country_code,
      message
    });
    if (result.delivered) return {};
    return {
      warning:
        result.reason === "no_open_service_window"
          ? "WhatsApp couldn't send because this number hasn't messaged the restaurant in the last 24 hours. Send it yourself:"
          : "WhatsApp didn't accept the message. Send it yourself:",
      ...manual
    };
  } catch {
    return { warning: "WhatsApp is not connected. Send it yourself:", ...manual };
  }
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
  const session = await requireRestaurantRole([...STAFF_SALARY_ROLES]);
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
