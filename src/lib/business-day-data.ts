import "server-only";

import { parseBusinessDayCloseReportSnapshot } from "@/lib/business-day";
import { getSupabaseAdmin } from "@/lib/supabase";
import type { RestaurantAdminSession } from "@/lib/super-admin-auth";
import type { BusinessDay, ShiftOtherIncomeEntry } from "@/lib/types";

export async function getOtherIncomeForReport(
  restaurantId: string,
  startIso: string,
  endExclusiveIso: string
) {
  const supabase = getSupabaseAdmin();
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("shift_other_income_entries")
    .select("*")
    .eq("restaurant_id", restaurantId)
    .is("voided_at", null)
    .gte("recorded_at", startIso)
    .lt("recorded_at", endExclusiveIso)
    .order("recorded_at", { ascending: false });
  if (error) throw new Error("Other income report could not be loaded.");
  return (data ?? []) as ShiftOtherIncomeEntry[];
}

export async function getOpenBusinessDay(session: RestaurantAdminSession) {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;

  const { data, error } = await supabase
    .from("business_days")
    .select("*")
    .eq("restaurant_id", session.restaurantId)
    .eq("status", "open")
    .maybeSingle();
  if (error) throw new Error("Business day could not be loaded.");
  if (!data) return null;

  const { data: shifts, error: shiftsError } = await supabase
    .from("restaurant_shifts")
    .select("*")
    .eq("restaurant_id", session.restaurantId)
    .eq("business_day_id", data.id)
    .order("opened_at", { ascending: true });
  if (shiftsError) throw new Error("Business day shifts could not be loaded.");

  return { day: data as BusinessDay, shifts: shifts ?? [] };
}

export async function getPreviousBusinessDays(
  session: RestaurantAdminSession,
  { page, start, end }: { page: number; start?: string; end?: string }
) {
  const pageSize = 25;
  const supabase = getSupabaseAdmin();
  if (!supabase || session.role === "staff") return { items: [], total: 0, pageSize };

  let query = supabase
    .from("business_days")
    .select("*", { count: "exact" })
    .eq("restaurant_id", session.restaurantId)
    .eq("status", "closed")
    .order("business_date", { ascending: false })
    .order("id", { ascending: false });
  if (start) query = query.gte("business_date", start);
  if (end) query = query.lte("business_date", end);

  const offset = (page - 1) * pageSize;
  const { data, count, error } = await query.range(offset, offset + pageSize - 1);
  if (error && error.code !== "PGRST103") {
    throw new Error("Closed history could not be loaded.");
  }
  const total = count ?? (await query.range(0, 0)).count;
  if (total === null) throw new Error("Closed history could not be loaded.");
  return { items: (data ?? []) as BusinessDay[], total, pageSize };
}

export async function getBusinessDayReportView(
  session: RestaurantAdminSession,
  businessDayId: string
) {
  if (session.role === "staff") return null;
  const supabase = getSupabaseAdmin();
  if (!supabase) throw new Error("Business day report service is unavailable.");

  const { data, error } = await supabase
    .from("business_day_close_reports")
    .select("*")
    .eq("restaurant_id", session.restaurantId)
    .eq("business_day_id", businessDayId)
    .order("version", { ascending: false });
  if (error) throw new Error("Business day report could not be loaded.");

  const reports = (data ?? []).map((row) => {
    const snapshot = parseBusinessDayCloseReportSnapshot(row.snapshot);
    if (!snapshot) throw new Error("A business day report contains invalid data.");
    return { ...row, snapshot };
  });
  return reports.length ? { reports } : null;
}
