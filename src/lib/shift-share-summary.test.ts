import { describe, expect, it } from "vitest";
import { buildShiftShareSummary } from "@/lib/shift-share-summary";
import type { ShiftCloseReportSnapshot } from "@/lib/types";

const report: ShiftCloseReportSnapshot = {
  schema_version: 1,
  report_version: 1,
  restaurant_id: "restaurant-1",
  restaurant_name: "Chai & Xpress",
  country_code: "AE",
  currency_code: "AED",
  time_zone: "Asia/Dubai",
  shift_id: "00000000-0000-0000-0000-b7d91be5942",
  shift_name: "Morning <shift>",
  opened_at: "2026-07-17T03:09:00.000Z",
  closed_at: "2026-07-17T15:20:00.000Z",
  opened_by_user_id: "user-1",
  closed_by_user_id: "user-1",
  opening_note: null,
  closing_note: null,
  opening_cash_amount: 24.75,
  expected_cash_amount: 32,
  cash_counted_amount: 32,
  cash_difference_amount: 0,
  expected_card_amount: 93.5,
  card_terminal_total: 93.5,
  card_difference_amount: 0,
  expected_upi_amount: 0,
  upi_reported_total: null,
  upi_difference_amount: null,
  completed_order_count: 60,
  completed_sales: 195,
  completed_cash_order_total: 101.5,
  cash_paid_out_total: 94.25,
  cancelled_order_count: 0,
  fulfilment_breakdown: {
    dine_in: { orders: 59, sales: 192 },
    car_pickup: { orders: 1, sales: 3 }
  },
  marketplace_sales: [
    { channel: "talabat", status: "entered", order_count: 1, gross_sales: 35, note: null },
    { channel: "noon", status: "zero", order_count: 0, gross_sales: 0, note: null }
  ],
  marketplace_sales_total: 35,
  combined_operational_sales: 230,
  other_income_total: 0,
  cash_other_income_total: 0,
  card_other_income_total: 0,
  upi_other_income_total: 0,
  bank_other_income_total: 0,
  other_income_breakdown: {},
  credit_repayment_total: 0,
  combined_operational_receipts: 230,
  report_generated_at: "2026-07-17T15:20:00.000Z",
  correction_reason: null,
  paid_outs: null,
  card_paid_outs: null,
  other_income_entries: null,
  credit_sales: null,
  opening_check: null
};

const closedShort: ShiftCloseReportSnapshot = {
  ...report,
  restaurant_name: "Chai Xpress",
  shift_name: "sayees",
  completed_sales: 713.5,
  completed_order_count: 40,
  completed_cash_order_total: 472,
  expected_card_amount: 291.5,
  card_terminal_total: 291.5,
  marketplace_sales: [],
  marketplace_sales_total: 0,
  other_income_total: 75.5,
  cash_other_income_total: 0,
  other_income_breakdown: { unbilled_sale: 75.5 },
  other_income_entries: [{
    id: "u1", category: "unbilled_sale", description: "Counter", amount: 75.5,
    payment_method: "card", recorded_at: "2026-07-17T10:00:00.000Z", voided_at: null,
    void_reason: null, reference: null, customer_id: null
  }] as unknown as ShiftCloseReportSnapshot["other_income_entries"],
  card_other_income_total: 75.5,
  combined_operational_sales: 713.5,
  combined_operational_receipts: 789,
  expected_cash_amount: 534.5,
  cash_counted_amount: 472,
  cash_difference_amount: -62.5,
  credit_sales: [{
    order_id: "4ab7245c-0000", customer_id: "c1", amount: 25.5,
    completed_at: "2026-07-17T10:00:00.000Z", due_date: null
  }]
};

// Intl puts a non-breaking space between the currency code and the amount.
const plain = (text: string) => text.replace(/\u00a0/g, " ");

describe("buildShiftShareSummary", () => {
  it("explains sales, drawer and differences in plain language", () => {
    const text = plain(buildShiftShareSummary(closedShort));

    expect(text).toContain("*Chai Xpress — Shift close report*");
    expect(text).toContain("Cash: ⚠️ AED 62.50 SHORT");
    expect(text).toContain("Card: ✅ Matched");
    expect(text).toContain("Unbilled sales (no order): AED 75.50");
    expect(text).toContain("*Total sales: AED 789*");
    expect(text).toContain("Closing cash counted: AED 472");
    expect(text).toContain("= Expected in drawer: AED 534.50");
    expect(text).toContain("Sold on credit: AED 25.50");
    expect(text).not.toContain("Payment not recorded");
  });

  it("lists the notes and coins counted under the drawer", () => {
    const text = plain(buildShiftShareSummary(closedShort, {
      cashDenominations: [{ minor: 20000, count: 2 }, { minor: 25, count: 3 }]
    }));

    expect(text).toContain("Notes & coins counted:");
    expect(text).toContain("AED 200 × 2 = AED 400");
    expect(text).toContain("AED 0.25 × 3 = AED 0.75");
    expect(text).toContain("Total: AED 400.75");
    expect(plain(buildShiftShareSummary(closedShort))).not.toContain("Notes & coins");
  });

  it("marks an over difference and skips empty sections", () => {
    const text = plain(buildShiftShareSummary({ ...report, cash_difference_amount: 5 }));

    expect(text).toContain("Cash: ⚠️ AED 5 OVER");
    expect(text).not.toContain("CUSTOMER CREDIT");
    expect(text).not.toContain("PAID-OUTS");
    expect(text).not.toContain("UPI");
  });
});
