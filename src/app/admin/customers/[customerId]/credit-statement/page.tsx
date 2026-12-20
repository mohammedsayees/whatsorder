import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Download, MessageCircle } from "lucide-react";
import { CreditStatementPrintActions } from "@/components/admin/CreditStatementPrintActions";
import { formatCurrency } from "@/lib/currency";
import {
  formatRestaurantDate,
  formatRestaurantShortDateTime
} from "@/lib/date-time";
import {
  customerCreditLocalDateString,
  getCustomerCreditStatementInputs
} from "@/lib/customer-credit-data";
import {
  billItemsSummary,
  billNumber,
  billStatusLabels,
  buildCustomerCreditStatement,
  creditStatementWhatsAppText,
  resolveStatementPeriod,
  statementEntryLabels,
  statementNote,
  statementPaymentLabel,
  statementPresets,
  statementQuery,
  type StatementLine
} from "@/lib/customer-credit-statement";
import { renderCreditStatementThermal } from "@/lib/customer-credit-statement-print";
import { requireRestaurantRole } from "@/lib/super-admin-auth";
import { buildWhatsAppUrl } from "@/lib/whatsapp";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function statusClass(line: StatementLine) {
  if (line.billStatus === "paid") return "bg-emerald-50 text-emerald-700";
  if (line.overdue) return "bg-red-50 text-red-700";
  return "bg-amber-50 text-amber-800";
}

export default async function CustomerCreditStatementPage({
  params,
  searchParams
}: {
  params: Promise<{ customerId: string }>;
  searchParams: Promise<{ preset?: string; start?: string; end?: string }>;
}) {
  const [{ restaurant }, { customerId }, query] = await Promise.all([
    requireRestaurantRole(["restaurant_admin", "owner", "manager"]),
    params,
    searchParams
  ]);
  if (!UUID_PATTERN.test(customerId)) notFound();

  const period = resolveStatementPeriod(query, restaurant);
  // Scoped to the session's restaurant: another tenant's customer is not found.
  const [input] = await getCustomerCreditStatementInputs(restaurant.id, {
    customerId,
    startIso: period.startIso,
    endExclusiveIso: period.endExclusiveIso
  });
  if (!input) notFound();

  const today = customerCreditLocalDateString(restaurant.time_zone ?? "Asia/Dubai");
  const statement = buildCustomerCreditStatement(input.entries, period, today);
  const money = (value: number) => formatCurrency(value, restaurant);
  const columnTotal = (key: "debit" | "credit") =>
    Math.round(statement.lines.reduce((sum, line) => sum + line[key], 0) * 100) / 100;
  const date = (value: string) => formatRestaurantDate(value, restaurant);
  const dateTime = (value: string) => formatRestaurantShortDateTime(value, restaurant);
  const dueDate = (value: string) => formatRestaurantDate(`${value}T12:00:00Z`, restaurant);
  const periodText = period.startDate
    ? `${dueDate(period.startDate)} – ${dueDate(period.endDate)}`
    : `All bills up to ${dueDate(period.endDate)}`;

  const basePath = `/admin/customers/${customerId}/credit-statement`;
  const exportQuery = statementQuery(period);
  exportQuery.set("tab", "credit");
  exportQuery.set("view", "statement");
  exportQuery.set("customer", customerId);
  const whatsappText = creditStatementWhatsAppText(
    {
      restaurantName: restaurant.name,
      customerName: input.customer.name,
      periodLabel: periodText
    },
    statement,
    { money, date }
  );

  const thermalHtml = renderCreditStatementThermal({
    restaurantName: restaurant.name,
    customer: input.customer,
    account: input.account,
    periodText,
    printedText: dateTime(new Date().toISOString()),
    showOpeningBalance: Boolean(period.startIso),
    statement,
    format: { money, dateTime, dueDate }
  });

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8 print:max-w-none print:p-0">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          className="focus-ring inline-flex items-center gap-2 rounded-lg text-sm font-black text-stone-600"
          href={`/admin/customers?q=${encodeURIComponent(input.customer.phone)}`}
        >
          <ArrowLeft size={16} />
          Back to customer
        </Link>
        <div className="flex flex-wrap gap-2">
          {input.customer.phone ? (
            <a
              className="focus-ring inline-flex items-center gap-2 rounded-lg bg-leaf px-4 py-2.5 text-sm font-black text-white"
              href={buildWhatsAppUrl(
                input.customer.phone,
                whatsappText,
                restaurant.phone_country_code
              )}
              rel="noreferrer"
              target="_blank"
            >
              <MessageCircle size={16} />
              Send on WhatsApp
            </a>
          ) : null}
          <a
            className="focus-ring inline-flex items-center gap-2 rounded-lg border border-stone-300 bg-white px-4 py-2.5 text-sm font-black"
            href={`/admin/reports/export?${exportQuery.toString()}`}
          >
            <Download size={16} />
            CSV
          </a>
          <CreditStatementPrintActions thermalHtml={thermalHtml} />
        </div>
      </div>

      <nav className="mt-4 flex flex-wrap items-end gap-2 print:hidden" aria-label="Statement period">
        {statementPresets
          .filter((preset) => preset.value !== "custom")
          .map((preset) => (
            <Link
              aria-current={period.preset === preset.value ? "page" : undefined}
              className={`rounded-full px-3 py-2 text-sm font-black ${
                period.preset === preset.value ? "bg-ink text-white" : "bg-stone-100 text-stone-600"
              }`}
              href={`${basePath}?preset=${preset.value}`}
              key={preset.value}
            >
              {preset.label}
            </Link>
          ))}
        <form action={basePath} className="flex flex-wrap items-end gap-2" method="get">
          <input name="preset" type="hidden" value="custom" />
          <label className="text-xs font-bold text-stone-500">
            From
            <input
              className="focus-ring mt-1 block rounded-lg border border-stone-300 px-2 py-1.5 text-sm"
              defaultValue={period.startDate ?? ""}
              name="start"
              required
              type="date"
            />
          </label>
          <label className="text-xs font-bold text-stone-500">
            To
            <input
              className="focus-ring mt-1 block rounded-lg border border-stone-300 px-2 py-1.5 text-sm"
              defaultValue={period.endDate}
              name="end"
              required
              type="date"
            />
          </label>
          <button
            className={`focus-ring rounded-full px-3 py-2 text-sm font-black ${
              period.preset === "custom" ? "bg-ink text-white" : "bg-stone-100 text-stone-600"
            }`}
            type="submit"
          >
            Custom
          </button>
        </form>
      </nav>

      <section className="mt-5 rounded-lg border border-stone-200 bg-white p-5 shadow-sm print:border-0 print:p-0 print:shadow-none">
        <header className="flex flex-wrap justify-between gap-4 border-b border-stone-200 pb-4">
          <div>
            <p className="text-sm font-bold uppercase tracking-wide text-stone-500">
              {restaurant.name}
            </p>
            <h1 className="mt-1 text-2xl font-black">Credit statement</h1>
            <p className="mt-1 text-sm text-stone-600">{periodText}</p>
          </div>
          <div className="text-right text-sm">
            <p className="font-black">{input.customer.name}</p>
            <p className="text-stone-600">{input.customer.phone}</p>
            <p className="mt-1 text-stone-500">
              Limit {money(input.account.credit_limit)} · {input.account.terms_days}-day terms
              {input.account.is_enabled ? "" : " · credit paused"}
            </p>
            <p className="text-stone-500">Printed {dueDate(today)}</p>
          </div>
        </header>

        <dl className="mt-4 grid gap-3 sm:grid-cols-3 lg:grid-cols-5 print:grid-cols-5">
          {period.startIso ? (
            <div className="rounded-lg bg-stone-50 p-3">
              <dt className="text-xs font-bold uppercase text-stone-500">Opening balance</dt>
              <dd className="mt-1 text-lg font-black">{money(statement.openingBalance)}</dd>
            </div>
          ) : null}
          <div className="rounded-lg bg-stone-50 p-3">
            <dt className="text-xs font-bold uppercase text-stone-500">
              Bills ({statement.totals.billCount})
            </dt>
            <dd className="mt-1 text-lg font-black">{money(statement.totals.bills)}</dd>
          </div>
          <div className="rounded-lg bg-stone-50 p-3">
            <dt className="text-xs font-bold uppercase text-stone-500">Payments</dt>
            <dd className="mt-1 text-lg font-black text-emerald-700">
              {money(statement.totals.payments)}
            </dd>
          </div>
          {statement.totals.writeOffs > 0 || statement.totals.otherAdjustments !== 0 ? (
            <div className="rounded-lg bg-stone-50 p-3">
              <dt className="text-xs font-bold uppercase text-stone-500">Write-offs / adjustments</dt>
              <dd className="mt-1 text-lg font-black">
                {money(statement.totals.otherAdjustments - statement.totals.writeOffs)}
              </dd>
            </div>
          ) : null}
          <div className="rounded-lg bg-blue-50 p-3">
            <dt className="text-xs font-bold uppercase text-blue-900">Balance due</dt>
            <dd className="mt-1 text-lg font-black text-blue-950">
              {money(statement.closingBalance)}
            </dd>
            {statement.overdueAmount > 0 ? (
              <dd className="text-xs font-bold text-red-700">
                {money(statement.overdueAmount)} overdue
              </dd>
            ) : null}
          </div>
        </dl>
        <p className="mt-2 text-xs text-stone-500">
          {period.startIso ? "Opening balance + bills − payments" : "Bills − payments"}
          {statement.totals.writeOffs > 0 ? " − write-offs" : ""}
          {statement.totals.otherAdjustments !== 0 ? " ± adjustments" : ""} = balance due.
          Payments settle the oldest bills first.
        </p>

        {statement.lines.length === 0 ? (
          <p className="mt-6 rounded-lg border border-dashed border-stone-300 px-4 py-10 text-center text-sm text-stone-500">
            No bills or payments in this period.
          </p>
        ) : (
          <div className="mt-5 overflow-x-auto print:overflow-visible">
            <table className="w-full min-w-[860px] text-left text-sm print:min-w-0 print:text-xs">
              <thead className="bg-stone-50 text-xs uppercase text-stone-500">
                <tr>
                  <th className="px-3 py-2">Date</th>
                  <th className="px-3 py-2">Details</th>
                  <th className="px-3 py-2">Due</th>
                  <th className="px-3 py-2 text-right">Bill</th>
                  <th className="px-3 py-2 text-right">Paid</th>
                  <th className="px-3 py-2 text-right">Balance</th>
                  <th className="px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {period.startIso ? (
                  <tr className="bg-stone-50/60">
                    <td className="px-3 py-2 whitespace-nowrap">{dueDate(period.startDate ?? today)}</td>
                    <td className="px-3 py-2 font-bold" colSpan={4}>Opening balance</td>
                    <td className="px-3 py-2 text-right font-black">{money(statement.openingBalance)}</td>
                    <td />
                  </tr>
                ) : null}
                {statement.lines.map((line) => (
                  <tr className="align-top print:break-inside-avoid" key={line.id}>
                    <td className="whitespace-nowrap px-3 py-2">{dateTime(line.created_at)}</td>
                    <td className="px-3 py-2">
                      <p className="font-black">
                        {statementEntryLabels[line.entry_type]}
                        {line.order_id ? ` ${billNumber(line.order_id)}` : ""}
                        {line.payment_method ? ` · ${statementPaymentLabel(line.payment_method)}` : ""}
                      </p>
                      {line.bill ? (
                        <p className="mt-0.5 text-xs text-stone-600">
                          {billItemsSummary(line.bill.items)}
                          {Math.abs(Number(line.bill.total) - line.debit) > 0.004
                            ? ` · bill total ${money(Number(line.bill.total))}`
                            : ""}
                        </p>
                      ) : null}
                      {statementNote(line) ? (
                        <p className="mt-0.5 text-xs text-stone-500">{statementNote(line)}</p>
                      ) : null}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2">
                      {line.due_date ? dueDate(line.due_date) : ""}
                    </td>
                    <td className="px-3 py-2 text-right font-bold">
                      {line.debit ? money(line.debit) : ""}
                    </td>
                    <td className="px-3 py-2 text-right font-bold text-emerald-700">
                      {line.credit ? money(line.credit) : ""}
                    </td>
                    <td className="px-3 py-2 text-right font-black">{money(line.runningBalance)}</td>
                    <td className="px-3 py-2">
                      {line.billStatus ? (
                        <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-black ${statusClass(line)}`}>
                          {billStatusLabels[line.billStatus]}
                          {line.overdue ? " · overdue" : ""}
                          {line.billStatus === "part_paid" && line.outstanding
                            ? ` · ${money(line.outstanding)} left`
                            : ""}
                        </span>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t-2 border-stone-300">
                <tr>
                  <td className="px-3 py-2 font-black" colSpan={3}>Balance due</td>
                  <td className="px-3 py-2 text-right font-black">{money(columnTotal("debit"))}</td>
                  <td className="px-3 py-2 text-right font-black text-emerald-700">
                    {money(columnTotal("credit"))}
                  </td>
                  <td className="px-3 py-2 text-right text-base font-black">
                    {money(statement.closingBalance)}
                  </td>
                  <td className="px-3 py-2 text-xs text-stone-500">
                    {statement.unpaidBillCount} unpaid bill{statement.unpaidBillCount === 1 ? "" : "s"}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
