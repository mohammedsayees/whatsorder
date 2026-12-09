import { describe, expect, it } from "vitest";
import {
  cashDrawerLines,
  differenceStatus,
  formatBusinessDate,
  formatReportMoney,
  lateOrdersSummary,
  orderPaymentLabel,
  paymentLines,
  salesLines
} from "@/lib/business-day-report-view";
import type { BusinessDayCloseReportSnapshot } from "@/lib/types";

// Orders: cash 600, card 300, on credit 200, online 100. Delivery apps 250.
// Other income: unbilled cash sale 50, used oil 30 (cash), credit repaid 80 cash + 20 card.
const report: BusinessDayCloseReportSnapshot = {
  schema_version: 1, report_version: 1,
  business_day_id: "day-1", business_date: "2026-12-07",
  restaurant_id: "r-1", restaurant_name: "Chai Xpress",
  country_code: "AE", currency_code: "AED", time_zone: "Asia/Dubai", locale: "en-AE", phone_country_code: "971",
  opened_at: "2026-12-07T04:00:00Z", closed_at: "2026-12-07T19:00:00Z",
  report_generated_at: "2026-12-07T19:01:00Z",
  shift_count: 2, completed_order_count: 40, cancelled_order_count: 2,
  whatsorder_sales: 1200, marketplace_sales: 250, combined_operational_sales: 1450,
  other_income_total: 180, cash_other_income_total: 160, card_other_income_total: 20,
  upi_other_income_total: 0, bank_other_income_total: 0,
  credit_repayment_total: 100, total_operational_receipts: 1530,
  cash_order_sales: 600, card_order_sales: 300, upi_order_sales: 0,
  cash_paid_out_total: 40, net_cash_movement: 720,
  cash_difference_total: -15, card_difference_total: 0, upi_difference_total: 0,
  final_cash_counted: 905,
  shifts: [],
  other_income_breakdown: { unbilled_sale: 50, used_oil_sale: 30, customer_credit_repayment: 100 },
  credit: {
    sold_order_count: 5, sold_total: 200, collected_total: 100,
    collected_by_method: { cash: 80, card: 20 },
    outstanding_at_close: 900, overdue_at_close: 120
  }
};
const unbilled = { total: 50, byMethod: { cash: 50 } };
const sum = (lines: Array<{ amount: number }>) =>
  Math.round(lines.reduce((total, line) => total + line.amount, 0) * 100) / 100;
const amounts = (lines: Array<{ key: string; amount: number }>) =>
  Object.fromEntries(lines.map((line) => [line.key, line.amount]));

describe("business day report view", () => {
  it("lists what was sold, adding up to total sales without credit repayments", () => {
    const lines = salesLines(report, 50, { used_oil_sale: "Used oil sale" });
    expect(amounts(lines)).toEqual({ orders: 1200, unbilled: 50, marketplace: 250, "other:used_oil_sale": 30 });
    expect(sum(lines)).toBe(report.total_operational_receipts);
  });

  it("splits total sales by payment method without counting credit twice", () => {
    const lines = paymentLines(report);
    expect(amounts(lines)).toEqual({ cash: 680, card: 300, marketplace: 250, credit: 200, online: 100 });
    expect(sum(lines)).toBe(report.total_operational_receipts);
    expect(Math.round(lines.reduce((total, line) => total + line.share, 0))).toBe(100);
  });

  it("still adds up for days closed before credit reporting", () => {
    const lines = paymentLines({ ...report, credit: null });
    expect(amounts(lines)).toEqual({ cash: 760, card: 320, marketplace: 250, repayments: -100, unsplit: 300 });
    expect(sum(lines)).toBe(report.total_operational_receipts);
  });

  it("explains the cash movement line by line", () => {
    const lines = cashDrawerLines(report, unbilled);
    expect(amounts(lines)).toEqual({ orders: 600, unbilled: 50, repaid: 80, other: 30, paid_out: -40 });
    expect(sum(lines)).toBe(report.net_cash_movement);
  });

  it("describes differences in words", () => {
    expect(differenceStatus(-15)).toEqual({ tone: "short", amount: 15 });
    expect(differenceStatus(4.5)).toEqual({ tone: "over", amount: 4.5 });
    expect(differenceStatus(0.001)).toEqual({ tone: "balanced", amount: 0 });
  });

  it("formats money with two decimals and the business date in words", () => {
    expect(formatReportMoney(120, report)).toMatch(/120\.00/);
    expect(formatReportMoney(-0.001, report)).not.toMatch(/-/);
    expect(formatBusinessDate("2026-12-07", report)).toMatch(/Monday.*7.*December.*2026/);
  });

  it("totals offline orders synced after close by payment method", () => {
    const summary = lateOrdersSummary([
      { total: 12.5, payment_method: "Card on Delivery" },
      { total: 10.1, payment_method: "Cash on Delivery" },
      { total: 20.2, payment_method: "Cash on Delivery" }
    ]);
    expect(summary).toEqual({
      count: 3,
      total: 42.8,
      cash: 30.3,
      byMethod: [{ label: "Cash", amount: 30.3 }, { label: "Card", amount: 12.5 }]
    });
    expect(lateOrdersSummary([])).toMatchObject({ count: 0, total: 0, cash: 0, byMethod: [] });
    expect(orderPaymentLabel("Online Payment")).toBe("Online");
  });
});
