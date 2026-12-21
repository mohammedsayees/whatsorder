import { describe, expect, it } from "vitest";
import {
  buildCustomerCreditStatement,
  statementNote,
  type StatementEntry
} from "@/lib/customer-credit-statement";
import { renderCreditStatementThermal } from "@/lib/customer-credit-statement-print";

function entry(
  id: string,
  entry_type: StatementEntry["entry_type"],
  amount: number,
  created_at: string,
  extra: Partial<StatementEntry> = {}
): StatementEntry {
  return {
    id,
    entry_type,
    amount,
    created_at,
    due_date: null,
    note: null,
    payment_method: null,
    order_id: null,
    bill: null,
    ...extra
  };
}

const orderId = "00000000-0000-4000-8000-00007ba27071";
const entries = [
  entry("a", "charge", 12, "2026-11-12T19:52:00Z", {
    order_id: orderId,
    due_date: "2026-12-12",
    note: "Order #7BA27071",
    bill: {
      id: orderId,
      total: 12,
      created_at: "2026-11-12T19:52:00Z",
      items: [{ item_id: "z", name: "Zinger <Paratha>", price: 12, quantity: 1 }]
    }
  }),
  entry("b", "payment", -5, "2026-11-20T08:00:00Z", { payment_method: "cash" })
];

const format = {
  money: (value: number) => `AED ${value.toFixed(2)}`,
  dateTime: (iso: string) => iso.slice(0, 16),
  dueDate: (date: string) => date
};

describe("statementNote", () => {
  it("drops the automatic note that repeats the bill number", () => {
    expect(statementNote(entries[0])).toBeNull();
    expect(statementNote({ ...entries[0], note: "Extra tea" })).toBe("Extra tea");
    expect(statementNote({ ...entries[1], note: " Paid by brother " })).toBe("Paid by brother");
  });
});

describe("renderCreditStatementThermal", () => {
  const statement = buildCustomerCreditStatement(
    entries,
    { startIso: null, endExclusiveIso: "2026-12-21T00:00:00Z" },
    "2026-12-20"
  );
  const html = renderCreditStatementThermal({
    restaurantName: "Chai & Xpress",
    customer: { name: "Ghani Shop", phone: "+971500000000" },
    account: { credit_limit: 1000, terms_days: 30, is_enabled: true },
    periodText: "All bills up to 21 Dec 2026",
    printedText: "21 Dec 2026",
    showOpeningBalance: false,
    statement,
    format
  });

  it("is an 80 mm single-column slip on fixed-height pages", () => {
    // Fixed 297 mm pages: one content-length page gets shrunk by the browser.
    expect(html).toContain("@page { size: 80mm 297mm; margin: 0; }");
    expect(html).toContain("width: 80mm");
    expect(html).not.toContain("<table");
  });

  it("prints every bill, payment, running balance and the balance due", () => {
    expect(html).toContain("Bill #7BA27071");
    expect(html).toContain("1 × Zinger &lt;Paratha&gt;");
    expect(html).toContain("Payment received · Cash");
    expect(html).toContain("-AED 5.00");
    expect(html).toContain("Part paid (AED 7.00 left)");
    expect(html.match(/BALANCE DUE<\/span><strong>AED 7.00/g)).toHaveLength(2);
    expect(html).not.toContain("Order #7BA27071");
    expect(html).toContain("Chai &amp; Xpress");
  });
});
