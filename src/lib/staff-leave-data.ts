import "server-only";

import type { LeaveAdjustment, LeaveRequest } from "@/lib/staff-leave";
import { getSupabaseAdmin } from "@/lib/supabase";

// Leave reads. Callers must already have checked the session's role or
// resolved the staff link for this phone; every query is scoped by
// restaurant_id.

export const LEAVE_COLUMNS =
  "id,staff_id,leave_type,start_date,end_date,days,reason,status,requested_via,decided_at,decision_note,created_at";

function requireAdmin() {
  const admin = getSupabaseAdmin();
  if (!admin) throw new Error("Leave is unavailable.");
  return admin;
}

function normalize(rows: unknown[] | null): LeaveRequest[] {
  return ((rows ?? []) as LeaveRequest[]).map((row) => ({ ...row, days: Number(row.days) }));
}

/** Every request (all statuses), optionally for one person. Newest first. */
export async function getLeaveRequests(restaurantId: string, staffId?: string): Promise<LeaveRequest[]> {
  let query = requireAdmin().from("staff_leave_requests").select(LEAVE_COLUMNS).eq("restaurant_id", restaurantId);
  if (staffId) query = query.eq("staff_id", staffId);
  const { data, error } = await query.order("start_date", { ascending: false }).limit(5000);
  if (error) throw new Error("Leave could not be loaded.");
  return normalize(data);
}

/** Approved leave touching the date range. */
export async function getApprovedLeave(
  restaurantId: string,
  from: string,
  to: string,
  staffId?: string
): Promise<LeaveRequest[]> {
  let query = requireAdmin()
    .from("staff_leave_requests")
    .select(LEAVE_COLUMNS)
    .eq("restaurant_id", restaurantId)
    .eq("status", "approved")
    .lte("start_date", to)
    .gte("end_date", from);
  if (staffId) query = query.eq("staff_id", staffId);
  const { data, error } = await query.limit(2000);
  if (error) throw new Error("Leave could not be loaded.");
  return normalize(data);
}

export async function getLeaveAdjustments(restaurantId: string, staffId?: string) {
  let query = requireAdmin()
    .from("staff_leave_adjustments")
    .select("id,staff_id,days,reason,created_at")
    .eq("restaurant_id", restaurantId);
  if (staffId) query = query.eq("staff_id", staffId);
  const { data, error } = await query.order("created_at", { ascending: false }).limit(2000);
  if (error) throw new Error("Leave adjustments could not be loaded.");
  return ((data ?? []) as (LeaveAdjustment & { id: string; reason: string; created_at: string })[]).map((row) => ({
    ...row,
    days: Number(row.days)
  }));
}

/** Whether this person has pending or approved leave overlapping the range (other than `exceptId`). */
export async function hasOverlappingLeave(
  restaurantId: string,
  staffId: string,
  start: string,
  end: string,
  options: { statuses?: ReadonlyArray<"pending" | "approved">; exceptId?: string } = {}
): Promise<boolean> {
  let query = requireAdmin()
    .from("staff_leave_requests")
    .select("id")
    .eq("restaurant_id", restaurantId)
    .eq("staff_id", staffId)
    .in("status", [...(options.statuses ?? ["pending", "approved"])])
    .lte("start_date", end)
    .gte("end_date", start);
  if (options.exceptId) query = query.neq("id", options.exceptId);
  const { data, error } = await query.limit(1);
  if (error) throw new Error("Leave could not be checked.");
  return (data ?? []).length > 0;
}
