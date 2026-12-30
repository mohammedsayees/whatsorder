import "server-only";

import type { PaidOutKind } from "@/lib/finance-paid-out-data";
import { getSupabaseAdmin } from "@/lib/supabase";
import { toVendorOptions, type VendorOption } from "@/lib/vendors";

export type VendorRow = {
  id: string;
  name: string;
  phone: string | null;
  tax_number: string | null;
  notes: string | null;
  default_category_id: string | null;
  is_active: boolean;
  reviewed_at: string | null;
  created_by: string | null;
  created_at: string;
};

export type VendorPayments = { lastPaidAt: string; monthCash: number; monthCard: number };

const paidOutTable = { cash: "shift_cash_paid_outs", card: "shift_card_paid_outs" } as const;

export async function getVendorPayments(restaurantId: string): Promise<Map<string, VendorPayments>> {
  const db = getSupabaseAdmin();
  if (!db) throw new Error("Vendor payments could not be loaded.");
  const { data, error } = await db.rpc("get_vendor_payment_summary", { target_restaurant_id: restaurantId });
  if (error) throw new Error("Vendor payments could not be loaded.");
  return new Map(((data ?? []) as Array<Record<string, unknown>>).map((row) => [
    String(row.vendor_id),
    {
      lastPaidAt: String(row.last_paid_at),
      monthCash: Number(row.month_cash),
      monthCard: Number(row.month_card)
    }
  ]));
}

/**
 * Active vendors for the picker: names only, so it is safe for every role.
 * Null if they can't be loaded; the paid-out form then works as Other only.
 */
export async function getVendorOptions(restaurantId: string): Promise<VendorOption[] | null> {
  const db = getSupabaseAdmin();
  if (!db) return null;
  const [{ data, error }, payments] = await Promise.all([
    db.from("vendors").select("id,name")
      .eq("restaurant_id", restaurantId).eq("is_active", true)
      .order("name").limit(1000),
    getVendorPayments(restaurantId).catch(() => new Map<string, VendorPayments>())
  ]);
  if (error) return null;
  return toVendorOptions(
    (data ?? []).map((row) => ({ id: String(row.id), name: String(row.name) })),
    new Map([...payments].map(([id, payment]) => [id, payment.lastPaidAt]))
  );
}

/** Full vendor rows. Callers must have checked the viewer is management. */
export async function getVendors(restaurantId: string): Promise<VendorRow[]> {
  const db = getSupabaseAdmin();
  if (!db) throw new Error("Vendors could not be loaded.");
  const { data, error } = await db.from("vendors")
    .select("id,name,phone,tax_number,notes,default_category_id,is_active,reviewed_at,created_by,created_at")
    .eq("restaurant_id", restaurantId)
    .order("name").limit(1000);
  if (error) throw new Error("Vendors could not be loaded.");
  return (data ?? []) as VendorRow[];
}

/** Cash paid-outs that are salary advances: these have no vendor. */
export async function getSalaryAdvancePaidOutIds(
  restaurantId: string,
  paidOutIds: string[]
): Promise<Set<string>> {
  const db = getSupabaseAdmin();
  if (!db || paidOutIds.length === 0) return new Set();
  const { data } = await db.from("staff_salary_advances").select("shift_paid_out_id")
    .eq("restaurant_id", restaurantId).in("shift_paid_out_id", paidOutIds);
  return new Set((data ?? []).map((row) => String(row.shift_paid_out_id)));
}

export type PaidOutVendor = { id: string; name: string; defaultCategoryId: string | null };

/** The vendor of each given paid-out that has one. */
export async function getPaidOutVendors(
  restaurantId: string,
  paidOutIds: string[],
  kind: PaidOutKind
): Promise<Map<string, PaidOutVendor>> {
  const result = new Map<string, PaidOutVendor>();
  const db = getSupabaseAdmin();
  if (!db || paidOutIds.length === 0) return result;
  const { data: rows, error } = await db.from(paidOutTable[kind]).select("id,vendor_id")
    .eq("restaurant_id", restaurantId).in("id", paidOutIds).not("vendor_id", "is", null);
  if (error || !rows?.length) return result;
  const { data: vendors } = await db.from("vendors").select("id,name,default_category_id")
    .eq("restaurant_id", restaurantId)
    .in("id", [...new Set(rows.map((row) => String(row.vendor_id)))]);
  const byId = new Map((vendors ?? []).map((vendor) => [String(vendor.id), vendor]));
  for (const row of rows) {
    const vendor = byId.get(String(row.vendor_id));
    if (vendor) {
      result.set(String(row.id), {
        id: String(vendor.id),
        name: String(vendor.name),
        defaultCategoryId: vendor.default_category_id ? String(vendor.default_category_id) : null
      });
    }
  }
  return result;
}

export type ClosedShiftVendorPaidOut = {
  id: string;
  kind: PaidOutKind;
  amount: number;
  reason: string;
  recordedAt: string;
  vendor: { id: string; name: string } | null;
};

/**
 * Paid-outs of a closed shift whose vendor a manager can still set: cash and
 * card, without voids and salary advances. Null if they can't be loaded.
 */
export async function getClosedShiftVendorPaidOuts(
  restaurantId: string,
  shiftId: string
): Promise<ClosedShiftVendorPaidOut[] | null> {
  const db = getSupabaseAdmin();
  if (!db) return null;
  const load = (kind: PaidOutKind) => db.from(paidOutTable[kind])
    .select("id,amount,reason,recorded_at,vendor_id")
    .eq("restaurant_id", restaurantId).eq("shift_id", shiftId)
    .is("voided_at", null).order("recorded_at").limit(200);
  const [cash, card] = await Promise.all([load("cash"), load("card")]);
  if (cash.error || card.error) return null;
  const ids = (rows: Array<{ id: unknown }> | null) => (rows ?? []).map((row) => String(row.id));
  const [advances, cashVendors, cardVendors] = await Promise.all([
    getSalaryAdvancePaidOutIds(restaurantId, ids(cash.data)),
    getPaidOutVendors(restaurantId, ids(cash.data), "cash"),
    getPaidOutVendors(restaurantId, ids(card.data), "card")
  ]);
  const map = (kind: PaidOutKind, rows: typeof cash.data, vendors: Map<string, PaidOutVendor>) =>
    (rows ?? []).filter((row) => kind === "card" || !advances.has(String(row.id))).map((row) => {
      const vendor = vendors.get(String(row.id));
      return {
        id: String(row.id),
        kind,
        amount: Number(row.amount),
        reason: String(row.reason),
        recordedAt: String(row.recorded_at),
        vendor: vendor ? { id: vendor.id, name: vendor.name } : null
      };
    });
  return [...map("cash", cash.data, cashVendors), ...map("card", card.data, cardVendors)];
}
