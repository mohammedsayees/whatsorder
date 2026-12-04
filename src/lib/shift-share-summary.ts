import { formatCurrency } from "@/lib/currency";
import { formatRestaurantShortDateTime } from "@/lib/date-time";
import { otherIncomeCategoryLabels, otherIncomePaymentLabels } from "@/lib/business-day";
import { creditCollected, salesByPayment } from "@/lib/shift-credit";
import { shiftMarketplaceLabels } from "@/lib/shift-reconciliation";
import {
  breakdownWithoutUnbilled,
  cashSalesSplit,
  otherIncomeExcludingUnbilled,
  unbilledFromReport
} from "@/lib/unbilled-sales";
import type { CashDenominationCount } from "@/lib/cash-denominations";
import type { ShiftCloseReportSnapshot } from "@/lib/types";

const isMaterial = (value: number | null | undefined) =>
  value !== null && value !== undefined && Math.abs(value) >= 0.005;

const round = (value: number) => Math.round(value * 100) / 100;

/**
 * Plain-text (WhatsApp-formatted) summary of an immutable shift close report.
 * Built only from the report snapshot, so it carries no names or other
 * customer data, and matches what the report page and the 80 mm slip show.
 */
export function buildShiftShareSummary(
  report: ShiftCloseReportSnapshot,
  /** Optional: shown as "Closed by". Management only; reports store IDs. */
  options: {
    closedByName?: string | null;
    /** Notes-and-coins count locked at close, listed under the cash drawer. */
    cashDenominations?: CashDenominationCount[] | null;
  } = {}
) {
  const money = (value: number) => formatCurrency(value, report);
  const dateTime = (value: string) => formatRestaurantShortDateTime(value, report);
  const signed = (value: number) =>
    `${value > 0 ? "+" : value < 0 ? "-" : ""}${money(Math.abs(value))}`;
  const status = (value: number | null, label: string) => {
    if (value === null) return null;
    if (!isMaterial(value)) return `${label}: ✅ Matched (no difference)`;
    return `${label}: ⚠️ ${money(Math.abs(value))} ${value > 0 ? "OVER" : "SHORT"}`;
  };

  const unbilled = unbilledFromReport(report);
  const otherIncome = otherIncomeExcludingUnbilled(report, unbilled);
  const cashSales = cashSalesSplit(report.completed_cash_order_total, unbilled);
  const payments = salesByPayment(report);
  const collected = creditCollected(report);
  const otherIncomeBreakdown = breakdownWithoutUnbilled(report.other_income_breakdown);
  const isIndia = report.country_code === "IN";

  const lines: string[] = [];
  const section = (title: string) => {
    lines.push("", `*${title}*`);
  };

  lines.push(`*${report.restaurant_name} — Shift close report*`);
  lines.push(
    `Shift: ${report.shift_name}` +
      (options.closedByName ? ` · closed by ${options.closedByName}` : "")
  );
  lines.push(`Opened: ${dateTime(report.opened_at)}`);
  lines.push(`Closed: ${dateTime(report.closed_at)}`);
  if (report.report_version > 1) {
    lines.push(`Corrected report (version ${report.report_version})`);
    if (report.correction_reason) lines.push(`Reason: ${report.correction_reason}`);
  }

  // Headline first: does the money add up?
  section("RESULT");
  const differences = [
    status(report.cash_difference_amount, "Cash"),
    status(report.card_difference_amount, "Card"),
    isIndia ? status(report.upi_difference_amount, "UPI") : null
  ].filter((line): line is string => line !== null);
  lines.push(...differences);

  section("SALES");
  lines.push(
    `WhatsOrder sales: ${money(report.completed_sales)} ` +
      `(${report.completed_order_count} order${report.completed_order_count === 1 ? "" : "s"}` +
      `${report.cancelled_order_count > 0 ? `, ${report.cancelled_order_count} cancelled` : ""})`
  );
  lines.push(`  • Cash: ${money(payments.cash)}`);
  lines.push(`  • Card: ${money(payments.card)}`);
  if (isIndia) lines.push(`  • UPI: ${money(payments.upi)}`);
  if (payments.credit !== null && isMaterial(payments.credit)) {
    lines.push(`  • Customer credit: ${money(payments.credit)}`);
  }
  if (payments.remainder !== 0) {
    lines.push(`  • Payment not recorded: ${money(payments.remainder)}`);
  }
  if (unbilled.total > 0) {
    lines.push(`Unbilled sales (no order): ${money(unbilled.total)}`);
  }
  lines.push(`Marketplace sales: ${money(report.marketplace_sales_total)}`);
  for (const sale of report.marketplace_sales) {
    if (sale.status === "unavailable") {
      lines.push(`  • ${shiftMarketplaceLabels[sale.channel]}: ⚠️ total not available`);
    } else if (sale.status === "entered" && sale.gross_sales !== null) {
      lines.push(
        `  • ${shiftMarketplaceLabels[sale.channel]}: ${money(sale.gross_sales)}` +
          (sale.order_count !== null ? ` (${sale.order_count} orders)` : "")
      );
    }
  }
  lines.push(`*Total sales: ${money(report.combined_operational_sales + unbilled.total)}*`);

  const cashSalesNote = cashSales.unbilled > 0
    ? ` (orders ${money(cashSales.billed)} + unbilled ${money(cashSales.unbilled)})`
    : "";
  lines.push(`Total cash sales: ${money(cashSales.total)}${cashSalesNote}`);

  if (payments.credit !== null && (payments.credit > 0 || collected.total > 0)) {
    section("CUSTOMER CREDIT");
    lines.push(
      `Sold on credit: ${money(payments.credit)}` +
        (report.credit_sales?.length ? ` (${report.credit_sales.length})` : "")
    );
    lines.push(`Credit collected: ${money(collected.total)}`);
    const net = round(payments.credit - collected.total);
    lines.push(`Change in amount owed: ${signed(net)}`);
    const methods = Object.entries(collected.byMethod).map(
      ([method, amount]) =>
        `${otherIncomePaymentLabels[method as keyof typeof otherIncomePaymentLabels] ?? method} ${money(amount)}`
    );
    if (methods.length > 0) lines.push(`Collected by: ${methods.join(" · ")}`);
  }

  section("CASH DRAWER");
  lines.push(`Opening cash: ${money(report.opening_cash_amount)}`);
  lines.push(`+ Cash sales: ${money(cashSales.total)}`);
  if (otherIncome.cash > 0) lines.push(`+ Other cash income: ${money(otherIncome.cash)}`);
  lines.push(`− Cash paid-outs: ${money(report.cash_paid_out_total)}`);
  lines.push(`= Expected in drawer: ${money(report.expected_cash_amount)}`);
  lines.push(`Closing cash counted: ${money(report.cash_counted_amount)}`);
  lines.push(`*${status(report.cash_difference_amount, "Difference")}*`);

  const denominations = options.cashDenominations?.filter((row) => row.count > 0) ?? [];
  if (denominations.length > 0) {
    lines.push("", "Notes & coins counted:");
    for (const row of denominations) {
      lines.push(`  • ${money(row.minor / 100)} × ${row.count} = ${money((row.minor * row.count) / 100)}`);
    }
    lines.push(
      `  Total: ${money(denominations.reduce((sum, row) => sum + row.minor * row.count, 0) / 100)}` +
        (report.correction_reason ? " (a later correction may have changed the counted total)" : "")
    );
  }

  const opening = report.opening_check;
  if (
    opening?.previous_cash_counted_amount != null &&
    opening.difference !== null &&
    isMaterial(opening.difference)
  ) {
    lines.push(
      `⚠️ Opening cash was ${money(Math.abs(opening.difference))} ` +
        `${opening.difference > 0 ? "more" : "less"} than the last close count ` +
        `(${money(opening.previous_cash_counted_amount)})`
    );
  }

  section("CARD");
  lines.push(`Expected: ${money(report.expected_card_amount)}`);
  lines.push(`Terminal: ${money(report.card_terminal_total)}`);
  lines.push(`*${status(report.card_difference_amount, "Difference")}*`);

  if (isIndia) {
    section("UPI");
    lines.push(`Expected: ${money(report.expected_upi_amount)}`);
    lines.push(`Reported: ${money(report.upi_reported_total ?? 0)}`);
    const upi = status(report.upi_difference_amount, "Difference");
    if (upi) lines.push(`*${upi}*`);
  }

  const paidOuts = report.paid_outs?.filter((paidOut) => !paidOut.voided_at) ?? [];
  const cardPaidOuts = report.card_paid_outs?.filter((paidOut) => !paidOut.voided_at) ?? [];
  if (paidOuts.length > 0 || cardPaidOuts.length > 0) {
    section("PAID-OUTS");
    for (const paidOut of paidOuts) {
      lines.push(`  • ${paidOut.reason}: ${money(paidOut.amount)} (cash)`);
    }
    for (const paidOut of cardPaidOuts) {
      lines.push(`  • ${paidOut.reason}: ${money(paidOut.amount)} (card, not from till)`);
    }
  }

  const incomeEntries = Object.entries(otherIncomeBreakdown).filter(([, amount]) => isMaterial(Number(amount)));
  if (isMaterial(otherIncome.total) || incomeEntries.length > 0) {
    section("OTHER INCOME");
    for (const [category, amount] of incomeEntries) {
      lines.push(
        `  • ${otherIncomeCategoryLabels[category as keyof typeof otherIncomeCategoryLabels] ?? category}: ${money(Number(amount))}`
      );
    }
    lines.push(`Total other income: ${money(otherIncome.total)}`);
  }

  section("TOTAL RECEIPTS");
  lines.push(`Total operational receipts: ${money(report.combined_operational_receipts)}`);
  if (report.credit_repayment_total > 0) {
    lines.push(
      `(Customer credit repayments of ${money(report.credit_repayment_total)} are in the cash/card counts above, not counted twice here.)`
    );
  }

  if (report.opening_note || report.closing_note) {
    section("NOTES");
    if (report.opening_note) lines.push(`Opening: ${report.opening_note}`);
    if (report.closing_note) lines.push(`Closing: ${report.closing_note}`);
  }

  return lines.join("\n");
}
