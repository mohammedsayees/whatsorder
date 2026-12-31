import { formatFils, parseAedToFils } from "@/lib/finance";
import { friendlyDate } from "@/lib/finance-simple";
import { friendlyBillError, UUID } from "@/lib/vendors";

/** Payments made outside a shift. Till cash and the shift's card are paid-outs. */
export const PAYMENT_METHODS = [
  ["bank_transfer", "🏦", "Bank transfer", "by bank transfer"],
  ["card", "💳", "Card", "by card"],
  ["cash", "💰", "Cash, not from the till", "in cash"],
  ["other", "✳️", "Other", "another way"]
] as const;

export type PayableBill = {
  id: string;
  /** "Invoice 1033", or the description. */
  name: string;
  billDate: string;
  totalFils: number;
  leftFils: number;
};

/** A payment that may be the same money as the one being entered. */
export type SimilarPayment = { fils: number; paidOn: string; text: string; paidOutId: string | null };

/** How much of a payment goes to each bill, first bill first. */
export function coverInOrder(bills: { id: string; leftFils: number }[], amountFils: number) {
  let rest = amountFils;
  const covered: Record<string, number> = {};
  for (const bill of bills) {
    covered[bill.id] = Math.min(bill.leftFils, rest);
    rest -= covered[bill.id];
  }
  return { covered, restFils: rest };
}

/** An amount for an input, e.g. 150050 → "1500.50". */
export const filsForInput = (fils: number) => (fils / 100).toFixed(2);

/** What people type: "1,500.50" and "1500.5" both work. */
export const typedFils = (value: string) => parseAedToFils(value.replaceAll(",", ""));

export function similarPayments(payments: SimilarPayment[], amountFils: number, paidOn: string) {
  const day = (date: string) => Date.parse(`${date}T00:00:00Z`) / 86_400_000;
  return payments.filter((payment) => payment.fils === amountFils && Math.abs(day(payment.paidOn) - day(paidOn)) <= 3);
}

export type BillShare = { expense_id: string; applied_fils: number; replace_payment?: true };

/** The bills and amounts of a payment form, or null if anything is off. */
export function billSharesFromForm(value: unknown): BillShare[] | null {
  let rows: unknown;
  try {
    rows = JSON.parse(String(value ?? ""));
  } catch {
    return null;
  }
  if (!Array.isArray(rows) || rows.length < 1 || rows.length > 100) return null;
  const shares: BillShare[] = [];
  for (const row of rows as Array<Record<string, unknown> | null>) {
    const id = String(row?.id ?? "");
    const fils = row?.fils;
    if (!UUID.test(id) || typeof fils !== "number" || !Number.isSafeInteger(fils) || fils <= 0) return null;
    if (shares.some((share) => share.expense_id === id)) return null;
    shares.push({ expense_id: id, applied_fils: fils, ...(row?.replace === true ? { replace_payment: true as const } : {}) });
  }
  return shares;
}

/** Database messages about payments, in plain words. */
export function paymentError(message?: string) {
  const text = message ?? "";
  if (text.includes("left on the bill")) return "What is left on a bill has changed, or it was just paid. Refresh the page and check the amounts.";
  if (text.includes("left of the paid-out")) return "The bills add up to more than this payment.";
  if (text.includes("rest of the paid-out")) return "Say what the rest of the payment was for.";
  if (text.includes("already linked or dismissed")) return "This payment was already used or marked as not an expense. Refresh the page.";
  if (text.includes("Paid-out not found")) return "This shift payment was voided. Refresh the page.";
  if (text.includes("one vendor")) return "One payment can only cover bills from the same vendor.";
  if (text.includes("form was already used")) return "This form was already used to save a payment. Refresh the page to enter another one.";
  if (text.includes("Payment not found") || text.includes("already undone")) return "This payment was already undone. Refresh the page.";
  if (text.includes("also covers other bills")) return "This bill was paid together with other bills. Open its payments and undo that payment first.";
  return friendlyBillError(message);
}

/** After saving: "Paid AED 1,500.00 by bank transfer on 12 Feb, for 3 bills." */
export function paidMessage(fils: number, method: string, paidOn: string, billCount: number) {
  const how = PAYMENT_METHODS.find(([value]) => value === method)?.[3] ?? "";
  return `Payment of ${formatFils(fils)} saved: ${how} on ${friendlyDate(paidOn)}${billCount > 1 ? `, for ${billCount} bills` : ""}.`;
}
