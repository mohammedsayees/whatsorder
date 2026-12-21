import {
  billItemsSummary,
  billNumber,
  billStatusLabels,
  statementEntryLabels,
  statementNote,
  statementPaymentLabel,
  type CustomerCreditStatement,
  type StatementLine
} from "@/lib/customer-credit-statement";

/**
 * 80 mm thermal-receipt version of a customer credit statement. One column,
 * so every figure fits the slip (the on-screen table is A4-wide and its
 * right-hand columns are cut off on a receipt printer).
 *
 * Unlike the shift report it is NOT printed as one page fitted to its
 * content: a statement with dozens of bills is ~1 m long, and the browser
 * shrinks such a page to fit the driver's paper (often 80 × 297 mm), so the
 * slip came out at a third of its size. Fixed 80 × 297 mm pages print at
 * full size and run one after another on the roll.
 */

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

export type CreditStatementPrintInput = {
  restaurantName: string;
  customer: { name: string; phone: string };
  account: { credit_limit: number; terms_days: number; is_enabled: boolean };
  periodText: string;
  printedText: string;
  showOpeningBalance: boolean;
  statement: CustomerCreditStatement;
  format: {
    money: (value: number) => string;
    dateTime: (iso: string) => string;
    dueDate: (date: string) => string;
  };
};

function lineHtml(line: StatementLine, format: CreditStatementPrintInput["format"]) {
  const { money } = format;
  const title = [
    `${statementEntryLabels[line.entry_type]}${line.order_id ? ` ${billNumber(line.order_id)}` : ""}`,
    line.payment_method ? statementPaymentLabel(line.payment_method) : ""
  ]
    .filter(Boolean)
    .join(" · ");
  const amount = line.debit ? money(line.debit) : `-${money(line.credit)}`;
  const items = line.bill ? billItemsSummary(line.bill.items) : "";
  const note = statementNote(line);
  const status = line.billStatus
    ? [
        line.due_date ? `Due ${format.dueDate(line.due_date)}` : "",
        `${billStatusLabels[line.billStatus]}${
          line.billStatus === "part_paid" && line.outstanding ? ` (${money(line.outstanding)} left)` : ""
        }${line.overdue ? " · OVERDUE" : ""}`
      ]
        .filter(Boolean)
        .join(" · ")
    : "";
  return `<div class="entry">
    <div class="when">${escapeHtml(format.dateTime(line.created_at))}</div>
    ${row(title, amount, line.credit ? "credit" : "")}
    ${items ? `<div class="detail">${escapeHtml(items)}</div>` : ""}
    ${note ? `<div class="detail">${escapeHtml(note)}</div>` : ""}
    ${status ? `<div class="detail${line.overdue ? " overdue" : ""}">${escapeHtml(status)}</div>` : ""}
    ${row("Balance", money(line.runningBalance), "balance")}
  </div>`;
}

export function renderCreditStatementThermal(input: CreditStatementPrintInput) {
  const { statement, format } = input;
  const { money } = format;
  const debits = statement.lines.reduce((sum, line) => sum + line.debit, 0);
  const credits = statement.lines.reduce((sum, line) => sum + line.credit, 0);
  const summary = [
    input.showOpeningBalance ? row("Opening balance", money(statement.openingBalance)) : "",
    row(`Bills (${statement.totals.billCount})`, money(statement.totals.bills)),
    row("Payments", `-${money(statement.totals.payments)}`),
    statement.totals.writeOffs > 0 ? row("Written off", `-${money(statement.totals.writeOffs)}`) : "",
    statement.totals.otherAdjustments !== 0
      ? row("Adjustments", money(statement.totals.otherAdjustments))
      : "",
    row("BALANCE DUE", money(statement.closingBalance), "grand"),
    statement.overdueAmount > 0 ? row("of which overdue", money(statement.overdueAmount), "overdue") : "",
    row("Unpaid bills", String(statement.unpaidBillCount))
  ].join("");

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${escapeHtml(input.customer.name)} credit statement</title>
    <style>
      @page { size: 80mm 297mm; margin: 0; }
      * { box-sizing: border-box; }
      html, body { margin: 0; padding: 0; background: #fff; color: #000; }
      body { width: 80mm; padding: 2mm 4mm; font-family: Arial, Helvetica, sans-serif; font-size: 12px; line-height: 1.3; }
      header { padding-bottom: 1.5mm; text-align: center; }
      h1 { margin: 0; font-size: 16px; line-height: 1.1; }
      .title { font-size: 12px; font-weight: 900; }
      .meta { margin-top: 1mm; font-size: 10px; }
      section { border-top: 1px dashed #000; padding: 1.5mm 0; }
      h2 { margin: 0 0 .8mm; font-size: 11.5px; }
      .row { display: flex; align-items: baseline; justify-content: space-between; gap: 3mm; padding: .3mm 0; }
      .row span { min-width: 0; overflow-wrap: anywhere; }
      .row strong { flex-shrink: 0; text-align: right; white-space: nowrap; }
      .grand { border-top: 2px solid #000; margin-top: .6mm; padding-top: .8mm; font-size: 13px; font-weight: 900; }
      .overdue, .overdue strong { font-weight: 900; }
      .entry { border-bottom: 1px dotted #000; padding: 1mm 0; break-inside: avoid; }
      .entry:last-child { border-bottom: 0; }
      .when { font-size: 10.5px; }
      .entry .row span { font-weight: 700; }
      .credit strong { font-weight: 900; }
      .detail { padding-left: 2mm; font-size: 10.5px; overflow-wrap: anywhere; }
      .balance { font-size: 11px; }
      .balance span, .balance strong { font-weight: 400 !important; }
      .explanation { margin-top: .8mm; font-size: 10px; }
      footer { border-top: 2px dashed #000; padding-top: 1.5mm; text-align: center; font-size: 10px; }
      header, section h2, .row.grand { break-inside: avoid; break-after: avoid; }
      @media screen { body { margin: 12px auto; box-shadow: 0 0 16px rgba(0,0,0,.18); } }
    </style>
  </head>
  <body>
    <header>
      <h1>${escapeHtml(input.restaurantName)}</h1>
      <div class="title">CREDIT STATEMENT</div>
      <div class="meta">
        <strong>${escapeHtml(input.customer.name)}</strong><br>
        ${escapeHtml(input.customer.phone)}<br>
        Limit ${escapeHtml(money(input.account.credit_limit))} · ${escapeHtml(input.account.terms_days)}-day terms${
          input.account.is_enabled ? "" : " · paused"
        }<br>
        ${escapeHtml(input.periodText)}
      </div>
    </header>

    <section>
      <h2>SUMMARY</h2>
      ${summary}
    </section>

    <section>
      <h2>ALL BILLS AND PAYMENTS</h2>
      ${input.showOpeningBalance ? row("Opening balance", money(statement.openingBalance)) : ""}
      ${statement.lines.length === 0
        ? '<div class="detail">No bills or payments in this period.</div>'
        : statement.lines.map((line) => lineHtml(line, format)).join("")}
    </section>

    <section>
      ${row("Total bills", money(Math.round(debits * 100) / 100))}
      ${row("Total paid", `-${money(Math.round(credits * 100) / 100)}`)}
      ${row("BALANCE DUE", money(statement.closingBalance), "grand")}
      <div class="explanation">Payments settle the oldest bills first.</div>
    </section>

    <footer>Printed ${escapeHtml(input.printedText)}</footer>
  </body>
</html>`;
}
