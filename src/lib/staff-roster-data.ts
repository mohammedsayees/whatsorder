import "server-only";

import type { StaffMember } from "@/lib/staff";
import { addDays, type RosterEntry, type ShiftTemplate } from "@/lib/staff-roster";
import { getSupabaseAdmin } from "@/lib/supabase";

// Roster reads. Callers must already have checked the session's role (or, for
// the staff page, resolved the private link); every query is scoped by
// restaurant_id.

export const ROSTER_ENTRY_COLUMNS =
  "id,staff_id,work_date,entry_kind,start_time,end_time,break_minutes,template_id,note";
const TEMPLATE_COLUMNS = "id,name,start_time,end_time,break_minutes";

export type RosterStaff = Pick<
  StaffMember,
  "id" | "full_name" | "job_title" | "phone" | "status" | "joining_date" | "leaving_date" | "weekly_day_off"
>;

export type RosterWeekPublication = {
  published_at: string;
  changed_since_publish: boolean;
} | null;

function requireAdmin() {
  const admin = getSupabaseAdmin();
  if (!admin) throw new Error("The roster is unavailable.");
  return admin;
}

/** Staff employed at any point in the week, in name order. */
export async function getRosterStaff(restaurantId: string, weekStart: string): Promise<RosterStaff[]> {
  const admin = requireAdmin();
  const weekEnd = addDays(weekStart, 6);
  const { data, error } = await admin
    .from("staff_members")
    .select("id,full_name,job_title,phone,status,joining_date,leaving_date,weekly_day_off")
    .eq("restaurant_id", restaurantId)
    .lte("joining_date", weekEnd)
    .or(`leaving_date.is.null,leaving_date.gte.${weekStart}`)
    .order("full_name", { ascending: true })
    .limit(500);
  if (error) throw new Error("Staff could not be loaded.");
  return (data ?? []) as RosterStaff[];
}

export async function getRosterEntries(
  restaurantId: string,
  fromDate: string,
  toDate: string,
  staffId?: string
): Promise<RosterEntry[]> {
  const admin = requireAdmin();
  let query = admin
    .from("staff_roster_entries")
    .select(ROSTER_ENTRY_COLUMNS)
    .eq("restaurant_id", restaurantId)
    .gte("work_date", fromDate)
    .lte("work_date", toDate);
  if (staffId) query = query.eq("staff_id", staffId);
  const { data, error } = await query.order("work_date", { ascending: true }).limit(5000);
  if (error) throw new Error("The roster could not be loaded.");
  return (data ?? []) as RosterEntry[];
}

export async function getShiftTemplates(restaurantId: string): Promise<ShiftTemplate[]> {
  const admin = requireAdmin();
  const { data, error } = await admin
    .from("staff_shift_templates")
    .select(TEMPLATE_COLUMNS)
    .eq("restaurant_id", restaurantId)
    .order("start_time", { ascending: true })
    .limit(50);
  if (error) throw new Error("Shift templates could not be loaded.");
  return (data ?? []) as ShiftTemplate[];
}

export async function getRosterPublication(
  restaurantId: string,
  weekStart: string
): Promise<RosterWeekPublication> {
  const admin = requireAdmin();
  const { data, error } = await admin
    .from("staff_roster_weeks")
    .select("published_at,changed_since_publish")
    .eq("restaurant_id", restaurantId)
    .eq("week_start", weekStart)
    .maybeSingle();
  if (error) throw new Error("The roster could not be loaded.");
  return (data as RosterWeekPublication) ?? null;
}

export async function getRosterWeek(restaurantId: string, weekStart: string) {
  const [staff, entries, templates, publication] = await Promise.all([
    getRosterStaff(restaurantId, weekStart),
    getRosterEntries(restaurantId, weekStart, addDays(weekStart, 6)),
    getShiftTemplates(restaurantId),
    getRosterPublication(restaurantId, weekStart)
  ]);
  return { staff, entries, templates, publication };
}

/**
 * A staff member's own roster for the given weeks, published weeks only:
 * drafts are never shown on the staff page.
 */
export async function getPublishedRosterForStaff(
  restaurantId: string,
  staffId: string,
  weekStarts: string[]
): Promise<{ weekStart: string; entries: RosterEntry[] }[]> {
  const admin = requireAdmin();
  const { data, error } = await admin
    .from("staff_roster_weeks")
    .select("week_start")
    .eq("restaurant_id", restaurantId)
    .in("week_start", weekStarts);
  if (error) throw new Error("The roster could not be loaded.");
  const published = weekStarts.filter((week) =>
    (data ?? []).some((row: { week_start: string }) => row.week_start === week)
  );
  if (published.length === 0) return [];

  const entries = await getRosterEntries(
    restaurantId,
    published[0],
    addDays(published[published.length - 1], 6),
    staffId
  );
  return published.map((weekStart) => {
    const end = addDays(weekStart, 6);
    return {
      weekStart,
      entries: entries.filter((entry) => entry.work_date >= weekStart && entry.work_date <= end)
    };
  });
}
