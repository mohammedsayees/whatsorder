import "server-only";

import { parseBusinessDayCloseReportSnapshot } from "@/lib/business-day";
import { getSupabaseAdmin } from "@/lib/supabase";
import { UNBILLED_SALE, unbilledFromEntries } from "@/lib/unbilled-sales";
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
  limit = 30
) {
  const supabase = getSupabaseAdmin();
  if (!supabase || session.role === "staff") return [];

  const { data, error } = await supabase
    .from("business_days")
    .select("*")
    .eq("restaurant_id", session.restaurantId)
    .eq("status", "closed")
    .order("business_date", { ascending: false })
    .limit(Math.min(100, Math.max(1, limit)));
  if (error) throw new Error("Previous business days could not be loaded.");
  return (data ?? []) as BusinessDay[];
}

/**
 * Which of the given business days of this tenant are closed (so have a day
 * report). Staff cannot open day reports, so they get none.
 */
export async function getClosedBusinessDayIds(
  session: RestaurantAdminSession,
  businessDayIds: Array<string | null | undefined>
): Promise<Set<string>> {
  const ids = [...new Set(businessDayIds.filter((id): id is string => Boolean(id)))];
  if (session.role === "staff" || !ids.length) return new Set();
  const supabase = getSupabaseAdmin();
  if (!supabase) return new Set();
  const { data, error } = await supabase
    .from("business_days")
    .select("id")
    .eq("restaurant_id", session.restaurantId)
    .eq("status", "closed")
    .in("id", ids);
  if (error) throw new Error("Business days could not be loaded.");
  return new Set((data ?? []).map((row) => String(row.id)));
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

/**
 * Unbilled sales (by payment method) recorded in the given shifts of this
 * tenant. Day reports store only the category total, so the cash part is
 * read from the entries; voids after close are excluded, as in shift reports.
 */
export async function getUnbilledSalesForShifts(
  session: RestaurantAdminSession,
  shiftIds: string[]
) {
  const supabase = getSupabaseAdmin();
  if (!supabase || !shiftIds.length) return unbilledFromEntries([]);
  const { data, error } = await supabase
    .from("shift_other_income_entries")
    .select("category, payment_method, amount, voided_at")
    .eq("restaurant_id", session.restaurantId)
    .eq("category", UNBILLED_SALE)
    .in("shift_id", shiftIds);
  if (error) throw new Error("Unbilled sales could not be loaded.");
  return unbilledFromEntries(
    (data ?? []).map((entry) => ({ ...entry, amount: Number(entry.amount) }))
  );
}

export type DayCardPaidOut = {
  id: string;
  shift_id: string;
  amount: number;
  reason: string;
  recorded_at: string;
};

/**
 * Suppliers paid with the business card in the given shifts of this tenant.
 * Card paid-outs can only change while a shift is open, so for a closed day
 * this matches the shift reports. They are not in any receipt or cash total.
 */
export async function getCardPaidOutsForShifts(
  session: RestaurantAdminSession,
  shiftIds: string[]
): Promise<{ total: number; entries: DayCardPaidOut[] }> {
  const supabase = getSupabaseAdmin();
  if (!supabase || !shiftIds.length) return { total: 0, entries: [] };
  const { data, error } = await supabase
    .from("shift_card_paid_outs")
    .select("id, shift_id, amount, reason, recorded_at")
    .eq("restaurant_id", session.restaurantId)
    .in("shift_id", shiftIds)
    .is("voided_at", null)
    .order("recorded_at")
    .limit(500);
  if (error) throw new Error("Card paid-outs could not be loaded.");
  const entries = (data ?? []).map((row) => ({
    id: String(row.id),
    shift_id: String(row.shift_id),
    amount: Number(row.amount),
    reason: String(row.reason),
    recorded_at: String(row.recorded_at)
  }));
  const totalMinor = entries.reduce((sum, entry) => sum + Math.round(entry.amount * 100), 0);
  return { total: totalMinor / 100, entries };
}

export type DayLateOrder = {
  id: string;
  shift_id: string;
  total: number;
  payment_method: string;
  /** When the payment was taken (offline), if recorded. */
  punched_at: string | null;
  /** When the order synced. */
  created_at: string;
};

/**
 * Offline orders of this tenant's day shifts that synced after the day was
 * closed. Paid before their shift closed, but the day report is final, so
 * they are not in any of its totals. Orders that synced before the day closed
 * were folded into their shift report and so are already in the day report.
 */
export async function getLateOrdersAfterDayClose(
  session: RestaurantAdminSession,
  shiftIds: string[],
  dayClosedAtIso: string
): Promise<DayLateOrder[]> {
  const supabase = getSupabaseAdmin();
  if (!supabase || !shiftIds.length) return [];
  const { data, error } = await supabase
    .from("orders")
    .select("id, shift_id, total, payment_method, punched_at, created_at")
    .eq("restaurant_id", session.restaurantId)
    .eq("late_shift_entry", true)
    .eq("status", "Completed")
    .in("shift_id", shiftIds)
    .gte("created_at", dayClosedAtIso)
    .order("created_at")
    .limit(200);
  if (error) throw new Error("Late offline orders could not be loaded.");
  return (data ?? []).map((row) => ({
    id: String(row.id),
    shift_id: String(row.shift_id),
    total: Number(row.total),
    payment_method: String(row.payment_method ?? ""),
    punched_at: row.punched_at ? String(row.punched_at) : null,
    created_at: String(row.created_at)
  }));
}
