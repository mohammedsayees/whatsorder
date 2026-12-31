import "server-only";

import { paidOutAmountToFils, rankLinkCandidates } from "@/lib/finance-paid-outs";
import { financeProvisioned } from "@/lib/finance-data";
import { planAllowsOrFalse } from "@/lib/plan-gates";
import type { RestaurantAdminSession } from "@/lib/super-admin-auth";
import { getSupabaseAdmin } from "@/lib/supabase";

/** Cash left the till; card was paid with the business card. */
export type PaidOutKind = "cash" | "card";

export type UnbilledPaidOut = {
  kind: PaidOutKind;
  paidOutId: string;
  shiftId: string;
  shiftStatus: string;
  amountFils: number;
  /** What has no bill yet. Less than the amount once a part is used. */
  openFils: number;
  reason: string;
  recordedAt: string;
  businessDate: string;
};

export type PaidOutLinkCandidate = {
  id: string;
  description: string;
  supplier_name: string | null;
  incurred_on: string;
  total_fils: number;
  /** What a shift payment can still cover: what is left, or everything if it replaces a payment. */
  openFils: number;
  /** Already marked as paid, not from a shift. The shift payment takes that payment's place. */
  replaces: boolean;
  status: "draft" | "approved";
  invoice_number: string | null;
  vendor: { id: string; name: string } | null;
};

export type PaidOutLinkRow = {
  id: string;
  kind: PaidOutKind;
  /** The cash or card paid-out, by kind. */
  paid_out_id: string;
  expense_id: string | null;
  status: "linked" | "dismissed";
  paid_out_amount_fils: number;
  expense_total_fils: number | null;
  applied_fils: number;
  unused_fils: number;
  mismatch_reason: string | null;
  dismiss_reason: string | null;
  created_at: string;
  paidOutReason: string | null;
  expenseDescription: string | null;
};

export type PaidOutBillStatus = "linked" | "dismissed" | "receipt" | "none";

/** Whether the shift ↔ finance link applies to this restaurant at all. */
export async function paidOutLinkingAvailable(session: RestaurantAdminSession) {
  return await financeProvisioned(session) &&
    session.restaurant.currency_code === "AED" &&
    await planAllowsOrFalse(session.restaurantId, "finance");
}

export async function getUnbilledPaidOuts(
  restaurantId: string,
  limit = 200,
  kind: PaidOutKind = "cash"
): Promise<UnbilledPaidOut[]> {
  const admin = getSupabaseAdmin();
  if (!admin) return [];
  const { data, error } = await admin.rpc(
    kind === "card" ? "get_finance_unbilled_card_paid_outs" : "get_finance_unbilled_paid_outs",
    { target_restaurant_id: restaurantId, requested_limit: limit }
  );
  if (error) throw new Error(`${kind === "card" ? "Card" : "Cash"} paid-outs could not be loaded.`);
  const rows: UnbilledPaidOut[] = [];
  for (const row of (data ?? []) as Array<Record<string, unknown>>) {
    const amountFils = paidOutAmountToFils(row.amount);
    if (amountFils === null) continue;
    rows.push({
      kind,
      paidOutId: String(row.paid_out_id),
      shiftId: String(row.shift_id),
      shiftStatus: String(row.shift_status),
      amountFils,
      openFils: Number(row.open_fils),
      reason: String(row.reason ?? ""),
      recordedAt: String(row.recorded_at),
      businessDate: String(row.business_date)
    });
  }
  return rows;
}

/**
 * Bills from the last 120 days a shift payment can be used on, and `alsoBillId` if it is
 * older: those with something left, and those marked as paid by hand with this same money.
 */
export async function getPaidOutLinkCandidatePool(
  restaurantId: string,
  alsoBillId: string | null = null
): Promise<PaidOutLinkCandidate[]> {
  const admin = getSupabaseAdmin();
  if (!admin) return [];
  const since = new Date(Date.now() - 120 * 86_400_000).toISOString().slice(0, 10);
  const bills = () => admin.from("finance_expenses")
    .select("id,description,supplier_name,invoice_number,incurred_on,total_fils,paid_amount_fils,payment_status,status,vendors(id,name)")
    .eq("restaurant_id", restaurantId).neq("status", "void");
  const [{ data: recent, error }, { data: extra }] = await Promise.all([
    bills().gte("incurred_on", since).order("incurred_on", { ascending: false }).limit(400),
    alsoBillId ? bills().eq("id", alsoBillId) : Promise.resolve({ data: [] })
  ]);
  const expenses = [...(recent ?? []), ...(extra ?? []).filter((row) => !recent?.some(({ id }) => id === row.id))];
  if (error) throw new Error("Expenses could not be loaded.");
  // Fully paid bills count only when no shift payment, and no payment for other bills, is on them.
  const paidIds = expenses.filter((row) => row.payment_status === "paid").map((row) => String(row.id));
  const taken = new Set<string>();
  for (let index = 0; index < paidIds.length; index += 150) {
    const ids = paidIds.slice(index, index + 150);
    const [links, payments] = await Promise.all([
      admin.from("finance_paid_out_links").select("expense_id")
        .eq("restaurant_id", restaurantId).is("removed_at", null).in("expense_id", ids),
      admin.from("finance_payment_bills").select("expense_id,finance_payments!inner(finance_payment_bills(expense_id))")
        .eq("restaurant_id", restaurantId).is("finance_payments.voided_at", null).in("expense_id", ids)
    ]);
    if (links.error || payments.error) throw new Error("Expenses could not be loaded.");
    for (const row of links.data) taken.add(String(row.expense_id));
    for (const row of payments.data) {
      const payment = row.finance_payments as unknown as { finance_payment_bills: unknown[] };
      if (payment.finance_payment_bills.length > 1) taken.add(String(row.expense_id));
    }
  }
  return (expenses as Array<Record<string, unknown>>)
    .filter((row) => !taken.has(String(row.id)))
    .map((row) => {
      const replaces = row.payment_status === "paid";
      return {
        id: String(row.id),
        description: String(row.description),
        supplier_name: row.supplier_name ? String(row.supplier_name) : null,
        incurred_on: String(row.incurred_on),
        total_fils: Number(row.total_fils),
        openFils: Number(row.total_fils) - (replaces ? 0 : Number(row.paid_amount_fils ?? 0)),
        replaces,
        status: row.status as "draft" | "approved",
        invoice_number: row.invoice_number ? String(row.invoice_number) : null,
        vendor: (row.vendors ?? null) as PaidOutLinkCandidate["vendor"]
      };
    });
}

/** Cash and card paid-outs still without a bill (each kind capped at 500). */
export async function countUnbilledPaidOuts(restaurantId: string) {
  const [cash, card] = await Promise.all([
    getUnbilledPaidOuts(restaurantId, 500, "cash"),
    getUnbilledPaidOuts(restaurantId, 500, "card")
  ]);
  return cash.length + card.length;
}

export function candidatesForPaidOut(
  pool: PaidOutLinkCandidate[],
  paidOut: UnbilledPaidOut,
  vendorId: string | null,
  limit = 10
) {
  return rankLinkCandidates(pool, paidOut.openFils, paidOut.businessDate, limit, vendorId);
}

export async function getRecentPaidOutLinks(restaurantId: string, limit = 50): Promise<PaidOutLinkRow[]> {
  const admin = getSupabaseAdmin();
  if (!admin) return [];
  const { data, error } = await admin.from("finance_paid_out_links")
    .select("id,paid_out_kind,paid_out_id,card_paid_out_id,expense_id,status,paid_out_amount_fils,expense_total_fils,applied_fils,unused_fils,mismatch_reason,dismiss_reason,created_at")
    .eq("restaurant_id", restaurantId).is("removed_at", null)
    .order("created_at", { ascending: false }).limit(limit);
  if (error) throw new Error("Paid-out links could not be loaded.");
  const links = ((data ?? []) as Array<Record<string, unknown>>).map((row) => {
    const kind: PaidOutKind = row.paid_out_kind === "card" ? "card" : "cash";
    return { row, kind, sourceId: String(kind === "card" ? row.card_paid_out_id : row.paid_out_id) };
  });
  if (links.length === 0) return [];
  const cashIds = links.filter((row) => row.kind === "cash").map((row) => row.sourceId);
  const cardIds = links.filter((row) => row.kind === "card").map((row) => row.sourceId);
  const expenseIds = links.filter(({ row }) => row.expense_id).map(({ row }) => String(row.expense_id));
  const none = Promise.resolve({ data: [] as Array<Record<string, unknown>> });
  const [{ data: paidOuts }, { data: cardPaidOuts }, { data: expenses }] = await Promise.all([
    cashIds.length > 0
      ? admin.from("shift_cash_paid_outs").select("id,reason")
        .eq("restaurant_id", restaurantId).in("id", cashIds)
      : none,
    cardIds.length > 0
      ? admin.from("shift_card_paid_outs").select("id,reason")
        .eq("restaurant_id", restaurantId).in("id", cardIds)
      : none,
    expenseIds.length > 0
      ? admin.from("finance_expenses").select("id,description")
        .eq("restaurant_id", restaurantId).in("id", expenseIds)
      : Promise.resolve({ data: [] as Array<Record<string, unknown>> })
  ]);
  const reasonById = new Map([...(paidOuts ?? []), ...(cardPaidOuts ?? [])]
    .map((row) => [String(row.id), String(row.reason)]));
  const descriptionById = new Map((expenses ?? []).map((row) => [String(row.id), String(row.description)]));
  return links.map(({ row, kind, sourceId }) => ({
    id: String(row.id),
    kind,
    paid_out_id: sourceId,
    expense_id: row.expense_id ? String(row.expense_id) : null,
    status: row.status as "linked" | "dismissed",
    paid_out_amount_fils: Number(row.paid_out_amount_fils),
    expense_total_fils: row.expense_total_fils === null ? null : Number(row.expense_total_fils),
    applied_fils: Number(row.applied_fils),
    unused_fils: Number(row.unused_fils),
    mismatch_reason: row.mismatch_reason ? String(row.mismatch_reason) : null,
    dismiss_reason: row.dismiss_reason ? String(row.dismiss_reason) : null,
    created_at: String(row.created_at),
    paidOutReason: reasonById.get(sourceId) ?? null,
    expenseDescription: row.expense_id ? descriptionById.get(String(row.expense_id)) ?? null : null
  }));
}

/**
 * Bill status per paid-out for shift screens. Returns null when linking does
 * not apply to this restaurant (finance off, plan without finance, non-AED),
 * so shift screens render exactly as before. Exposes no finance amounts.
 */
export async function getPaidOutBillStatuses(
  session: RestaurantAdminSession,
  paidOutIds: string[],
  kind: PaidOutKind = "cash"
): Promise<Map<string, PaidOutBillStatus> | null> {
  if (!(await paidOutLinkingAvailable(session))) return null;
  const statuses = new Map<string, PaidOutBillStatus>(paidOutIds.map((id) => [id, "none"]));
  const admin = getSupabaseAdmin();
  if (!admin || paidOutIds.length === 0) return statuses;
  const column = kind === "card" ? "card_paid_out_id" : "paid_out_id";
  for (let index = 0; index < paidOutIds.length; index += 200) {
    const { data, error } = await admin.from("finance_paid_out_links").select(`${column},status`)
      .eq("restaurant_id", session.restaurantId).is("removed_at", null)
      .in(column, paidOutIds.slice(index, index + 200));
    if (error) return null;
    for (const row of (data ?? []) as Array<Record<string, unknown>>) {
      // A payment can be used on a bill in part and dismissed in part.
      const id = String(row[column]);
      if (statuses.get(id) !== "linked") statuses.set(id, row.status === "dismissed" ? "dismissed" : "linked");
    }
  }
  // A receipt attached at the till and still waiting for Finance review.
  const pending = await getPendingPaidOutReceipts(
    session.restaurantId,
    paidOutIds.filter((id) => statuses.get(id) === "none"),
    kind
  ).catch(() => new Map<string, string>());
  for (const id of pending.keys()) statuses.set(id, "receipt");
  return statuses;
}


export type OpenShiftTill = {
  shiftId: string;
  shiftName: string;
  openedAt: string;
  /** Paid-outs already on this shift with no bill: the bill may be one of them. */
  unbilled: { amountFils: number; reason: string }[];
};

/**
 * The open shift a Finance approver can pay a cash bill from, or null when
 * the option doesn't apply (no approve permission, Finance linking off, no
 * open shift, or staff who didn't open the shift).
 */
export async function getOpenShiftTill(
  session: RestaurantAdminSession,
  canApprove: boolean
): Promise<OpenShiftTill | null> {
  if (!canApprove || !(await paidOutLinkingAvailable(session))) return null;
  const admin = getSupabaseAdmin();
  if (!admin) return null;
  const { data: shift } = await admin.from("restaurant_shifts")
    .select("id,shift_name,opened_at,opened_by_user_id")
    .eq("restaurant_id", session.restaurantId).eq("status", "open").maybeSingle();
  if (!shift || (session.role === "staff" && shift.opened_by_user_id !== session.userId)) return null;
  const unbilled = (await getUnbilledPaidOuts(session.restaurantId, 500))
    .filter((row) => row.shiftId === shift.id)
    .map((row) => ({ amountFils: row.amountFils, reason: row.reason }));
  return {
    shiftId: String(shift.id),
    shiftName: String(shift.shift_name),
    openedAt: String(shift.opened_at),
    unbilled
  };
}

/** Receipts attached at the till and not yet posted, by paid-out id → document id. */
export async function getPendingPaidOutReceipts(
  restaurantId: string,
  paidOutIds: string[],
  kind: PaidOutKind = "cash"
) {
  const pending = new Map<string, string>();
  const admin = getSupabaseAdmin();
  if (!admin || paidOutIds.length === 0) return pending;
  const column = kind === "card" ? "shift_card_paid_out_id" : "shift_paid_out_id";
  for (let index = 0; index < paidOutIds.length; index += 200) {
    const { data, error } = await admin.from("finance_documents").select(`id,${column}`)
      .eq("restaurant_id", restaurantId)
      .in(column, paidOutIds.slice(index, index + 200))
      .not("status", "in", "(deleted,reviewed)");
    if (error) throw new Error("Paid-out receipts could not be loaded.");
    for (const row of (data ?? []) as Array<Record<string, unknown>>) {
      pending.set(String(row[column]), String(row.id));
    }
  }
  return pending;
}

export type PaidOutReceiptContext = {
  kind: PaidOutKind;
  paidOutId: string;
  amountFils: number;
  reason: string;
  recordedAt: string;
  voided: boolean;
};

/** The till or card paid-out a receipt document was attached to, for the review screen. */
export async function getPaidOutForReceipt(
  restaurantId: string,
  paidOutId: string,
  kind: PaidOutKind = "cash"
): Promise<PaidOutReceiptContext | null> {
  const admin = getSupabaseAdmin();
  if (!admin) return null;
  const { data } = await admin.from(kind === "card" ? "shift_card_paid_outs" : "shift_cash_paid_outs")
    .select("id,amount,reason,recorded_at,voided_at")
    .eq("restaurant_id", restaurantId).eq("id", paidOutId).maybeSingle();
  if (!data) return null;
  return {
    kind,
    paidOutId: String(data.id),
    amountFils: paidOutAmountToFils(data.amount) ?? 0,
    reason: String(data.reason),
    recordedAt: String(data.recorded_at),
    voided: Boolean(data.voided_at)
  };
}
