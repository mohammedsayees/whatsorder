import "server-only";

import { formatCurrency } from "@/lib/currency";
import { formatRestaurantShortDateTime } from "@/lib/date-time";
import { sendRiderWhatsApp } from "@/lib/rider-whatsapp";
import { advanceDecisionMessage, parseAdvanceAmount, type SalaryAdvance } from "@/lib/staff-advances";
import { getAdvance, getAdvanceRoom } from "@/lib/staff-advances-data";
import { fromFils } from "@/lib/staff-payroll";
import { getRestaurantLocalization } from "@/lib/localization";
import { LOCATION_STATUS_LABELS, isoToLocal, overlapMessage, rangesOverlap, type AttendanceSession } from "@/lib/staff-attendance";
import { CLOCK_REQUEST_COLUMNS, SESSION_COLUMNS, type ClockRequest } from "@/lib/staff-attendance-data";
import { closeChecklistRuns } from "@/lib/staff-checklist-data";
import { LEAVE_COLUMNS, hasOverlappingLeave } from "@/lib/staff-leave-data";
import { calendarDays, formatDays, leaveDecisionMessage, type LeaveRequest } from "@/lib/staff-leave";
import { sendStaffPush } from "@/lib/staff-push";
import { mondayOf, shortDate } from "@/lib/staff-roster";
import { recordStaffAlert } from "@/lib/staff-team-alerts-data";
import { getSupabaseAdmin } from "@/lib/supabase";
import type { RestaurantLocalization } from "@/lib/types";
import { buildWhatsAppUrl } from "@/lib/whatsapp";

// Deciding staff requests (leave, clock in/out). Shared by the dashboard and
// the staff page of a linked owner/manager, so both run the same checks. The
// caller has already verified who is deciding and their role; every query
// here is scoped by the decider's restaurant_id.

export type DecisionChannel = "dashboard" | "staff_page";

export type Decider = {
  restaurantId: string;
  /** Dashboard login recorded as decided_by_user_id. */
  userId: string;
  via: DecisionChannel;
  restaurant: Partial<RestaurantLocalization> & { name: string; phone_country_code?: string | null };
  /** Staff profile of the decider, when deciding from their staff page: they can't decide their own request. */
  staffId?: string | null;
};

export const OWN_REQUEST_ERROR = "You can't decide your own request. Another owner or manager has to.";

function requireAdmin() {
  const admin = getSupabaseAdmin();
  if (!admin) throw new Error("Staff records are unavailable.");
  return admin;
}

export type DecisionMember = {
  id: string;
  full_name: string;
  phone: string;
  status: string;
  joining_date: string;
  leaving_date: string | null;
};

export async function loadDecisionMember(restaurantId: string, staffId: string): Promise<DecisionMember | null> {
  const { data, error } = await requireAdmin()
    .from("staff_members")
    .select("id,full_name,phone,status,joining_date,leaving_date")
    .eq("id", staffId)
    .eq("restaurant_id", restaurantId)
    .maybeSingle();
  if (error) throw new Error("Staff member could not be loaded.");
  return (data as DecisionMember | null) ?? null;
}

export async function loadLeaveRequest(restaurantId: string, requestId: string): Promise<LeaveRequest | null> {
  const { data, error } = await requireAdmin()
    .from("staff_leave_requests")
    .select(LEAVE_COLUMNS)
    .eq("id", requestId)
    .eq("restaurant_id", restaurantId)
    .maybeSingle();
  if (error) throw new Error("Leave could not be loaded.");
  return data ? ({ ...(data as LeaveRequest), days: Number((data as LeaveRequest).days) } as LeaveRequest) : null;
}

export async function flagRosterWeeks(restaurantId: string, start: string, end: string) {
  await requireAdmin()
    .from("staff_roster_weeks")
    .update({ changed_since_publish: true })
    .eq("restaurant_id", restaurantId)
    .gte("week_start", mondayOf(start))
    .lte("week_start", mondayOf(end));
}

/**
 * Approved leave replaces the roster: remove that person's shifts and days
 * off in the range and flag any published weeks so the manager re-sends them.
 */
export async function clearRosterForLeave(restaurantId: string, staffId: string, start: string, end: string) {
  await requireAdmin()
    .from("staff_roster_entries")
    .delete()
    .eq("restaurant_id", restaurantId)
    .eq("staff_id", staffId)
    .gte("work_date", start)
    .lte("work_date", end);
  await flagRosterWeeks(restaurantId, start, end);
}

/** WhatsApp the staff member; when it can't, hand the decider a link to send it themselves. */
export async function notifyStaffMember(input: {
  restaurantId: string;
  phoneCountryCode?: string | null;
  phone: string;
  message: string;
}): Promise<{ warning?: string; manualWhatsAppUrl?: string }> {
  const manual = { manualWhatsAppUrl: buildWhatsAppUrl(input.phone, input.message, input.phoneCountryCode ?? undefined) };
  try {
    const result = await sendRiderWhatsApp({
      restaurantId: input.restaurantId,
      phone: input.phone,
      phoneCountryCode: input.phoneCountryCode,
      message: input.message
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

export type LeaveDecision =
  | { error: string }
  | {
      success: string;
      approved: boolean;
      request: LeaveRequest;
      member: DecisionMember;
      days: number;
      /** For the staff member on WhatsApp. */
      message: string;
    };

/** Approve or reject a pending leave request. The caller tells the person. */
export async function decideLeaveRequest(
  decider: Decider,
  input: { requestId: string; decision: "approve" | "reject"; note: string | null; daysRaw: string }
): Promise<LeaveDecision> {
  const admin = requireAdmin();
  const request = await loadLeaveRequest(decider.restaurantId, input.requestId);
  if (!request) return { error: "Leave request not found." };
  if (decider.staffId && request.staff_id === decider.staffId) return { error: OWN_REQUEST_ERROR };
  if (request.status !== "pending") return { error: "This request has already been decided." };
  const member = await loadDecisionMember(decider.restaurantId, request.staff_id);
  if (!member) return { error: "Staff member not found." };

  const approved = input.decision === "approve";
  let days = request.days;
  if (approved) {
    if (input.daysRaw) {
      const parsed = Number(input.daysRaw);
      const span = calendarDays(request.start_date, request.end_date);
      if (!Number.isFinite(parsed) || parsed <= 0 || parsed > span || Math.round(parsed * 2) !== parsed * 2) {
        return { error: `Days counted must be between 0.5 and ${span}, in half days.` };
      }
      days = parsed;
    }
    const overlap = await hasOverlappingLeave(decider.restaurantId, request.staff_id, request.start_date, request.end_date, {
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
      decided_by_user_id: decider.userId,
      decided_via: decider.via,
      decided_at: new Date().toISOString(),
      decision_note: input.note
    })
    .eq("id", input.requestId)
    .eq("restaurant_id", decider.restaurantId)
    .eq("status", "pending")
    .select("id");
  if (error) return { error: "The decision could not be saved. Please try again." };
  if (!data || data.length === 0) return { error: "This request has already been decided." };

  if (approved) await clearRosterForLeave(decider.restaurantId, request.staff_id, request.start_date, request.end_date);

  return {
    success: approved ? `Approved ${formatDays(days)} for ${member.full_name}.` : `Request from ${member.full_name} not approved.`,
    approved,
    request,
    member,
    days,
    message: leaveDecisionMessage({
      staffName: member.full_name,
      restaurantName: decider.restaurant.name,
      leaveType: request.leave_type,
      startLabel: shortDate(request.start_date),
      endLabel: shortDate(request.end_date),
      approved,
      note: input.note
    })
  };
}

/**
 * Sessions that could overlap [startIso, endIso] (open end = still working):
 * any that start before the range ends and end (or are still open) after it
 * starts. Catches long forgotten clock-outs that began days earlier.
 */
export async function staffSessionsAround(restaurantId: string, staffId: string, startIso: string, endIso: string | null = null) {
  let query = requireAdmin()
    .from("staff_attendance_sessions")
    .select(SESSION_COLUMNS)
    .eq("restaurant_id", restaurantId)
    .eq("staff_id", staffId)
    .or(`clock_out_at.is.null,clock_out_at.gt.${new Date(startIso).toISOString()}`);
  if (endIso) query = query.lt("clock_in_at", new Date(endIso).toISOString());
  const { data, error } = await query.order("clock_in_at", { ascending: true }).limit(50);
  if (error) throw new Error("Attendance could not be loaded.");
  return (data ?? []) as AttendanceSession[];
}

/** A manager clocked someone out: record their checklists as they stand. Best effort. */
export async function closeChecklistsForManagerClockOut(input: {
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

export type ClockDecision =
  | { error: string }
  | { success: string; approved: boolean; request: ClockRequest };

/** Approve (creating or closing the shift) or reject a pending clock in/out request. */
export async function decideClockRequest(
  decider: Decider,
  input: { requestId: string; decision: "approve" | "reject" }
): Promise<ClockDecision> {
  const admin = requireAdmin();
  const restaurantId = decider.restaurantId;
  const { utcOffset } = getRestaurantLocalization(decider.restaurant);

  const { data } = await admin
    .from("staff_clock_requests")
    .select(CLOCK_REQUEST_COLUMNS)
    .eq("id", input.requestId)
    .eq("restaurant_id", restaurantId)
    .maybeSingle();
  const request = data as ClockRequest | null;
  if (request && decider.staffId && request.staff_id === decider.staffId) return { error: OWN_REQUEST_ERROR };
  if (!request || request.status !== "pending") return { error: "This request was already handled." };
  if (input.decision === "approve" && request.intent === "in") {
    const nearby = await staffSessionsAround(restaurantId, request.staff_id, request.requested_at);
    const clash = nearby.find((other) =>
      rangesOverlap({ start: request.requested_at, end: null }, { start: other.clock_in_at, end: other.clock_out_at })
    );
    if (clash) {
      const message = overlapMessage(clash, (iso) => formatRestaurantShortDateTime(iso, decider.restaurant));
      return { error: `${message} Or reject this request.` };
    }
  }

  // Claim it first, so two managers can't both approve it.
  const decidedAt = new Date().toISOString();
  const { data: claimed, error: claimError } = await admin
    .from("staff_clock_requests")
    .update({
      status: input.decision === "approve" ? "approved" : "rejected",
      decided_by_user_id: decider.userId,
      decided_via: decider.via,
      decided_at: decidedAt
    })
    .eq("id", input.requestId)
    .eq("restaurant_id", restaurantId)
    .eq("status", "pending")
    .select("id");
  if (claimError) return { error: "Couldn't save. Please try again." };
  if (!claimed || claimed.length === 0) return { error: "This request was already handled." };
  if (input.decision === "reject") return { success: "Rejected.", approved: false, request };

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
      .update({ status: "pending", decided_by_user_id: null, decided_via: null, decided_at: null })
      .eq("id", input.requestId)
      .eq("restaurant_id", restaurantId);
  };

  if (request.intent === "in") {
    const { data: created, error } = await admin
      .from("staff_attendance_sessions")
      .insert({
        restaurant_id: restaurantId,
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
    await admin.from("staff_clock_requests").update({ session_id: created.id }).eq("id", input.requestId).eq("restaurant_id", restaurantId);
    await admin.from("staff_attendance_corrections").insert({
      restaurant_id: restaurantId,
      staff_id: request.staff_id,
      session_id: created.id,
      action: "added",
      new_clock_in_at: request.requested_at,
      reason,
      corrected_by_user_id: decider.userId
    });
  } else {
    const { data: updated, error } = await admin
      .from("staff_attendance_sessions")
      .update({ clock_out_at: request.requested_at, out_source: "manager", ...location("out") })
      .eq("id", request.session_id as string)
      .eq("restaurant_id", restaurantId)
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
      restaurant_id: restaurantId,
      staff_id: request.staff_id,
      session_id: closed.id,
      action: "clocked_out",
      old_clock_in_at: closed.clock_in_at,
      new_clock_in_at: closed.clock_in_at,
      new_clock_out_at: request.requested_at,
      reason,
      corrected_by_user_id: decider.userId
    });
    await closeChecklistsForManagerClockOut({
      restaurantId,
      staffId: request.staff_id,
      sessionId: closed.id,
      workDate: closed.work_date,
      clockInAt: closed.clock_in_at,
      closedAt: request.requested_at
    });
  }

  return { success: request.intent === "in" ? "Approved: clocked in." : "Approved: clocked out.", approved: true, request };
}

export type AdvanceDecision =
  | { error: string }
  | {
      success: string;
      approved: boolean;
      advance: SalaryAdvance;
      member: DecisionMember;
      /** Formatted amount approved, empty when rejected. */
      amount: string;
      message: string;
    };

/**
 * Approve (optionally a different amount) or reject a salary advance request.
 * Owners only: the caller checks the role (and, on the staff page, the PIN).
 * Over the owner's limit needs `overLimit`.
 */
export async function decideAdvanceRequest(
  decider: Decider,
  input: { advanceId: string; decision: "approve" | "reject"; note: string | null; amountRaw: string; overLimit: boolean }
): Promise<AdvanceDecision> {
  const money = (fils: number) => formatCurrency(fromFils(fils), decider.restaurant);
  const advance = await getAdvance(decider.restaurantId, input.advanceId);
  if (!advance) return { error: "Advance request not found." };
  if (decider.staffId && advance.staff_id === decider.staffId) return { error: OWN_REQUEST_ERROR };
  if (advance.status !== "requested") return { error: "This request has already been decided." };
  const member = await loadDecisionMember(decider.restaurantId, advance.staff_id);
  if (!member) return { error: "Staff member not found." };

  const approved = input.decision === "approve";
  let amountFils: number | null = null;
  if (approved) {
    amountFils = input.amountRaw ? parseAdvanceAmount(input.amountRaw) : advance.requested_fils;
    if (!amountFils) return { error: "Enter the amount to approve." };
    if (!input.overLimit) {
      const room = await getAdvanceRoom(decider.restaurantId, advance.staff_id);
      if (room && amountFils > room.availableFils) {
        const why = room.salaryKnown
          ? `The limit allows ${money(room.availableFils)} more (${room.limitPercent}% of monthly salary, less what's owed).`
          : "No salary is set for this person, so the limit can't be worked out.";
        return { error: `${why} Tick “Above the limit” to go ahead anyway.` };
      }
    }
  }

  const { data, error } = await requireAdmin()
    .from("staff_salary_advances")
    .update({
      status: approved ? "approved" : "rejected",
      amount_fils: amountFils,
      decided_by_user_id: decider.userId,
      decided_via: decider.via,
      decided_at: new Date().toISOString(),
      decision_note: input.note
    })
    .eq("id", input.advanceId)
    .eq("restaurant_id", decider.restaurantId)
    .eq("status", "requested")
    .select("id");
  if (error) return { error: "The decision could not be saved. Please try again." };
  if (!data || data.length === 0) return { error: "This request has already been decided." };

  const amount = amountFils ? money(amountFils) : "";
  return {
    success: approved
      ? `Approved ${amount} for ${member.full_name}. Mark it as given when you hand it over.`
      : `Request from ${member.full_name} not approved.`,
    approved,
    advance,
    member,
    amount,
    message: advanceDecisionMessage({
      staffName: member.full_name,
      restaurantName: decider.restaurant.name,
      approved,
      amount,
      note: input.note
    })
  };
}

/** Who decided, for the other managers: their staff profile name, else their role. */
async function deciderLabel(restaurantId: string, userId: string, fallback: string): Promise<string> {
  try {
    const { data } = await requireAdmin()
      .from("staff_members")
      .select("full_name")
      .eq("restaurant_id", restaurantId)
      .eq("user_id", userId)
      .maybeSingle();
    return ((data as { full_name?: string } | null)?.full_name ?? "").trim() || fallback;
  } catch {
    return fallback;
  }
}

/**
 * After a decision: ring the requester's staff page, and add "approved by …"
 * to the other owners' and managers' team alerts so nobody acts twice. Run
 * after the response; best effort, never throws.
 */
export async function announceStaffDecision(input: {
  decider: Decider;
  deciderFallbackName: string;
  kind: "leave_decided" | "clock_request_decided" | "advance_decided";
  /** Who else hears about it. Default managers; salary decisions: owners. */
  audience?: "managers" | "owners";
  approved: boolean;
  subjectStaffId: string;
  subjectName: string;
  /** e.g. "leave (2 days)" or "clock-in request". */
  what: string;
}): Promise<void> {
  const admin = getSupabaseAdmin();
  if (!admin) return;
  const { decider } = input;
  const restaurantName = decider.restaurant.name;
  const outcome = input.approved ? "approved" : "not approved";
  try {
    await sendStaffPush({
      admin,
      restaurantId: decider.restaurantId,
      staffId: input.subjectStaffId,
      payload: {
        title: `${input.approved ? "✅" : "❌"} Your ${input.what} was ${outcome}`,
        body: `${restaurantName} · Tap to open your staff page.`,
        tag: `decision-${input.kind}-${input.subjectStaffId}`
      },
      ttlSeconds: 24 * 60 * 60
    });
  } catch {
    // The decision is on their staff page either way.
  }
  try {
    const by = await deciderLabel(decider.restaurantId, decider.userId, input.deciderFallbackName);
    const title = `${input.approved ? "✅" : "❌"} ${input.subjectName}'s ${input.what} ${outcome} by ${by}`;
    await recordStaffAlert(admin, {
      restaurantId: decider.restaurantId,
      kind: input.kind,
      audience: input.audience ?? "managers",
      subjectStaffId: input.subjectStaffId,
      title,
      body: `${title}${decider.via === "staff_page" ? " (from their staff page)" : ""}.`,
      whatsappStatus: "not_configured"
    });
  } catch {
    // Informational only.
  }
}
