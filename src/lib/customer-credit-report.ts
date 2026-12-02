import { csvCell } from "@/lib/reports";
import type { CustomerCreditAccount, CustomerCreditEntry } from "@/lib/types";

export type CreditAgingBucket = "current" | "days1To30" | "days31To60" | "days61To90" | "days90Plus";

export type CreditAging = Record<CreditAgingBucket, number>;

export type CreditReportInput = {
  account: Pick<CustomerCreditAccount, "customer_id" | "is_enabled" | "credit_limit" | "terms_days">;
  customer: { name: string; phone: string };
  entries: Pick<CustomerCreditEntry, "amount" | "created_at" | "due_date" | "entry_type">[];
};

export type CreditReportRow = {
  customerId: string;
  name: string;
  phone: string;
  isEnabled: boolean;
  creditLimit: number;
  termsDays: number;
  balance: number;
  overdue: number;
  aging: CreditAging;
  oldestDueDate: string | null;
  daysOverdue: number;
  lastPaymentAt: string | null;
  soldInPeriod: number;
  collectedInPeriod: number;
};

export type CustomerCreditReport = {
  rows: CreditReportRow[];
  totals: {
    customers: number;
    customersWithBalance: number;
    balance: number;
    overdue: number;
    aging: CreditAging;
    soldInPeriod: number;
    collectedInPeriod: number;
  };
};

export const creditAgingLabels: Record<CreditAgingBucket, string> = {
  current: "Not yet due",
  days1To30: "1–30 days",
  days31To60: "31–60 days",
  days61To90: "61–90 days",
  days90Plus: "90+ days"
};

export const creditAgingBuckets = Object.keys(creditAgingLabels) as CreditAgingBucket[];

function roundMoney(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function emptyAging(): CreditAging {
  return { current: 0, days1To30: 0, days31To60: 0, days61To90: 0, days90Plus: 0 };
}

function daysBetween(fromDate: string, toDate: string) {
  return Math.round(
    (Date.parse(`${toDate}T00:00:00.000Z`) - Date.parse(`${fromDate}T00:00:00.000Z`)) / 86_400_000
  );
}

function bucketFor(daysOverdue: number): CreditAgingBucket {
  if (daysOverdue <= 0) return "current";
  if (daysOverdue <= 30) return "days1To30";
  if (daysOverdue <= 60) return "days31To60";
  if (daysOverdue <= 90) return "days61To90";
  return "days90Plus";
}

/**
 * Ages an account's outstanding balance. Credits (payments, write-offs,
 * negative adjustments) settle the oldest-due charges first — the same FIFO
 * rule calculateCustomerCreditSummary uses — so bucket totals add up to the
 * overdue figure shown elsewhere.
 */
export function calculateCreditAging(
  entries: CreditReportInput["entries"],
  today: string
) {
  let availableCredits = entries.reduce(
    (sum, entry) => sum + (Number(entry.amount) < 0 ? Math.abs(Number(entry.amount)) : 0),
    0
  );
  const aging = emptyAging();
  let oldestDueDate: string | null = null;

  const charges = entries
    .filter((entry) => Number(entry.amount) > 0)
    .toSorted((first, second) => {
      const firstKey = first.due_date ? `${first.due_date}T00:00:00.000Z` : first.created_at;
      const secondKey = second.due_date ? `${second.due_date}T00:00:00.000Z` : second.created_at;
      return firstKey.localeCompare(secondKey) || first.created_at.localeCompare(second.created_at);
    });

  for (const charge of charges) {
    const amount = Number(charge.amount);
    const applied = Math.min(availableCredits, amount);
    const outstanding = roundMoney(amount - applied);
    availableCredits = roundMoney(availableCredits - applied);
    if (outstanding <= 0) continue;

    if (charge.due_date && !oldestDueDate) oldestDueDate = charge.due_date;
    const bucket = charge.due_date ? bucketFor(daysBetween(charge.due_date, today)) : "current";
    aging[bucket] = roundMoney(aging[bucket] + outstanding);
  }

  const balance = Math.max(
    0,
    roundMoney(entries.reduce((sum, entry) => sum + Number(entry.amount), 0))
  );

  // Every positive entry is aged (undated ones count as not yet due), so the
  // buckets sum to the ledger balance and overdue is everything past due.
  const overdue = roundMoney(balance - aging.current);
  return {
    aging,
    balance,
    overdue: Math.max(0, overdue),
    oldestDueDate: balance > 0 ? oldestDueDate : null,
    daysOverdue:
      balance > 0 && oldestDueDate ? Math.max(0, daysBetween(oldestDueDate, today)) : 0
  };
}

export function buildCustomerCreditReport(
  inputs: CreditReportInput[],
  options: { today: string; startIso: string; endExclusiveIso: string }
): CustomerCreditReport {
  const totals: CustomerCreditReport["totals"] = {
    customers: 0,
    customersWithBalance: 0,
    balance: 0,
    overdue: 0,
    aging: emptyAging(),
    soldInPeriod: 0,
    collectedInPeriod: 0
  };

  const rows = inputs.map(({ account, customer, entries }): CreditReportRow => {
    const aged = calculateCreditAging(entries, options.today);
    let soldInPeriod = 0;
    let collectedInPeriod = 0;
    let lastPaymentAt: string | null = null;
    for (const entry of entries) {
      const inPeriod =
        entry.created_at >= options.startIso && entry.created_at < options.endExclusiveIso;
      if (entry.entry_type === "charge" && inPeriod) {
        soldInPeriod += Number(entry.amount);
      }
      if (entry.entry_type === "payment") {
        if (inPeriod) collectedInPeriod += Math.abs(Number(entry.amount));
        if (!lastPaymentAt || entry.created_at > lastPaymentAt) lastPaymentAt = entry.created_at;
      }
    }
    return {
      customerId: account.customer_id,
      name: customer.name,
      phone: customer.phone,
      isEnabled: account.is_enabled,
      creditLimit: Number(account.credit_limit),
      termsDays: Number(account.terms_days),
      balance: aged.balance,
      overdue: aged.overdue,
      aging: aged.aging,
      oldestDueDate: aged.oldestDueDate,
      daysOverdue: aged.daysOverdue,
      lastPaymentAt,
      soldInPeriod: roundMoney(soldInPeriod),
      collectedInPeriod: roundMoney(collectedInPeriod)
    };
  });

  for (const row of rows) {
    totals.customers += 1;
    if (row.balance > 0) totals.customersWithBalance += 1;
    totals.balance = roundMoney(totals.balance + row.balance);
    totals.overdue = roundMoney(totals.overdue + row.overdue);
    totals.soldInPeriod = roundMoney(totals.soldInPeriod + row.soldInPeriod);
    totals.collectedInPeriod = roundMoney(totals.collectedInPeriod + row.collectedInPeriod);
    for (const key of creditAgingBuckets) {
      totals.aging[key] = roundMoney(totals.aging[key] + row.aging[key]);
    }
  }

  // Most overdue first, then largest balance; settled accounts last.
  rows.sort(
    (first, second) =>
      second.daysOverdue - first.daysOverdue ||
      second.balance - first.balance ||
      first.name.localeCompare(second.name)
  );

  return { rows, totals };
}

export function creditReportToCsv(report: CustomerCreditReport) {
  const rows: Array<Array<string | number | boolean>> = [
    [
      "Customer",
      "Phone",
      "Credit enabled",
      "Credit limit",
      "Terms (days)",
      "Balance",
      "Overdue",
      ...creditAgingBuckets.map((key) => creditAgingLabels[key]),
      "Oldest due date",
      "Days overdue",
      "Last payment",
      "Sold on credit (period)",
      "Collected (period)"
    ],
    ...report.rows.map((row) => [
      row.name,
      row.phone,
      row.isEnabled ? "Yes" : "No",
      row.creditLimit.toFixed(2),
      row.termsDays,
      row.balance.toFixed(2),
      row.overdue.toFixed(2),
      ...creditAgingBuckets.map((key) => row.aging[key].toFixed(2)),
      row.oldestDueDate ?? "",
      row.daysOverdue,
      row.lastPaymentAt ?? "",
      row.soldInPeriod.toFixed(2),
      row.collectedInPeriod.toFixed(2)
    ])
  ];
  return rows.map((row) => row.map(csvCell).join(",")).join("\n");
}
