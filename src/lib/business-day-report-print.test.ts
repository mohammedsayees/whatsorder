import { describe, expect, it } from "vitest";
import { renderBusinessDayThermalReport } from "@/lib/business-day-report-print";
import type { BusinessDayCloseReportSnapshot } from "@/lib/types";

const report: BusinessDayCloseReportSnapshot = {
  schema_version: 1, report_version: 1,
  business_day_id: "8c1f2a90-0000-4000-8000-000000000001", business_date: "2026-12-07",
  restaurant_id: "r-1", restaurant_name: "Chai <Xpress>",
  country_code: "AE", currency_code: "AED", time_zone: "Asia/Dubai", locale: "en-AE", phone_country_code: "971",
  opened_at: "2026-12-07T04:00:00Z", closed_at: "2026-12-07T19:00:00Z",
  report_generated_at: "2026-12-07T19:01:00Z",
  shift_count: 1, completed_order_count: 40, cancelled_order_count: 0,
  whatsorder_sales: 1200, marketplace_sales: 250, combined_operational_sales: 1450,
  other_income_total: 180, cash_other_income_total: 160, card_other_income_total: 20,
  upi_other_income_total: 0, bank_other_income_total: 0,
  credit_repayment_total: 100, total_operational_receipts: 1530,
  cash_order_sales: 600, card_order_sales: 300, upi_order_sales: 0,
  cash_paid_out_total: 40, net_cash_movement: 720,
  cash_difference_total: -15, card_difference_total: 0, upi_difference_total: 0,
  final_cash_counted: 905,
  shifts: [{
    id: "s1", name: "Morning", opened_at: "2026-12-07T04:00:00Z", closed_at: "2026-12-07T19:00:00Z",
    completed_orders: 40, sales: 1200, marketplace_sales: 250, other_income: 180, cash_paid_outs: 40,
    opening_cash: 200, expected_cash: 920, cash_counted: 905, cash_difference: -15, report_version: 1
  }],
  other_income_breakdown: { unbilled_sale: 50, used_oil_sale: 30, customer_credit_repayment: 100 },
  credit: {
    sold_order_count: 5, sold_total: 200, collected_total: 100,
    collected_by_method: { cash: 80, card: 20 },
    outstanding_at_close: 900, overdue_at_close: 120
  }
};
const options = {
  unbilledTotal: 50,
  unbilledSales: { total: 50, byMethod: { cash: 50 } },
  cardPaidOuts: { total: 95, entries: [{ id: "c1", shift_id: "s1", amount: 95, reason: "Milk <supplier>", recorded_at: "2026-12-07T06:00:00Z" }] }
};

describe("renderBusinessDayThermalReport", () => {
  it("prints an 80 mm slip with the day's answers first", () => {
    const html = renderBusinessDayThermalReport(report, options);
    expect(html).toContain("@page { size: 80mm auto; margin: 0; }");
    expect(html).toContain("DAILY CLOSE REPORT");
    expect(html).toContain("Monday, 7 December 2026");
    expect(html).toContain("CASH SHORT AED");
    expect(html).toMatch(/TOTAL SALES<\/div>\s*<div class="amount">AED\s1,530\.00/);
    expect(html).toContain("Cash added to the till");
    expect(html).toContain("5. CUSTOMER CREDIT");
    expect(html).toContain("6. SHIFTS");
    expect(html).toContain("Manager signature");
  });

  it("says all balanced when nothing is short or over", () => {
    const html = renderBusinessDayThermalReport({ ...report, cash_difference_total: 0 }, options);
    expect(html).toContain("ALL BALANCED — OK");
  });

  it("escapes names and reasons", () => {
    const html = renderBusinessDayThermalReport(report, options);
    expect(html).toContain("Chai &lt;Xpress&gt;");
    expect(html).toContain("Milk &lt;supplier&gt;");
    expect(html).not.toContain("<Xpress>");
  });

  it("lists offline orders that synced after the day closed, apart from the totals", () => {
    const html = renderBusinessDayThermalReport(report, {
      ...options,
      lateOrders: [{
        id: "43000000-0000-4000-8000-00000000abcd", shift_id: "s1", total: 15,
        payment_method: "Cash on Delivery", punched_at: "2026-12-07T10:00:00Z", created_at: "2026-12-08T06:00:00Z"
      }]
    });
    expect(html).toContain("1 OFFLINE ORDER");
    expect(html).toContain("7. OFFLINE ORDERS SYNCED AFTER CLOSE");
    expect(html).toContain("#0000ABCD Cash (Morning");
    expect(html).toMatch(/Total sales incl\. these<\/span><strong>AED\s1,545\.00/);
    expect(html).toContain("may explain the cash shortage");
    // The day's own totals stay as closed.
    expect(html).toMatch(/TOTAL SALES<\/div>\s*<div class="amount">AED\s1,530\.00/);
  });

  it("prints no late-order section when there are none", () => {
    expect(renderBusinessDayThermalReport(report, options)).not.toContain("OFFLINE ORDER");
  });
});

