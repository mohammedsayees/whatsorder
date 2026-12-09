// 80 mm thermal (KOT printer) slip of the business day close report, to print
// and pin up. Same figures and section order as the A4 report: both read the
// helpers in business-day-report-view.ts.

import { otherIncomeCategoryLabels, otherIncomePaymentLabels } from "@/lib/business-day";
import type { DayCardPaidOut, DayLateOrder } from "@/lib/business-day-data";
import {
  cashDrawerLines,
  differenceStatus,
  formatBusinessDate,
  formatReportMoney,
  lateOrdersSummary,
  orderPaymentLabel,
  paymentLines,
  salesLines,
  type DifferenceStatus
} from "@/lib/business-day-report-view";
import {
  formatRestaurantShortDateTime,
  formatRestaurantTime,
  getRestaurantDateKey
} from "@/lib/date-time";
import type { BusinessDayCloseReportSnapshot } from "@/lib/types";
import type { UnbilledSales } from "@/lib/unbilled-sales";

function escapeHtml(value: unknown) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function row(label: string, value: string, className = "") {
  return `<div class="row ${className}"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`;
}

function subRow(label: string, value: string) {
  return row(label, value, "sub");
}

function statusText(status: DifferenceStatus, money: (value: number) => string) {
  if (status.tone === "balanced") return "BALANCED";
  return `${status.tone === "short" ? "SHORT" : "OVER"} ${money(status.amount)}`;
}

export type BusinessDayThermalOptions = {
  unbilledTotal: number;
  unbilledSales: UnbilledSales;
  cardPaidOuts: { total: number; entries: DayCardPaidOut[] };
  /** Offline orders of these shifts that synced after the day was closed. */
  lateOrders?: DayLateOrder[];
};

export function renderBusinessDayThermalReport(
  report: BusinessDayCloseReportSnapshot,
  { unbilledTotal, unbilledSales, cardPaidOuts, lateOrders = [] }: BusinessDayThermalOptions
) {
  const money = (value: number) => formatReportMoney(value, report);
  const time = (value: string) => formatRestaurantTime(value, report);
  const dateTime = (value: string) => formatRestaurantShortDateTime(value, report);
  const sameDay = getRestaurantDateKey(report.opened_at, report) === getRestaurantDateKey(report.closed_at, report);
  const period = sameDay
    ? `${time(report.opened_at)} – ${time(report.closed_at)}`
    : `${dateTime(report.opened_at)} – ${dateTime(report.closed_at)}`;

  const isIndia = report.country_code === "IN";
  const cash = differenceStatus(report.cash_difference_total);
  const card = differenceStatus(report.card_difference_total);
  const upi = differenceStatus(report.upi_difference_total);
  const problems = [
    cash.tone !== "balanced" ? `CASH ${statusText(cash, money)}` : "",
    card.tone !== "balanced" ? `CARD ${statusText(card, money)}` : "",
    isIndia && upi.tone !== "balanced" ? `UPI ${statusText(upi, money)}` : ""
  ].filter(Boolean);

  const orderCount = report.completed_order_count;
  const average = orderCount > 0 ? report.whatsorder_sales / orderCount : 0;
  const shiftNames = new Map(report.shifts.map((shift) => [shift.id, shift.name]));
  const credit = report.credit;
  const late = lateOrdersSummary(lateOrders);
  const shiftsSection = credit ? 6 : 5;

  const sales = salesLines(report, unbilledTotal, otherIncomeCategoryLabels as Record<string, string>);
  const payments = paymentLines(report);
  const drawer = cashDrawerLines(report, unbilledSales);

  return `<!doctype html>
    <html lang="en">
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>${escapeHtml(report.restaurant_name)} day ${escapeHtml(report.business_date)}</title>
        <style>
          @page { size: 80mm auto; margin: 0; }
          * { box-sizing: border-box; }
          html, body { margin: 0; padding: 0; background: #fff; color: #000; }
          body { width: 80mm; padding: 2mm 4mm; font-family: Arial, Helvetica, sans-serif; font-size: 12px; line-height: 1.25; }
          header { padding-bottom: 1.5mm; text-align: center; }
          h1 { margin: 0; font-size: 18px; line-height: 1.1; }
          .title { margin-top: .5mm; font-size: 13px; font-weight: 900; letter-spacing: .5px; }
          .date { margin-top: .8mm; font-size: 14px; font-weight: 900; }
          .meta { margin-top: .5mm; font-size: 11px; }
          .status { border: 2px solid #000; margin: 0 0 1.5mm; padding: 1.2mm; text-align: center; font-size: 13px; font-weight: 900; }
          .headline { text-align: center; padding: 1mm 0 1.5mm; }
          .headline .label { font-size: 11px; font-weight: 700; }
          .headline .amount { font-size: 22px; font-weight: 900; line-height: 1.1; }
          .headline .detail { font-size: 11px; }
          section { border-top: 1px dashed #000; padding: 1.5mm 0; }
          h2 { margin: 0 0 .8mm; font-size: 12.5px; }
          .row { display: flex; align-items: baseline; justify-content: space-between; gap: 3mm; padding: .35mm 0; break-inside: avoid; }
          .row span { min-width: 0; overflow-wrap: anywhere; }
          .row strong { flex-shrink: 0; text-align: right; }
          .sub { padding-left: 3mm; font-size: 11px; }
          .sub strong { font-weight: 400; }
          .sub.diff strong { font-weight: 900; }
          .total { border-top: 1px solid #000; margin-top: .6mm; padding-top: .8mm; font-size: 13px; }
          .difference { margin-top: .8mm; border: 1px solid #000; padding: .8mm 1.2mm; font-size: 13px; }
          .shift { padding: .8mm 0; }
          .shift + .shift { border-top: 1px dotted #000; }
          .shift-name { font-weight: 900; }
          .note { margin: .6mm 0 0; font-size: 10px; }
          footer { border-top: 2px dashed #000; padding-top: 1.5mm; text-align: center; font-size: 9.5px; }
          .signature { margin: 5mm 0 2mm; text-align: left; font-size: 11px; }
          @media screen { body { margin: 12px auto; box-shadow: 0 0 16px rgba(0,0,0,.18); } }
        </style>
      </head>
      <body>
        <header>
          <h1>${escapeHtml(report.restaurant_name)}</h1>
          <div class="title">DAILY CLOSE REPORT</div>
          <div class="date">${escapeHtml(formatBusinessDate(report.business_date, report))}</div>
          <div class="meta">Open ${escapeHtml(period)} · ${report.shift_count} ${report.shift_count === 1 ? "shift" : "shifts"}</div>
        </header>

        <div class="status">${problems.length ? problems.map(escapeHtml).join("<br>") : "ALL BALANCED — OK"}</div>

        ${late.count ? `<div class="status">${late.count} OFFLINE ${late.count === 1 ? "ORDER" : "ORDERS"} (${escapeHtml(money(late.total))})<br>NOT IN TOTALS — SEE SECTION ${shiftsSection + 1}</div>` : ""}

        <div class="headline">
          <div class="label">TOTAL SALES</div>
          <div class="amount">${escapeHtml(money(report.total_operational_receipts))}</div>
          <div class="detail">${orderCount} ${orderCount === 1 ? "order" : "orders"}${orderCount > 0 ? ` · avg ${escapeHtml(money(average))}` : ""}${report.cancelled_order_count > 0 ? ` · ${report.cancelled_order_count} cancelled` : ""}</div>
        </div>

        <section>
          <h2>1. WHAT WE SOLD</h2>
          ${sales.map((line) => row(line.label, money(line.amount))).join("")}
          ${row("Total sales", money(report.total_operational_receipts), "total")}
          ${report.credit_repayment_total > 0
            ? `<p class="note">Credit repaid today (${escapeHtml(money(report.credit_repayment_total))}) is not a sale: it was counted on the day of the order.</p>`
            : ""}
        </section>

        <section>
          <h2>2. HOW CUSTOMERS PAID</h2>
          ${payments.map((line) => row(`${line.label} (${line.share}%)`, money(line.amount))).join("")}
          ${row("Total sales", money(report.total_operational_receipts), "total")}
        </section>

        <section>
          <h2>3. CASH DRAWER</h2>
          ${drawer.map((line) => row(line.label, money(line.amount))).join("")}
          ${row("Cash added to the till", money(report.net_cash_movement), "total")}
          ${row("Cash counted at last close", money(report.final_cash_counted))}
          ${row("Cash difference", statusText(cash, money), "difference")}
        </section>

        <section>
          <h2>4. CARD MACHINE</h2>
          ${row("Card payments recorded", money(report.card_order_sales + report.card_other_income_total))}
          ${row("Card difference", statusText(card, money), "difference")}
          ${isIndia ? `
            ${row("UPI payments recorded", money(report.upi_order_sales + report.upi_other_income_total))}
            ${row("UPI difference", statusText(upi, money), "difference")}` : ""}
          ${cardPaidOuts.entries.length ? `
            ${row("Paid with business card", money(cardPaidOuts.total))}
            ${cardPaidOuts.entries.map((entry) =>
              subRow(`${entry.reason} (${shiftNames.get(entry.shift_id) ?? "Shift"})`, money(entry.amount))).join("")}
            <p class="note">Not from the till and not in the card difference.</p>` : ""}
        </section>

        ${credit ? `
        <section>
          <h2>5. CUSTOMER CREDIT</h2>
          ${row(`Sold on credit (${credit.sold_order_count})`, money(credit.sold_total))}
          ${row("Collected today", money(credit.collected_total))}
          ${Object.entries(credit.collected_by_method).map(([method, amount]) =>
            subRow(otherIncomePaymentLabels[method as keyof typeof otherIncomePaymentLabels] ?? method, money(Number(amount)))).join("")}
          ${row("Owed by all customers", money(credit.outstanding_at_close))}
          ${row("Of which overdue", money(credit.overdue_at_close), credit.overdue_at_close > 0 ? "total" : "")}
        </section>` : ""}

        <section>
          <h2>${shiftsSection}. SHIFTS</h2>
          ${report.shifts.map((shift) => {
            const status = differenceStatus(shift.cash_difference);
            return `<div class="shift">
              <div class="row"><span class="shift-name">${escapeHtml(shift.name)}</span><strong>${escapeHtml(`${time(shift.opened_at)} – ${time(shift.closed_at)}`)}</strong></div>
              ${subRow(`Orders (${shift.completed_orders})`, money(shift.sales))}
              ${subRow("Float", money(shift.opening_cash))}
              ${subRow("Cash expected", money(shift.expected_cash))}
              ${subRow("Cash counted", money(shift.cash_counted))}
              ${row("Cash difference", statusText(status, money), "sub diff")}
            </div>`;
          }).join("")}
        </section>

        ${late.count ? `
        <section>
          <h2>${shiftsSection + 1}. OFFLINE ORDERS SYNCED AFTER CLOSE</h2>
          ${lateOrders.map((order) => row(
            `#${order.id.slice(-8).toUpperCase()} ${orderPaymentLabel(order.payment_method)} (${shiftNames.get(order.shift_id) ?? "Shift"}${order.punched_at ? ` ${time(order.punched_at)}` : ""})`,
            money(order.total))).join("")}
          ${row("Total synced after close", money(late.total), "total")}
          ${late.byMethod.map((line) => subRow(line.label, money(line.amount))).join("")}
          ${row("Total sales incl. these", money(report.total_operational_receipts + late.total))}
          <p class="note">Paid during the day while offline; not in the totals above. Do not record them again.${late.cash > 0 && cash.tone === "short" ? ` The ${escapeHtml(money(late.cash))} cash may explain the cash shortage.` : ""}</p>
        </section>` : ""}

        <footer>
          <div class="signature">Manager signature: ____________________</div>
          Final report · Ref ${escapeHtml(report.business_day_id.slice(0, 8).toUpperCase())} · Generated ${escapeHtml(dateTime(report.report_generated_at))}
        </footer>
      </body>
    </html>`;
}
