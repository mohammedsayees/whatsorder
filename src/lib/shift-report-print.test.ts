import { describe, expect, it } from "vitest";
import { renderShiftCloseThermalReport } from "@/lib/shift-report-print";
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

describe("renderShiftCloseThermalReport", () => {
  it("renders a fixed-width, receipt-style balanced shift summary", () => {
    const html = renderShiftCloseThermalReport(report);

    expect(html).toContain("@page { size: 80mm auto; margin: 0; }");
    expect(html).toContain("SHIFT BALANCED — OK");
    expect(html).toContain("Opening cash");
    expect(html).toContain("Cash paid-outs");
    // A balanced card check is one line, not the full working.
    expect(html).toContain("Card = terminal · balanced");
    expect(html).not.toContain("CARD RECONCILIATION");
    expect(html).toContain("Talabat (1 order)");
    expect(html).toContain("Noon: confirmed zero");
    // Zero cancellations and repeated totals stay off the paper.
    expect(html).not.toContain("Cancelled in shift window");
    expect(html).not.toContain("Total receipts");
    expect(html).not.toContain("Other income");
    // Sections are not kept whole across pages: the slip is one page.
    expect(html).not.toContain("break-inside: avoid; page-break-inside");
    expect(html).toContain("Chai &amp; Xpress");
    expect(html).toContain("Morning &lt;shift&gt;");
    expect(html).not.toContain("<table");
  });

  it("flags differences and unavailable marketplace reports", () => {
    const html = renderShiftCloseThermalReport({
      ...report,
      cash_difference_amount: -5,
      marketplace_sales: [{
        channel: "talabat",
        status: "unavailable",
        order_count: null,
        gross_sales: null,
        note: "Portal offline"
      }]
    });

    expect(html).toContain("*** ACTION REQUIRED ***");
    expect(html).toContain("SHORT");
    expect(html).not.toContain("confirmed zero");
    expect(html).toContain("UNAVAILABLE");
    expect(html).toContain("Portal offline");
  });

  it("prints the notes-and-coins breakdown under the cash drawer when there is one", () => {
    expect(renderShiftCloseThermalReport(report)).not.toContain("Notes &amp; coins total");

    const counted = {
      ...report,
      cash_counted_amount: 1060.75,
      cash_difference_amount: report.cash_difference_amount
    };
    const breakdown = [
      { minor: 50000, count: 2 },
      { minor: 2000, count: 3 },
      { minor: 25, count: 3 }
    ];
    const html = renderShiftCloseThermalReport(counted, { cashDenominations: breakdown });
    // Grid only: denomination × count, without a line amount per row.
    expect(html).toContain("<span>500×2</span>");
    expect(html).toContain("<span>20×3</span>");
    expect(html).toContain("<span>0.25×3</span>");
    expect(html).not.toContain("AED 1,000");
    expect(html).toContain("Notes &amp; coins total");
    expect(html).not.toContain("later corrected");

    // A later version with a corrected count keeps the breakdown, flagged.
    const corrected = renderShiftCloseThermalReport(
      { ...counted, cash_counted_amount: 1070 },
      { cashDenominations: breakdown }
    );
    expect(corrected).toContain("later corrected");
  });

  it("itemizes paid-outs under the cash drawer and other income under sales", () => {
    expect(renderShiftCloseThermalReport(report)).not.toContain("Milk");

    const html = renderShiftCloseThermalReport({
      ...report,
      paid_outs: [
        { id: "p1", amount: 12, reason: "Milk <supplier>", recorded_at: "2026-07-17T05:00:00Z", voided_at: null, void_reason: null },
        { id: "p2", amount: 12, reason: "Milk duplicate", recorded_at: "2026-07-17T05:01:00Z", voided_at: "2026-07-17T06:00:00Z", void_reason: "Entered twice" }
      ],
      other_income_entries: [
        { id: "o1", category: "used_oil_sale", payment_method: "cash", amount: 30, description: "10 L", reference: null, customer_id: null, recorded_at: "2026-07-17T07:00:00Z", voided_at: null, void_reason: null }
      ]
    });
    expect(html).not.toContain("PAID-OUTS");
    expect(html).toContain("Milk &lt;supplier&gt;");
    expect(html.indexOf("Milk &lt;supplier&gt;")).toBeGreaterThan(html.indexOf("Cash paid-outs"));
    expect(html.indexOf("Milk &lt;supplier&gt;")).toBeLessThan(html.indexOf("Expected cash"));
    expect(html).not.toContain("Milk duplicate");
    expect(html).toContain("1 voided paid-out not counted.");
    expect(html).toContain("Used oil sale: 10 L");
    expect(html).toContain("Total receipts");
  });

  it("lists card paid-outs on their own, outside the cash drawer", () => {
    expect(renderShiftCloseThermalReport(report)).not.toContain("CARD PAID-OUTS");
    const html = renderShiftCloseThermalReport({
      ...report,
      card_paid_outs: [
        { id: "c1", amount: 250.5, reason: "Meat supplier", recorded_at: "2026-07-17T05:00:00Z", voided_at: null, void_reason: null },
        { id: "c2", amount: 99, reason: "Wrong entry", recorded_at: "2026-07-17T05:01:00Z", voided_at: "2026-07-17T06:00:00Z", void_reason: "Mistake" }
      ]
    });
    expect(html).toContain("CARD PAID-OUTS");
    expect(html).toContain("Meat supplier");
    expect(html).not.toContain("Wrong entry");
    expect(html.indexOf("Meat supplier")).toBeGreaterThan(html.indexOf("Expected cash"));
  });

  it("prints sales by payment and a credit block without customer names", () => {
    const plain = renderShiftCloseThermalReport(report);
    expect(plain).toContain("WhatsOrder sales");
    expect(plain).not.toContain("SALES BY PAYMENT");
    expect(plain).not.toContain("CUSTOMER CREDIT");

    // Credit sold with nothing collected is just the payment line.
    const soldOnly = renderShiftCloseThermalReport({
      ...report,
      credit_sales: [
        { order_id: "o1", customer_id: "c1", amount: 15, due_date: null, completed_at: "2026-07-17T05:00:00Z" }
      ]
    });
    expect(soldOnly).toContain("Customer credit (1)");
    expect(soldOnly).not.toContain("CUSTOMER CREDIT");
    expect(soldOnly).not.toContain("c1");

    const html = renderShiftCloseThermalReport({
      ...report,
      credit_sales: [
        { order_id: "o1", customer_id: "c1", amount: 15, due_date: "2026-11-25", completed_at: "2026-07-17T05:00:00Z" }
      ],
      other_income_entries: [
        { id: "r1", category: "customer_credit_repayment", payment_method: "cash", amount: 4,
          description: "Customer credit repayment", reference: null, customer_id: "c1",
          recorded_at: "2026-07-17T06:00:00Z", voided_at: null, void_reason: null }
      ]
    });
    expect(html).toContain("Customer credit");
    expect(html).toContain("CUSTOMER CREDIT");
    expect(html).toContain("Sold on credit (1)");
    expect(html).toContain("Credit collected");
    expect(html).toContain("Change in amount owed");
    expect(html).not.toContain("c1");
  });

  it("prints the opening check only when opening cash differed from the last count", () => {
    expect(renderShiftCloseThermalReport(report)).not.toContain("Last close counted");
    expect(renderShiftCloseThermalReport({
      ...report,
      opening_check: { previous_cash_counted_amount: 50, opening_cash_amount: 50, difference: 0, reason: null }
    })).not.toContain("Last close counted");

    const html = renderShiftCloseThermalReport({
      ...report,
      opening_check: {
        previous_cash_counted_amount: 30.75, opening_cash_amount: 10.75, difference: -20,
        reason: "Owner took <cash> for bank"
      }
    });
    expect(html).toContain("Last close counted");
    expect(html).toContain("Opening less by");
    expect(html).toContain("Owner took &lt;cash&gt; for bank");
  });

  it("prints unbilled sales as sales, not other income", () => {
    const html = renderShiftCloseThermalReport({
      ...report,
      other_income_total: 25,
      cash_other_income_total: 17,
      other_income_breakdown: { unbilled_sale: 20, used_oil_sale: 5 },
      other_income_entries: [
        { id: "u1", category: "unbilled_sale", payment_method: "cash", amount: 12, description: "4 teas no bill",
          reference: null, customer_id: null, recorded_at: "2026-07-17T05:00:00Z", voided_at: null, void_reason: null },
        { id: "u2", category: "unbilled_sale", payment_method: "card", amount: 8, description: "Card no bill",
          reference: null, customer_id: null, recorded_at: "2026-07-17T05:10:00Z", voided_at: null, void_reason: null },
        { id: "o1", category: "used_oil_sale", payment_method: "cash", amount: 5, description: "Oil",
          reference: null, customer_id: null, recorded_at: "2026-07-17T06:00:00Z", voided_at: null, void_reason: null }
      ]
    });
    expect(html).toContain("Unbilled sales (no order)");
    expect(html).not.toContain("UNBILLED SALES");
    expect(html).toContain("4 teas no bill (cash)");
    // Total cash sales = billed cash orders + cash unbilled sales, split below.
    expect(html).toMatch(/<span>Total cash sales<\/span><strong>AED\s113\.50<\/strong>/);
    expect(html).toMatch(/<span>Billed \(orders\)<\/span><strong>AED\s101\.50<\/strong>/);
    expect(html).toMatch(/<span>Unbilled<\/span><strong>AED\s12<\/strong>/);
    // Other income keeps only the oil sale.
    expect(html).toContain("Used oil sale: Oil");
    expect(html).not.toContain("Unbilled sale: 4 teas");
  });

  it("lists cash other income so the cash drawer lines add up to expected", () => {
    const without = renderShiftCloseThermalReport(report);
    expect(without).not.toContain("Cash other income");
    // No unbilled cash: just the total, no billed/unbilled split.
    expect(without).toContain("Total cash sales");
    expect(without).not.toContain("Billed (orders)");

    const html = renderShiftCloseThermalReport({
      ...report,
      cash_other_income_total: 25
    });
    expect(html).toContain("Cash other income");
  });

  it("prints the full card working only when the terminal disagrees", () => {
    const html = renderShiftCloseThermalReport({
      ...report,
      card_terminal_total: 90,
      card_difference_amount: -3.5
    });
    expect(html).toContain("CARD RECONCILIATION");
    expect(html).toContain("Expected card receipts");
    expect(html).toContain("Terminal total");
    expect(html).toContain("*** ACTION REQUIRED ***");
  });

  it("keeps cancellations and multiple order types when there are any", () => {
    const html = renderShiftCloseThermalReport({ ...report, cancelled_order_count: 2 });
    expect(html).toContain("Cancelled in shift window");
    expect(html).toContain("Completed orders");
    expect(html).toContain("Dine-in");

    const single = renderShiftCloseThermalReport({
      ...report,
      fulfilment_breakdown: { takeaway: { orders: 60, sales: 195 } }
    });
    expect(single).toContain("Orders (Takeaway)");
    expect(single).not.toContain("Completed orders");
  });

  it("shows the closing time only when the shift ends on the same day", () => {
    const html = renderShiftCloseThermalReport(report);
    expect(html).toMatch(/17 Jul 2026, [^<]+ → \d/);
  });
});
