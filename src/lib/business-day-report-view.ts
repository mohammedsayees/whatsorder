// Plain-language figures for the business day close report. Pure helpers so
// the page, its tests and any future print/share view use the same numbers.

import { getRestaurantLocalization } from "@/lib/localization";
import type { BusinessDayCloseReportSnapshot, RestaurantLocalization } from "@/lib/types";
import type { UnbilledSales } from "@/lib/unbilled-sales";

const round = (value: number) => Math.round(value * 100) / 100;
const isZero = (value: number) => Math.abs(value) < 0.005;

/** Money with two decimals always, so amounts line up in columns. */
export function formatReportMoney(
  value: number,
  restaurant?: Partial<RestaurantLocalization> | null
) {
  const localization = getRestaurantLocalization(restaurant);
  return new Intl.NumberFormat(localization.locale, {
    style: "currency",
    currency: localization.currency_code,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(isZero(value) ? 0 : value);
}

/** "2026-12-07" → "Monday, 7 December 2026" (the business date is a calendar date). */
export function formatBusinessDate(
  businessDate: string,
  restaurant?: Partial<RestaurantLocalization> | null
) {
  const date = new Date(`${businessDate}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return businessDate;
  return new Intl.DateTimeFormat(getRestaurantLocalization(restaurant).locale, {
    weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC"
  }).format(date);
}

export type DifferenceStatus = {
  tone: "balanced" | "short" | "over";
  /** Absolute amount; 0 when balanced. */
  amount: number;
};

/** Counted minus expected: negative is short, positive is over. */
export function differenceStatus(difference: number | null | undefined): DifferenceStatus {
  const value = round(Number(difference ?? 0));
  if (isZero(value)) return { tone: "balanced", amount: 0 };
  return { tone: value < 0 ? "short" : "over", amount: Math.abs(value) };
}

export type SalesLine = { key: string; label: string; amount: number; detail?: string };

/**
 * What makes up total receipts, line by line. The lines always add up to
 * total_operational_receipts: credit repayments are left out because the sale
 * was counted when the credit order completed.
 */
export function salesLines(
  report: BusinessDayCloseReportSnapshot,
  unbilledTotal: number,
  otherIncomeLabels: Record<string, string>
): SalesLine[] {
  const lines: SalesLine[] = [
    { key: "orders", label: "WhatsOrder orders", amount: round(report.whatsorder_sales) }
  ];
  if (!isZero(unbilledTotal)) {
    lines.push({ key: "unbilled", label: "Sales without an order (unbilled)", amount: round(unbilledTotal) });
  }
  if (!isZero(report.marketplace_sales)) {
    lines.push({ key: "marketplace", label: "Delivery apps (marketplace)", amount: round(report.marketplace_sales) });
  }
  for (const [category, amount] of Object.entries(report.other_income_breakdown)) {
    if (category === "unbilled_sale" || category === "customer_credit_repayment") continue;
    if (isZero(Number(amount))) continue;
    lines.push({
      key: `other:${category}`,
      label: otherIncomeLabels[category] ?? "Other income",
      amount: round(Number(amount))
    });
  }
  // Older reports may lack a breakdown entry for part of other income.
  const listed = lines.reduce((sum, line) => sum + line.amount, 0);
  const rest = round(report.total_operational_receipts - listed);
  if (!isZero(rest)) {
    lines.push({ key: "other:unlisted", label: "Other income", amount: rest });
  }
  return lines;
}

export type PaymentLine = { key: string; label: string; amount: number; share: number };

/**
 * Total receipts split by how customers paid. The lines add up to
 * total_operational_receipts. Credit repayments are taken out of the method
 * they were paid with (the credit sale is already on the "on credit" line).
 */
export function paymentLines(
  report: BusinessDayCloseReportSnapshot
): PaymentLine[] {
  const repaid = report.credit?.collected_by_method ?? {};
  const repaidBy = (method: string) => Number((repaid as Record<string, number | undefined>)[method] ?? 0);
  const otherMethodIncome =
    report.other_income_total - report.cash_other_income_total - report.card_other_income_total
    - report.upi_other_income_total - report.bank_other_income_total;

  const raw: Array<{ key: string; label: string; amount: number; always?: boolean }> = [
    { key: "cash", label: "Cash", amount: report.cash_order_sales + report.cash_other_income_total - repaidBy("cash"), always: true },
    { key: "card", label: "Card", amount: report.card_order_sales + report.card_other_income_total - repaidBy("card"), always: true },
    { key: "upi", label: "UPI", amount: report.upi_order_sales + report.upi_other_income_total - repaidBy("upi"), always: report.country_code === "IN" },
    { key: "bank", label: "Bank transfer", amount: report.bank_other_income_total - repaidBy("bank_transfer") },
    { key: "other_method", label: "Other payment", amount: otherMethodIncome - repaidBy("other") },
    { key: "marketplace", label: "Delivery apps (paid by the app)", amount: report.marketplace_sales }
  ];

  if (report.credit) {
    raw.push({ key: "credit", label: "On credit (customer pays later)", amount: report.credit.sold_total });
    raw.push({
      key: "online",
      label: "Paid online",
      amount: report.whatsorder_sales - report.cash_order_sales - report.card_order_sales
        - report.upi_order_sales - report.credit.sold_total
    });
  } else if (!isZero(report.credit_repayment_total)) {
    // Days closed before credit reporting: the method of each repayment is unknown.
    raw.push({ key: "repayments", label: "Less credit repayments (sale counted earlier)", amount: -report.credit_repayment_total });
  }

  const lines = raw
    .map((line) => ({ ...line, amount: round(line.amount) }))
    .filter((line) => line.always || !isZero(line.amount));
  const listed = lines.reduce((sum, line) => sum + line.amount, 0);
  const rest = round(report.total_operational_receipts - listed);
  if (!isZero(rest)) {
    lines.push({ key: "unsplit", label: report.credit ? "Not split by method" : "Online, credit and other", amount: rest });
  }

  const total = report.total_operational_receipts;
  return lines.map(({ key, label, amount }) => ({
    key, label, amount,
    share: total > 0 ? Math.round((amount / total) * 1000) / 10 : 0
  }));
}

export type CashDrawerLine = { key: string; label: string; amount: number };

/** The day's cash movement as a statement; the lines add up to net_cash_movement. */
export function cashDrawerLines(
  report: BusinessDayCloseReportSnapshot,
  unbilled: UnbilledSales
): CashDrawerLine[] {
  const unbilledCash = round(unbilled.byMethod.cash ?? 0);
  const repaidCash = round(Number(report.credit?.collected_by_method?.cash ?? 0));
  const otherCash = round(report.cash_other_income_total - unbilledCash - repaidCash);
  const lines: CashDrawerLine[] = [
    { key: "orders", label: "Cash from orders", amount: round(report.cash_order_sales) }
  ];
  if (!isZero(unbilledCash)) lines.push({ key: "unbilled", label: "Cash sales without an order", amount: unbilledCash });
  if (!isZero(repaidCash)) lines.push({ key: "repaid", label: "Credit repaid in cash", amount: repaidCash });
  if (!isZero(otherCash)) lines.push({ key: "other", label: "Other cash received", amount: otherCash });
  lines.push({ key: "paid_out", label: "Less cash paid out from the till", amount: -round(report.cash_paid_out_total) });
  return lines;
}

const orderPaymentLabels: Record<string, string> = {
  "Cash on Delivery": "Cash",
  "Card on Delivery": "Card",
  UPI: "UPI",
  "Customer Credit": "On credit",
  "Online Payment": "Online"
};

/** Short payment label for an order's payment method. */
export function orderPaymentLabel(method: string) {
  return orderPaymentLabels[method] ?? (method || "Not recorded");
}

export type LateOrdersSummary = {
  count: number;
  total: number;
  /** By short payment label, in a stable order. */
  byMethod: Array<{ label: string; amount: number }>;
  cash: number;
};

/** Totals of offline orders that synced after the day report was closed. */
export function lateOrdersSummary(orders: Array<{ total: number; payment_method: string }>): LateOrdersSummary {
  const byLabel = new Map<string, number>();
  let totalMinor = 0;
  for (const order of orders) {
    const minor = Math.round(order.total * 100);
    totalMinor += minor;
    const label = orderPaymentLabel(order.payment_method);
    byLabel.set(label, (byLabel.get(label) ?? 0) + minor);
  }
  const order = ["Cash", "Card", "UPI", "Online", "On credit"];
  const byMethod = [...byLabel.entries()]
    .sort(([a], [b]) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99))
    .map(([label, minor]) => ({ label, amount: minor / 100 }));
  return {
    count: orders.length,
    total: totalMinor / 100,
    byMethod,
    cash: (byLabel.get("Cash") ?? 0) / 100
  };
}
