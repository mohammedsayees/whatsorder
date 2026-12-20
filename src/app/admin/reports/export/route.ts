import { getCustomersForReport, getOrdersForReport } from "@/lib/data";
import {
  buildRestaurantReport,
  csvCell,
  reportToCsv,
  resolveReportRange,
  reportTabsForPlan,
  type ReportTab
} from "@/lib/reports";
import { posAllowed } from "@/lib/plan-gates";
import { requireRestaurantRole } from "@/lib/super-admin-auth";
import { getOtherIncomeForReport } from "@/lib/business-day-data";
import { otherIncomeCategoryLabels, otherIncomePaymentLabels } from "@/lib/business-day";
import { formatRestaurantShortDateTime } from "@/lib/date-time";
import { getOnlinePaymentOrders, restaurantHasOnlinePayments } from "@/lib/online-payments-data";
import {
  asOnlinePaymentFilter,
  buildOnlinePaymentsReport,
  onlinePaymentsToCsv
} from "@/lib/online-payments-report";
import {
  customerCreditLocalDateString,
  getCustomerCreditReportInputs
} from "@/lib/customer-credit-data";
import { buildCustomerCreditReport, creditReportToCsv } from "@/lib/customer-credit-report";
import { getCustomerCreditStatementInputs } from "@/lib/customer-credit-data";
import {
  buildCustomerCreditStatement,
  creditStatementsToCsv,
  resolveStatementPeriod
} from "@/lib/customer-credit-statement";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const exportableTabs: ReportTab[] = [
  "overview",
  "sales",
  "payments",
  "other_income",
  "products",
  "customers",
  "fulfilment",
  "sources",
  "credit",
  "online_payments"
];

export async function GET(request: Request) {
  const { restaurant } = await requireRestaurantRole([
    "restaurant_admin",
    "owner",
    "manager"
  ]);
  const url = new URL(request.url);
  const requestedTab = url.searchParams.get("tab");
  const allowedTabs = reportTabsForPlan(exportableTabs, await posAllowed(restaurant.id));
  const tab = allowedTabs.includes(requestedTab as ReportTab)
    ? (requestedTab as ReportTab)
    : "overview";
  const range = resolveReportRange(
    url.searchParams.get("preset") ?? undefined,
    url.searchParams.get("start") ?? undefined,
    url.searchParams.get("end") ?? undefined,
    new Date(),
    restaurant
  );
  if (tab === "online_payments") {
    if (!(await restaurantHasOnlinePayments(restaurant.id))) {
      return new Response("Not found", { status: 404 });
    }
    const filter = asOnlinePaymentFilter(url.searchParams.get("status"));
    const report = buildOnlinePaymentsReport(
      await getOnlinePaymentOrders(restaurant.id, range.startIso, range.endExclusiveIso),
      filter
    );
    const csv = onlinePaymentsToCsv(report, (value) => formatRestaurantShortDateTime(value, restaurant));
    const suffix = filter === "all" ? "" : `-${filter}`;
    return csvResponse(csv, `whatsorder-${restaurant.slug}-online-payments${suffix}-${range.startDate}-to-${range.endDate}.csv`);
  }

  if (tab === "credit" && url.searchParams.get("view") === "statement") {
    // Every bill, payment and running balance; scoped to the session's restaurant.
    const customerId = url.searchParams.get("customer");
    if (customerId && !UUID_PATTERN.test(customerId)) {
      return new Response("Not found", { status: 404 });
    }
    const period = resolveStatementPeriod(
      {
        preset: url.searchParams.get("preset"),
        start: url.searchParams.get("start"),
        end: url.searchParams.get("end")
      },
      restaurant
    );
    const today = customerCreditLocalDateString(restaurant.time_zone ?? "Asia/Dubai");
    const inputs = await getCustomerCreditStatementInputs(restaurant.id, {
      customerId: customerId ?? undefined,
      startIso: period.startIso,
      endExclusiveIso: period.endExclusiveIso
    });
    if (customerId && inputs.length === 0) {
      return new Response("Not found", { status: 404 });
    }
    const statements = inputs
      .map((input) => ({
        input,
        statement: buildCustomerCreditStatement(input.entries, period, today)
      }))
      // Skip accounts with nothing to show in the period.
      .filter(
        ({ statement }) =>
          customerId ||
          statement.lines.length > 0 ||
          statement.openingBalance !== 0
      );
    const csv = creditStatementsToCsv(statements, (value) =>
      formatRestaurantShortDateTime(value, restaurant)
    );
    const who = customerId
      ? `-${(inputs[0].customer.name || "customer").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "customer"}`
      : "";
    const span = period.startDate ? `${period.startDate}-to-${period.endDate}` : `all-to-${period.endDate}`;
    return csvResponse(csv, `whatsorder-${restaurant.slug}-credit-statement${who}-${span}.csv`);
  }

  if (tab === "credit") {
    // Scoped to the session's restaurant; does not need the order report.
    const report = buildCustomerCreditReport(
      await getCustomerCreditReportInputs(restaurant.id),
      {
        today: customerCreditLocalDateString(restaurant.time_zone ?? "Asia/Dubai"),
        startIso: range.startIso,
        endExclusiveIso: range.endExclusiveIso
      }
    );
    return csvResponse(
      creditReportToCsv(report),
      `whatsorder-${restaurant.slug}-${tab}-${range.startDate}-to-${range.endDate}.csv`
    );
  }

  const orders = await getOrdersForReport(
    restaurant.id,
    range.startIso,
    range.endExclusiveIso
  );
  const phones = [
    ...new Set(
      orders
        .filter((order) => order.status === "Completed")
        .map((order) => order.customer_phone)
    )
  ];
  const customers = await getCustomersForReport(restaurant.id, phones);
  const csv = tab === "other_income"
    ? [
        ["Recorded", "Category", "Description", "Payment method", "Reference", "Amount"],
        ...(await getOtherIncomeForReport(
          restaurant.id, range.startIso, range.endExclusiveIso
        )).map((entry) => [
          entry.recorded_at,
          otherIncomeCategoryLabels[entry.category],
          entry.description,
          otherIncomePaymentLabels[entry.payment_method],
          entry.reference ?? "",
          Number(entry.amount).toFixed(2)
        ])
      ].map((row) => row.map(csvCell).join(",")).join("\n")
    : reportToCsv(tab, buildRestaurantReport(orders, customers, restaurant));
  return csvResponse(csv, `whatsorder-${restaurant.slug}-${tab}-${range.startDate}-to-${range.endDate}.csv`);
}

function csvResponse(csv: string, filename: string) {
  return new Response(`\uFEFF${csv}`, {
    headers: {
      "Cache-Control": "private, no-store",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Content-Type": "text/csv; charset=utf-8"
    }
  });
}
