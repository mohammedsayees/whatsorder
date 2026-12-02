import { describe, expect, it } from "vitest";
import {
  buildCustomerCreditReport,
  calculateCreditAging,
  creditReportToCsv,
  type CreditReportInput
} from "@/lib/customer-credit-report";
import { calculateCustomerCreditSummary } from "@/lib/customer-credit";
import type { CustomerCreditAccount, CustomerCreditEntry } from "@/lib/types";

const today = "2026-12-01";

function entry(
  entry_type: CustomerCreditEntry["entry_type"],
  amount: number,
  created_at: string,
  due_date: string | null = null
): CreditReportInput["entries"][number] {
  return { entry_type, amount, created_at, due_date };
}

function input(
  name: string,
  entries: CreditReportInput["entries"],
  overrides: Partial<CreditReportInput["account"]> = {}
): CreditReportInput {
  return {
    account: { customer_id: `c-${name}`, is_enabled: true, credit_limit: 500, terms_days: 7, ...overrides },
    customer: { name, phone: `+9715000${name.length}` },
    entries
  };
}

describe("calculateCreditAging", () => {
  it("buckets outstanding charges by days past their due date", () => {
    const aged = calculateCreditAging(
      [
        entry("charge", 10, "2026-11-28T10:00:00Z", "2026-12-05"),
        entry("charge", 20, "2026-11-20T10:00:00Z", "2026-11-25"),
        entry("charge", 30, "2026-10-01T10:00:00Z", "2026-10-15"),
        entry("charge", 40, "2026-09-01T10:00:00Z", "2026-09-20"),
        entry("charge", 50, "2026-07-01T10:00:00Z", "2026-07-10")
      ],
      today
    );
    expect(aged.aging).toEqual({
      current: 10,
      days1To30: 20,
      days31To60: 30,
      days61To90: 40,
      days90Plus: 50
    });
    expect(aged.balance).toBe(150);
    expect(aged.overdue).toBe(140);
    expect(aged.oldestDueDate).toBe("2026-07-10");
    expect(aged.daysOverdue).toBe(144);
  });

  it("applies payments to the oldest-due charges first", () => {
    const aged = calculateCreditAging(
      [
        entry("charge", 50, "2026-09-01T10:00:00Z", "2026-09-10"),
        entry("charge", 25, "2026-11-28T10:00:00Z", "2026-12-05"),
        entry("payment", -60, "2026-11-29T10:00:00Z")
      ],
      today
    );
    expect(aged.aging.days61To90).toBe(0);
    expect(aged.aging.current).toBe(15);
    expect(aged.balance).toBe(15);
    expect(aged.overdue).toBe(0);
    expect(aged.daysOverdue).toBe(0);
  });

  it("reports nothing owed when the account is in credit", () => {
    const aged = calculateCreditAging(
      [entry("charge", 10, "2026-11-01T10:00:00Z", "2026-11-08"), entry("payment", -30, "2026-11-02T10:00:00Z")],
      today
    );
    expect(aged.balance).toBe(0);
    expect(aged.overdue).toBe(0);
    expect(aged.oldestDueDate).toBeNull();
  });

  it("matches the overdue figure on the customer credit panel", () => {
    const entries = [
      entry("charge", 42.5, "2026-10-01T10:00:00Z", "2026-10-08"),
      entry("charge", 18, "2026-11-25T10:00:00Z", "2026-12-02"),
      entry("adjustment", 5, "2026-11-26T10:00:00Z"),
      entry("payment", -20, "2026-11-27T10:00:00Z")
    ];
    const summary = calculateCustomerCreditSummary(
      { credit_limit: 500 } as CustomerCreditAccount,
      entries.map((item, index) => ({ ...item, id: String(index) }) as CustomerCreditEntry),
      today
    );
    const aged = calculateCreditAging(entries, today);
    expect(aged.balance).toBe(summary.balance);
    expect(aged.overdue).toBe(summary.overdue);
  });
});

describe("buildCustomerCreditReport", () => {
  const period = {
    today,
    startIso: "2026-11-01T00:00:00.000Z",
    endExclusiveIso: "2026-12-01T00:00:00.000Z"
  };

  it("totals customers, sorts most overdue first and counts period activity", () => {
    const report = buildCustomerCreditReport(
      [
        input("Settled", [
          entry("charge", 10, "2026-11-02T10:00:00Z", "2026-11-09"),
          entry("payment", -10, "2026-11-05T10:00:00Z")
        ]),
        input("Late", [entry("charge", 80, "2026-08-01T10:00:00Z", "2026-08-08")], {
          is_enabled: false
        }),
        input("Recent", [
          entry("charge", 30, "2026-11-28T10:00:00Z", "2026-12-05"),
          entry("payment", -5, "2026-12-01T09:00:00Z")
        ])
      ],
      period
    );
    expect(report.rows.map((row) => row.name)).toEqual(["Late", "Recent", "Settled"]);
    expect(report.totals).toMatchObject({
      customers: 3,
      customersWithBalance: 2,
      balance: 105,
      overdue: 80,
      soldInPeriod: 40,
      collectedInPeriod: 10
    });
    expect(report.totals.aging.days90Plus).toBe(80);
    expect(report.rows[1].lastPaymentAt).toBe("2026-12-01T09:00:00Z");
    expect(report.rows[1].collectedInPeriod).toBe(0);
  });

  it("exports a CSV with aging columns and guards against formula injection", () => {
    const csv = creditReportToCsv(
      buildCustomerCreditReport(
        [input("=HYPERLINK()", [entry("charge", 12.5, "2026-11-10T10:00:00Z", "2026-11-17")])],
        period
      )
    );
    const [header, row] = csv.split("\n");
    expect(header).toContain("1–30 days");
    expect(row.startsWith("'=HYPERLINK()")).toBe(true);
    expect(row).toContain("12.50");
  });
});
