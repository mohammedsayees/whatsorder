import "server-only";

import type { PaidOutKind } from "@/lib/finance-paid-out-data";
import { getSupabaseAdmin } from "@/lib/supabase";
import {
  toVendorOptions,
  UUID,
  type UntaggedGroup,
  type UntaggedPaidOut,
  type VendorOption
} from "@/lib/vendors";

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
  merged_into_id: string | null;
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
    db.from("vendors").select("id,name,merged_into_id")
      .eq("restaurant_id", restaurantId).or("is_active.eq.true,merged_into_id.not.is.null")
      // Active first, so old names never push a real vendor past the limit.
      .order("is_active", { ascending: false }).order("name").limit(1000),
    getVendorPayments(restaurantId).catch(() => new Map<string, VendorPayments>())
  ]);
  if (error) return null;
  const otherNames = new Map<string, string[]>();
  for (const row of data ?? []) {
    if (!row.merged_into_id) continue;
    const kept = String(row.merged_into_id);
    otherNames.set(kept, [...(otherNames.get(kept) ?? []), String(row.name)]);
  }
  return toVendorOptions(
    (data ?? []).filter((row) => !row.merged_into_id).map((row) => ({
      id: String(row.id), name: String(row.name), otherNames: otherNames.get(String(row.id))
    })),
    new Map([...payments].map(([id, payment]) => [id, payment.lastPaidAt]))
  );
}

/** Full vendor rows. Callers must have checked the viewer is management. */
export async function getVendors(restaurantId: string): Promise<VendorRow[]> {
  const db = getSupabaseAdmin();
  if (!db) throw new Error("Vendors could not be loaded.");
  const { data, error } = await db.from("vendors")
    .select("id,name,phone,tax_number,notes,default_category_id,is_active,reviewed_at,created_by,created_at,merged_into_id")
    .eq("restaurant_id", restaurantId).is("merged_into_id", null)
    .order("name").limit(1000);
  if (error) throw new Error("Vendors could not be loaded.");
  return (data ?? []) as VendorRow[];
}

/** One vendor with the names merged into it. Management only, like getVendors. */
export async function getVendor(
  restaurantId: string,
  vendorId: string
): Promise<(VendorRow & { otherNames: string[] }) | null> {
  if (!UUID.test(vendorId)) return null;
  const db = getSupabaseAdmin();
  if (!db) throw new Error("The vendor could not be loaded.");
  const [vendor, merged] = await Promise.all([
    db.from("vendors")
      .select("id,name,phone,tax_number,notes,default_category_id,is_active,reviewed_at,created_by,created_at,merged_into_id")
      .eq("restaurant_id", restaurantId).eq("id", vendorId).maybeSingle(),
    db.from("vendors").select("name")
      .eq("restaurant_id", restaurantId).eq("merged_into_id", vendorId).order("name").limit(50)
  ]);
  if (vendor.error || merged.error) throw new Error("The vendor could not be loaded.");
  if (!vendor.data) return null;
  return { ...(vendor.data as VendorRow), otherNames: (merged.data ?? []).map((row) => String(row.name)) };
}

type Money = { cash: number; card: number };

export type VendorHistory = {
  /** 'YYYY-MM' or 'all'. */
  month: string;
  months: string[];
  thisMonth: Money;
  lastMonth: Money;
  thisYear: Money;
  allTime: { count: number; amount: number };
  /** For the chosen month: every row, and count and total without voids. */
  shown: { rows: number; count: number; amount: number };
  payments: Array<{
    id: string;
    kind: PaidOutKind;
    amount: number;
    reason: string;
    recordedAt: string;
    recordedBy: string;
    shiftId: string;
    shiftClosed: boolean;
    voided: boolean;
  }>;
};

export const VENDOR_HISTORY_PAGE = 50;

/** Totals and one page of payments. Without a month: the latest one that has payments. */
export async function getVendorHistory(
  restaurantId: string,
  vendorId: string,
  { month = null, page = 1, limit = VENDOR_HISTORY_PAGE }: { month?: string | null; page?: number; limit?: number } = {}
): Promise<VendorHistory> {
  const { data, error } = await getSupabaseAdmin()?.rpc("get_vendor_history", {
    target_restaurant_id: restaurantId,
    target_vendor_id: vendorId,
    requested_month: month,
    page_limit: limit,
    page_offset: (page - 1) * limit
  }) ?? { data: null, error: true };
  if (error || !data) throw new Error("Vendor payments could not be loaded.");
  const totals = data.totals;
  return {
    month: String(data.month),
    months: (data.months as unknown[]).map(String),
    thisMonth: { cash: Number(totals.this_month_cash), card: Number(totals.this_month_card) },
    lastMonth: { cash: Number(totals.last_month_cash), card: Number(totals.last_month_card) },
    thisYear: { cash: Number(totals.year_cash), card: Number(totals.year_card) },
    allTime: { count: Number(totals.all_count), amount: Number(totals.all_amount) },
    shown: { rows: Number(data.shown_rows), count: Number(data.shown_count), amount: Number(data.shown_amount) },
    payments: (data.payments as Array<Record<string, unknown>>).map((row) => ({
      id: String(row.id),
      kind: row.kind === "card" ? "card" : "cash",
      amount: Number(row.amount),
      reason: String(row.reason),
      recordedAt: String(row.recorded_at),
      recordedBy: String(row.recorded_by),
      shiftId: String(row.shift_id),
      shiftClosed: row.shift_closed === true,
      voided: row.voided === true
    }))
  };
}

export const UNTAGGED_PAGE = 50;

/** Closed-shift paid-outs without a vendor, grouped by text. Counts leave out hidden texts. */
export async function getUntaggedGroups(
  restaurantId: string,
  { hidden = false, page = 1, limit = UNTAGGED_PAGE }: { hidden?: boolean; page?: number; limit?: number } = {}
): Promise<{ payments: number; groupCount: number; hiddenGroupCount: number; groups: UntaggedGroup[] }> {
  const { data, error } = await getSupabaseAdmin()?.rpc("get_untagged_paid_out_groups", {
    target_restaurant_id: restaurantId,
    show_ignored: hidden,
    page_limit: limit,
    page_offset: (page - 1) * limit
  }) ?? { data: null, error: true };
  if (error || !data) throw new Error("Payments without a vendor could not be loaded.");
  return {
    payments: Number(data.payments),
    groupCount: Number(data.group_count),
    hiddenGroupCount: Number(data.hidden_group_count),
    groups: (data.groups as Array<Record<string, unknown>>).map((row) => ({
      textKey: String(row.text_key),
      reason: String(row.reason),
      payments: Number(row.payments),
      amount: Number(row.amount),
      firstAt: String(row.first_at),
      lastAt: String(row.last_at)
    }))
  };
}

/** The newest payments of one group, up to BULK_PAID_OUT_MAX. */
export async function getUntaggedPaidOuts(restaurantId: string, text: string): Promise<UntaggedPaidOut[]> {
  const { data, error } = await getSupabaseAdmin()?.rpc("get_untagged_paid_outs_for_text", {
    target_restaurant_id: restaurantId,
    requested_text: text
  }) ?? { data: null, error: true };
  if (error || !data) throw new Error("Payments without a vendor could not be loaded.");
  return (data as Array<Record<string, unknown>>).map((row) => ({
    id: String(row.id),
    kind: row.kind === "card" ? "card" : "cash",
    amount: Number(row.amount),
    recordedAt: String(row.recorded_at)
  }));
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

export type VendorBill = {
  id: string;
  billDate: string;
  invoiceNumber: string | null;
  description: string;
  totalFils: number;
  status: "draft" | "approved";
  paymentStatus: "unpaid" | "paid" | "partial";
  paymentMethod: string | null;
  paidOn: string | null;
  paidAmountFils: number | null;
  documentId: string | null;
  paymentCount: number;
  /** Set when a shift paid-out is a payment. */
  matchedKind: PaidOutKind | null;
};

/** An unmatched bill and an unmatched paid-out that may be the same money. */
export type SamePayment = {
  billId: string;
  invoiceNumber: string | null;
  billDate: string;
  fils: number;
  kind: PaidOutKind;
  paidOutId: string;
  paidOn: string;
};

export type VendorBills = {
  total: number;
  /** This year, by the date paid (or the bill date). Never includes matched bills. */
  paidOtherWays: { count: number; fils: number };
  unpaid: { count: number; fils: number };
  partlyPaid: number;
  bills: VendorBill[];
  /** Closest dates first. */
  samePayment: SamePayment[];
};

export const VENDOR_BILLS_PAGE = 20;

/** Bill figures and one page of bills. Callers must have checked Finance "view". */
export async function getVendorBills(
  restaurantId: string,
  vendorId: string,
  { page = 1, limit = VENDOR_BILLS_PAGE }: { page?: number; limit?: number } = {}
): Promise<VendorBills> {
  const { data, error } = await getSupabaseAdmin()?.rpc("get_vendor_bills", {
    target_restaurant_id: restaurantId,
    target_vendor_id: vendorId,
    page_limit: limit,
    page_offset: (page - 1) * limit
  }) ?? { data: null, error: true };
  if (error || !data) throw new Error("Vendor bills could not be loaded.");
  const text = (value: unknown) => value === null || value === undefined ? null : String(value);
  const totals = (value: { count: unknown; fils: unknown }) => ({ count: Number(value.count), fils: Number(value.fils) });
  return {
    total: Number(data.total),
    paidOtherWays: totals(data.paid_other_ways),
    unpaid: totals(data.unpaid),
    partlyPaid: Number(data.partly_paid),
    bills: (data.bills as Array<Record<string, unknown>>).map((row) => ({
      id: String(row.id),
      billDate: String(row.incurred_on),
      invoiceNumber: text(row.invoice_number),
      description: String(row.description),
      totalFils: Number(row.total_fils),
      status: row.status as VendorBill["status"],
      paymentStatus: row.payment_status as VendorBill["paymentStatus"],
      paymentMethod: text(row.payment_method),
      paidOn: text(row.paid_on),
      paidAmountFils: row.paid_amount_fils === null ? null : Number(row.paid_amount_fils),
      documentId: text(row.source_document_id),
      paymentCount: Number(row.payment_count),
      matchedKind: row.matched_kind as PaidOutKind | null
    })),
    samePayment: (data.same_payment as Array<Record<string, unknown>>).map((row) => ({
      billId: String(row.expense_id),
      invoiceNumber: text(row.invoice_number),
      billDate: String(row.incurred_on),
      fils: Number(row.total_fils),
      kind: row.kind === "card" ? "card" : "cash",
      paidOutId: String(row.paid_out_id),
      paidOn: String(row.paid_on)
    }))
  };
}
