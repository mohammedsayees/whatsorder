import type { ReactNode } from "react";
import { otherIncomeCategoryLabels, otherIncomePaymentLabels } from "@/lib/business-day";
import {
  cashDrawerLines,
  differenceStatus,
  formatBusinessDate,
  lateOrdersSummary,
  orderPaymentLabel,
  formatReportMoney,
  paymentLines,
  salesLines,
  type DifferenceStatus
} from "@/lib/business-day-report-view";
import { formatRestaurantShortDateTime, formatRestaurantTime, getRestaurantDateKey } from "@/lib/date-time";
import type { DayCardPaidOut, DayLateOrder } from "@/lib/business-day-data";
import type { BusinessDayCloseReportSnapshot } from "@/lib/types";
import type { UnbilledSales } from "@/lib/unbilled-sales";

type Props = {
  report: BusinessDayCloseReportSnapshot;
  /** Unbilled sales total as recorded in the report. */
  unbilledTotal: number;
  /** Unbilled sales split by payment method (read from the entries). */
  unbilledSales: UnbilledSales;
  cardPaidOuts: { total: number; entries: DayCardPaidOut[] };
  /** Offline orders of these shifts that synced after the day was closed. */
  lateOrders?: DayLateOrder[];
};

const toneText: Record<DifferenceStatus["tone"], string> = {
  balanced: "text-emerald-800",
  short: "text-red-700",
  over: "text-amber-800"
};

function statusWords(status: DifferenceStatus, money: (value: number) => string) {
  if (status.tone === "balanced") return "Balanced";
  return `${status.tone === "short" ? "Short" : "Over"} by ${money(status.amount)}`;
}

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="report-section mt-7 print:mt-3">
      <h2 className="border-b-2 border-ink pb-1 text-base font-black uppercase tracking-wide text-ink print:text-[11pt]">
        {title}
      </h2>
      {hint ? <p className="mt-1.5 text-sm text-stone-600 print:text-[9pt]">{hint}</p> : null}
      <div className="mt-2">{children}</div>
    </section>
  );
}

/** One row of a statement: label on the left, amount on the right. */
function Row({
  label, amount, detail, strong = false, indent = false, className = ""
}: {
  label: ReactNode; amount: ReactNode; detail?: ReactNode; strong?: boolean; indent?: boolean; className?: string;
}) {
  return (
    <div
      className={`flex items-baseline justify-between gap-4 py-1.5 print:py-[2px] ${
        strong ? "border-t-2 border-ink font-black" : "border-b border-stone-200"
      } ${className}`}
    >
      <span className={`min-w-0 ${indent ? "pl-4" : ""}`}>
        {label}
        {detail ? <span className="ml-2 text-sm font-normal text-stone-500 print:text-[9pt]">{detail}</span> : null}
      </span>
      <span className="shrink-0 text-right tabular-nums">{amount}</span>
    </div>
  );
}

function SummaryBox({
  label, value, detail, className = ""
}: { label: string; value: string; detail?: string; className?: string }) {
  return (
    <div className="rounded-lg border-2 border-stone-300 p-3 print:px-2 print:py-1.5">
      <p className="text-xs font-bold uppercase tracking-wide text-stone-600 print:text-[8pt]">{label}</p>
      <p className={`mt-1 text-xl font-black tabular-nums print:mt-0.5 print:text-[11.5pt] print:leading-tight ${className}`}>{value}</p>
      {detail ? <p className="mt-0.5 text-sm text-stone-600 print:text-[8pt] print:leading-tight">{detail}</p> : null}
    </div>
  );
}

export function BusinessDayReportDocument({ report, unbilledTotal, unbilledSales, cardPaidOuts, lateOrders = [] }: Props) {
  const money = (value: number) => formatReportMoney(value, report);
  const time = (value: string) => formatRestaurantTime(value, report);
  const dateTime = (value: string) => formatRestaurantShortDateTime(value, report);
  const labels = otherIncomeCategoryLabels as Record<string, string>;

  const sales = salesLines(report, unbilledTotal, labels);
  const payments = paymentLines(report);
  const drawer = cashDrawerLines(report, unbilledSales);
  const cashStatus = differenceStatus(report.cash_difference_total);
  const cardStatus = differenceStatus(report.card_difference_total);
  const upiStatus = differenceStatus(report.upi_difference_total);
  const isIndia = report.country_code === "IN";
  const orderCount = report.completed_order_count;
  const averageOrder = orderCount > 0 ? report.whatsorder_sales / orderCount : 0;
  const paidOutTotal = report.cash_paid_out_total + cardPaidOuts.total;
  const shiftNames = new Map(report.shifts.map((shift) => [shift.id, shift.name]));
  const sameDay = getRestaurantDateKey(report.opened_at, report) === getRestaurantDateKey(report.closed_at, report);
  const late = lateOrdersSummary(lateOrders);
  const shiftsSection = report.credit ? 6 : 5;

  return (
    <article className="business-day-report mt-5 rounded-lg border border-stone-200 bg-white p-5 text-[15px] leading-snug text-ink shadow-sm sm:p-8 print:mt-0 print:rounded-none print:border-0 print:p-0 print:text-[9.5pt] print:leading-tight print:shadow-none">
      {/* Print: A4 with margins, keep colours, hide the browser's own header/footer space. */}
      <style>{`@media print {
        @page { size: A4 portrait; margin: 12mm; }
        html, body { background: #fff !important; }
        .business-day-report, .business-day-report * { line-height: 1.3 !important; }
        .business-day-report { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        .business-day-report .report-section, .business-day-report .keep-together { break-inside: avoid; }
        .business-day-report h2 { break-after: avoid; }
      }`}</style>

      <header className="flex flex-wrap items-start justify-between gap-3 border-b-4 border-ink pb-4 print:pb-2">
        <div>
          <p className="text-sm font-black uppercase tracking-wider text-leaf print:text-[9pt]">Daily close report</p>
          <h1 className="mt-1 text-3xl font-black print:mt-0 print:text-[16pt]">{report.restaurant_name}</h1>
          <p className="mt-1 text-lg font-bold print:mt-0 print:text-[11pt]">{formatBusinessDate(report.business_date, report)}</p>
        </div>
        <div className="text-sm text-stone-700 sm:text-right print:text-right print:text-[9pt]">
          <p>
            Open {sameDay ? time(report.opened_at) : dateTime(report.opened_at)} – {sameDay ? time(report.closed_at) : dateTime(report.closed_at)}
          </p>
          <p>{report.shift_count} {report.shift_count === 1 ? "shift" : "shifts"}</p>
          <p className="mt-1 inline-block rounded border border-stone-400 px-2 py-0.5 text-xs font-black uppercase tracking-wide">Final</p>
        </div>
      </header>

      {/* The four answers an owner looks for first. */}
      <div className="keep-together mt-5 grid grid-cols-2 gap-3 md:grid-cols-4 print:mt-3 print:grid-cols-4 print:gap-2">
        <SummaryBox
          label="Total sales"
          value={money(report.total_operational_receipts)}
          detail={`${orderCount} ${orderCount === 1 ? "order" : "orders"}${orderCount > 0 ? ` · avg ${money(averageOrder)}` : ""}`}
        />
        <SummaryBox
          className={toneText[cashStatus.tone]}
          label="Cash drawer"
          value={statusWords(cashStatus, money)}
          detail={`Counted ${money(report.final_cash_counted)} at close`}
        />
        <SummaryBox
          className={toneText[cardStatus.tone]}
          label="Card machine"
          value={statusWords(cardStatus, money)}
          detail={isIndia && upiStatus.tone !== "balanced" ? `UPI: ${statusWords(upiStatus, money)}` : "Machine total vs. card sales"}
        />
        <SummaryBox
          label="Paid out"
          value={money(paidOutTotal)}
          detail={cardPaidOuts.total > 0 ? `Till ${money(report.cash_paid_out_total)} · Card ${money(cardPaidOuts.total)}` : "From the till"}
        />
      </div>

      {late.count ? (
        <div className="keep-together mt-4 rounded-lg border-2 border-amber-500 bg-amber-50 px-4 py-3 text-amber-950 print:mt-2 print:px-2 print:py-1.5">
          <p className="font-black">
            {late.count} offline {late.count === 1 ? "order" : "orders"} ({money(late.total)}) synced after this day was closed
          </p>
          <p className="mt-0.5 text-sm print:text-[8.5pt]">
            Paid during the day but not in the totals above, because this report is final. See section {shiftsSection + 1}.
            {late.cash > 0 && cashStatus.tone === "short"
              ? ` ${money(late.cash)} of it was cash, which may explain the cash shortage.`
              : ""}
          </p>
        </div>
      ) : null}

      <div className="mt-2 grid gap-x-10 md:grid-cols-2 print:grid-cols-2 print:gap-x-6">
        <Section title="1. What we sold" hint="Sales taken today. This is not profit: purchases, rent and wages are not included.">
          {sales.map((line) => (
            <Row
              amount={money(line.amount)}
              detail={line.key === "orders" && report.cancelled_order_count > 0 ? `${report.cancelled_order_count} cancelled` : undefined}
              key={line.key}
              label={line.label}
            />
          ))}
          <Row amount={money(report.total_operational_receipts)} label="Total sales" strong />
          {report.credit_repayment_total > 0 ? (
            <p className="mt-2 text-sm text-stone-600 print:text-[8.5pt]">
              Customers also repaid {money(report.credit_repayment_total)} of earlier credit. It is not a sale today:
              the sale was counted on the day of the order.
            </p>
          ) : null}
        </Section>

        <Section title="2. How customers paid" hint="The same total, split by payment method.">
          {payments.map((line) => (
            <Row
              amount={money(line.amount)}
              detail={`${line.share}%`}
              key={line.key}
              label={line.label}
            />
          ))}
          <Row amount={money(report.total_operational_receipts)} label="Total sales" strong />
        </Section>
      </div>

      <div className="grid gap-x-10 md:grid-cols-2 print:grid-cols-2 print:gap-x-6">
        <Section title="3. Cash drawer" hint="Cash that went in and out of the till today.">
          {drawer.map((line) => (
            <Row amount={money(line.amount)} key={line.key} label={line.label} />
          ))}
          <Row amount={money(report.net_cash_movement)} label="Cash added to the till" strong />
          <div className="mt-3 rounded-lg border border-stone-300 px-3 py-1 print:mt-2">
            <Row amount={money(report.final_cash_counted)} label="Cash counted at last close" />
            <Row
              amount={<span className={`font-black ${toneText[cashStatus.tone]}`}>{statusWords(cashStatus, money)}</span>}
              className="border-b-0"
              label="Cash difference"
            />
          </div>
          <p className="mt-1.5 text-sm text-stone-600 print:hidden">
            Each shift starts with its own float, so floats are shown per shift (section {shiftsSection}).
          </p>
        </Section>

        <div>
          <Section title="4. Card machine" hint="Card machine total compared with card sales recorded.">
            <Row amount={money(report.card_order_sales + report.card_other_income_total)} label="Card payments recorded" />
            <Row
              amount={<span className={`font-black ${toneText[cardStatus.tone]}`}>{statusWords(cardStatus, money)}</span>}
              label="Card difference"
            />
            {isIndia ? (
              <>
                <Row amount={money(report.upi_order_sales + report.upi_other_income_total)} label="UPI payments recorded" />
                <Row
                  amount={<span className={`font-black ${toneText[upiStatus.tone]}`}>{statusWords(upiStatus, money)}</span>}
                  label="UPI difference"
                />
              </>
            ) : null}
            {cardPaidOuts.entries.length ? (
              <div className="mt-4 print:mt-2">
                <p className="text-sm font-black print:text-[9.5pt]">Paid with the business card</p>
                <p className="text-sm text-stone-600 print:text-[8.5pt]">Not from the till and not in the card difference.</p>
                {cardPaidOuts.entries.map((entry) => (
                  <Row
                    amount={money(entry.amount)}
                    detail={`${shiftNames.get(entry.shift_id) ?? "Shift"} · ${time(entry.recorded_at)}`}
                    key={entry.id}
                    label={entry.reason}
                  />
                ))}
                <Row amount={money(cardPaidOuts.total)} label="Total card paid-outs" strong />
              </div>
            ) : null}
          </Section>
          {report.credit ? (
            <Section title="5. Customer credit (pay later)">
              <Row
                amount={money(report.credit.sold_total)}
                detail={`${report.credit.sold_order_count} ${report.credit.sold_order_count === 1 ? "order" : "orders"}`}
                label="Sold on credit today"
              />
              <Row
                amount={money(report.credit.collected_total)}
                detail={Object.entries(report.credit.collected_by_method)
                  .map(([method, amount]) => `${otherIncomePaymentLabels[method as keyof typeof otherIncomePaymentLabels] ?? method} ${money(Number(amount))}`)
                  .join(" · ") || undefined}
                label="Collected today"
              />
              <Row amount={money(report.credit.outstanding_at_close)} label="Owed by all customers" />
              <Row
                amount={<span className={report.credit.overdue_at_close > 0 ? "font-black text-red-700" : ""}>{money(report.credit.overdue_at_close)}</span>}
                label="Of which overdue"
              />
            </Section>
          ) : null}
        </div>
      </div>

      <Section title={`${shiftsSection}. Shifts`}>
        <div className="space-y-2 md:hidden print:hidden">
          {report.shifts.map((shift) => {
            const status = differenceStatus(shift.cash_difference);
            return (
              <div className="rounded-lg border border-stone-300 px-3 py-2" key={shift.id}>
                <p className="flex justify-between gap-3 font-black">
                  <span>{shift.name}</span>
                  <span className="font-normal text-stone-500">{time(shift.opened_at)} – {time(shift.closed_at)}</span>
                </p>
                <Row amount={money(shift.sales)} detail={`${shift.completed_orders} orders`} label="Order sales" />
                <Row amount={money(shift.opening_cash)} label="Float" />
                <Row amount={money(shift.expected_cash)} label="Cash expected" />
                <Row amount={money(shift.cash_counted)} label="Cash counted" />
                <Row
                  amount={<span className={`font-black ${toneText[status.tone]}`}>{statusWords(status, money)}</span>}
                  className="border-b-0"
                  label="Cash difference"
                />
              </div>
            );
          })}
        </div>
        <div className="hidden md:block print:block">
          <table className="w-full text-left tabular-nums print:text-[9pt]">
            <thead>
              <tr className="border-b-2 border-ink text-xs font-black uppercase tracking-wide text-stone-600 print:text-[8pt]">
                <th className="py-1.5 pr-3">Shift</th>
                <th className="py-1.5 pr-3 text-right">Orders</th>
                <th className="py-1.5 pr-3 text-right">Order sales</th>
                <th className="py-1.5 pr-3 text-right">Float</th>
                <th className="py-1.5 pr-3 text-right">Cash expected</th>
                <th className="py-1.5 pr-3 text-right">Cash counted</th>
                <th className="py-1.5 text-right">Cash difference</th>
              </tr>
            </thead>
            <tbody>
              {report.shifts.map((shift) => {
                const status = differenceStatus(shift.cash_difference);
                return (
                  <tr className="border-b border-stone-200" key={shift.id}>
                    <td className="py-1.5 pr-3 print:py-[2px]">
                      <span className="font-bold">{shift.name}</span>
                      <span className="block whitespace-nowrap text-sm text-stone-500 print:text-[8pt]">{time(shift.opened_at)} – {time(shift.closed_at)}</span>
                    </td>
                    <td className="py-1.5 pr-3 text-right">{shift.completed_orders}</td>
                    <td className="py-1.5 pr-3 text-right">{money(shift.sales)}</td>
                    <td className="py-1.5 pr-3 text-right">{money(shift.opening_cash)}</td>
                    <td className="py-1.5 pr-3 text-right">{money(shift.expected_cash)}</td>
                    <td className="py-1.5 pr-3 text-right">{money(shift.cash_counted)}</td>
                    <td className={`py-1.5 text-right font-black ${toneText[status.tone]}`}>{statusWords(status, money)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-1.5 text-sm text-stone-600 print:text-[8.5pt]">
          Order sales are WhatsOrder orders only. Cash expected = float + cash received − cash paid out.
        </p>
      </Section>

      {late.count ? (
        <Section
          title={`${shiftsSection + 1}. Offline orders synced after close`}
          hint="Payments taken during the day while offline. They reached the system after the day was closed, so they are not in any total above. Do not record them again as new sales."
        >
          {lateOrders.map((order) => (
            <Row
              amount={money(order.total)}
              detail={`${orderPaymentLabel(order.payment_method)} · ${shiftNames.get(order.shift_id) ?? "Shift"}${order.punched_at ? ` · paid ${time(order.punched_at)}` : ""} · synced ${dateTime(order.created_at)}`}
              key={order.id}
              label={`#${order.id.slice(-8).toUpperCase()}`}
            />
          ))}
          <Row
            amount={money(late.total)}
            detail={late.byMethod.map((line) => `${line.label} ${money(line.amount)}`).join(" · ")}
            label="Total synced after close"
            strong
          />
          <Row
            amount={money(report.total_operational_receipts + late.total)}
            className="border-b-0"
            label="Total sales including these orders"
          />
        </Section>
      ) : null}

      <footer className="mt-8 border-t border-stone-300 pt-2 text-xs text-stone-500 print:mt-3 print:text-[7.5pt]">
        Final report, cannot be changed. Generated {dateTime(report.report_generated_at)} · Ref {report.business_day_id.slice(0, 8).toUpperCase()}
      </footer>
    </article>
  );
}
