import { describe, expect, it } from "vitest";
import {
  billItemsSummary,
  buildCustomerCreditStatement,
  creditStatementsToCsv,
  creditStatementWhatsAppText,
  resolveStatementPeriod,
  type StatementEntry
} from "@/lib/customer-credit-statement";
import { calculateCreditAging } from "@/lib/customer-credit-report";

const today = "2026-12-20";
const allTime = { startIso: null, endExclusiveIso: "2026-12-21T00:00:00.000Z" };

let sequence = 0;
function entry(
  entry_type: StatementEntry["entry_type"],
  amount: number,
  created_at: string,
  extra: Partial<StatementEntry> = {}
): StatementEntry {
  sequence += 1;
  const id = `00000000-0000-4000-8000-${String(sequence).padStart(12, "0")}`;
  return {
    id,
    entry_type,
    amount,
    created_at,
    due_date: null,
    note: null,
    payment_method: null,
    order_id: entry_type === "charge" ? `order-${id}` : null,
    bill: null,
    ...extra
  };
}

const ledger = [
  entry("charge", 30, "2026-11-01T08:00:00Z", { due_date: "2026-11-08" }),
  entry("charge", 20, "2026-11-10T08:00:00Z", { due_date: "2026-11-17" }),
  entry("payment", -40, "2026-11-20T08:00:00Z", { payment_method: "cash" }),
  entry("charge", 25, "2026-12-15T08:00:00Z", { due_date: "2026-12-22" })
];

describe("buildCustomerCreditStatement", () => {
  it("lists every bill with a running balance that ends on the ledger balance", () => {
    const statement = buildCustomerCreditStatement(ledger, allTime, today);
    expect(statement.lines.map((line) => line.runningBalance)).toEqual([30, 50, 10, 35]);
    expect(statement.closingBalance).toBe(35);
    expect(statement.totals).toEqual({
      bills: 75,
      billCount: 3,
      payments: 40,
      writeOffs: 0,
      otherAdjustments: 0
    });
    expect(statement.closingBalance).toBe(calculateCreditAging(ledger, today).balance);
  });

  it("settles the oldest bills first and flags what is still owed", () => {
    const statement = buildCustomerCreditStatement(ledger, allTime, today);
    const bills = statement.lines.filter((line) => line.entry_type === "charge");
    expect(bills.map((bill) => [bill.billStatus, bill.outstanding, bill.overdue])).toEqual([
      ["paid", 0, false],
      ["part_paid", 10, true],
      ["unpaid", 25, false]
    ]);
    expect(statement.unpaidBillCount).toBe(2);
    expect(statement.overdueAmount).toBe(10);
    expect(statement.overdueAmount).toBe(calculateCreditAging(ledger, today).overdue);
  });

  it("rolls earlier entries into the opening balance for a period", () => {
    const statement = buildCustomerCreditStatement(
      ledger,
      { startIso: "2026-11-15T00:00:00.000Z", endExclusiveIso: "2026-12-01T00:00:00.000Z" },
      today
    );
    expect(statement.openingBalance).toBe(50);
    expect(statement.lines).toHaveLength(1);
    expect(statement.lines[0].runningBalance).toBe(10);
    expect(statement.closingBalance).toBe(10);
  });

  it("includes write-offs and adjustments so the arithmetic closes", () => {
    const statement = buildCustomerCreditStatement(
      [
        entry("charge", 50, "2026-11-01T08:00:00Z", { due_date: "2026-11-08" }),
        entry("write_off", -15, "2026-11-02T08:00:00Z", { note: "Spilled" }),
        entry("adjustment", 5, "2026-11-03T08:00:00Z", { note: "Opening balance" })
      ],
      allTime,
      today
    );
    expect(statement.closingBalance).toBe(40);
    expect(statement.totals.writeOffs).toBe(15);
    expect(statement.totals.otherAdjustments).toBe(5);
  });
});

describe("statement output", () => {
  const bill = {
    id: "order-x",
    total: 30,
    created_at: "2026-11-01T08:00:00Z",
    items: [
      { item_id: "a", name: "Karak", price: 5, quantity: 2 },
      {
        item_id: "b",
        name: "Paratha",
        price: 20,
        quantity: 1,
        options: [{ option_id: "o", group_id: "g", name: "Cheese", price_delta: 2 }]
      }
    ]
  };

  it("summarises bill items", () => {
    expect(billItemsSummary(bill.items)).toBe("2 × Karak; 1 × Paratha (Cheese)");
    expect(billItemsSummary(null)).toBe("");
  });

  it("writes opening, entry and closing rows per customer", () => {
    const entries = [
      entry("charge", 30, "2026-11-01T08:00:00Z", {
        due_date: "2026-11-08",
        order_id: "0000000000000000000000000000abcdef12",
        bill
      }),
      entry("payment", -30, "2026-11-05T08:00:00Z", { payment_method: "bank_transfer" })
    ];
    const statement = buildCustomerCreditStatement(entries, allTime, today);
    const csv = creditStatementsToCsv(
      [
        {
          input: {
            customer: { id: "c", name: "Ali", phone: "+971500000000" },
            account: { is_enabled: true, credit_limit: 500, terms_days: 7 },
            entries
          },
          statement
        }
      ],
      (iso) => iso.slice(0, 10)
    );
    const rows = csv.split("\n");
    expect(rows).toHaveLength(5);
    expect(rows[1]).toContain("Opening balance");
    expect(rows[2]).toContain("#ABCDEF12");
    expect(rows[2]).toContain("2 × Karak; 1 × Paratha (Cheese)");
    expect(rows[2]).toContain("Paid");
    expect(rows[3]).toContain("Bank transfer");
    expect(rows[4]).toContain("Closing balance");
    expect(rows[4].endsWith("30.00,30.00,0.00,,")).toBe(true);
  });

  it("lists unpaid bills in the WhatsApp text", () => {
    const statement = buildCustomerCreditStatement(ledger, allTime, today);
    const text = creditStatementWhatsAppText(
      { restaurantName: "Chai", customerName: "Ali", periodLabel: "All bills" },
      statement,
      { money: (value) => `AED ${value.toFixed(2)}`, date: (iso) => iso.slice(0, 10) }
    );
    expect(text).toContain("Balance due: AED 35.00");
    expect(text).toContain("AED 10.00 of AED 20.00 (overdue)");
    expect(text.match(/^• /gm)).toHaveLength(2);
  });

  it("lists every unpaid bill, not just the first 30", () => {
    const many = Array.from({ length: 41 }, (_, index) =>
      entry("charge", 2, `2026-11-${String(1 + (index % 28)).padStart(2, "0")}T08:${String(index).padStart(2, "0")}:00Z`)
    );
    const statement = buildCustomerCreditStatement(many, allTime, today);
    const format = { money: (value: number) => `AED ${value.toFixed(2)}`, date: (iso: string) => iso.slice(0, 10) };
    const input = { restaurantName: "Chai", customerName: "Ali", periodLabel: "All bills" };
    const text = creditStatementWhatsAppText(input, statement, format);
    expect(text.match(/^• /gm)).toHaveLength(41);
    expect(text).not.toContain("more bills");

    const capped = creditStatementWhatsAppText(input, statement, format, 40);
    expect(capped.match(/^• /gm)).toHaveLength(40);
    expect(capped).toContain("…and 1 more bill (AED 2.00)");
  });
});

describe("resolveStatementPeriod", () => {
  const restaurant = { time_zone: "Asia/Dubai" as const };
  const now = new Date("2026-12-20T10:00:00Z");

  it("defaults to all time", () => {
    const period = resolveStatementPeriod({}, restaurant, now);
    expect(period.preset).toBe("all");
    expect(period.startIso).toBeNull();
    expect(period.endDate).toBe("2026-12-20");
  });

  it("accepts a custom range", () => {
    const period = resolveStatementPeriod(
      { preset: "custom", start: "2026-11-01", end: "2026-11-30" },
      restaurant,
      now
    );
    expect(period.startDate).toBe("2026-11-01");
    expect(period.endDate).toBe("2026-11-30");
    expect(period.startIso).not.toBeNull();
  });
});
