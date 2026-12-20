import { otherIncomePaymentLabels } from "@/lib/business-day";
import { csvCell, resolveReportRange, type ReportPreset } from "@/lib/reports";
import type {
  CustomerCreditEntry,
  CustomerCreditPaymentMethod,
  OrderItem,
  RestaurantLocalization
} from "@/lib/types";

/**
 * Customer credit statements: every ledger entry of an account (bills,
 * payments, write-offs, adjustments) with a running balance, so a customer
 * who disputes their balance can follow it line by line. Pure functions —
 * data loading lives in customer-credit-data.ts.
 */

export type StatementBill = {
  id: string;
  items: OrderItem[];
  total: number;
  created_at: string;
};

export type StatementEntry = Pick<
  CustomerCreditEntry,
  "id" | "entry_type" | "amount" | "due_date" | "note" | "created_at"
> & {
  payment_method: CustomerCreditPaymentMethod | null;
  order_id: string | null;
  bill: StatementBill | null;
};

export type StatementInput = {
  customer: { id: string; name: string; phone: string };
  account: { is_enabled: boolean; credit_limit: number; terms_days: number };
  entries: StatementEntry[];
};

export type StatementPeriod = {
  /** null = from the first ledger entry (all time). */
  startIso: string | null;
  endExclusiveIso: string;
  preset: StatementPreset;
  startDate: string | null;
  endDate: string;
  label: string;
};

export type StatementPreset = "all" | Exclude<ReportPreset, "today" | "yesterday">;

export const statementPresets: Array<{ label: string; value: StatementPreset }> = [
  { label: "All time", value: "all" },
  { label: "This month", value: "this_month" },
  { label: "Previous month", value: "previous_month" },
  { label: "Last 7 days", value: "last_7_days" },
  { label: "Custom", value: "custom" }
];

export type BillStatus = "paid" | "part_paid" | "unpaid";

export type StatementLine = StatementEntry & {
  debit: number;
  credit: number;
  runningBalance: number;
  /** Charges only: what is still owed on this bill after FIFO settlement. */
  outstanding: number | null;
  billStatus: BillStatus | null;
  overdue: boolean;
};

export type CustomerCreditStatement = {
  openingBalance: number;
  lines: StatementLine[];
  totals: {
    bills: number;
    billCount: number;
    payments: number;
    writeOffs: number;
    otherAdjustments: number;
  };
  closingBalance: number;
  unpaidBillCount: number;
  overdueAmount: number;
};

export const statementEntryLabels: Record<CustomerCreditEntry["entry_type"], string> = {
  charge: "Bill",
  payment: "Payment received",
  write_off: "Written off",
  adjustment: "Adjustment",
  reversal: "Correction"
};

export const billStatusLabels: Record<BillStatus, string> = {
  paid: "Paid",
  part_paid: "Part paid",
  unpaid: "Unpaid"
};

export function statementPaymentLabel(method: CustomerCreditPaymentMethod | null) {
  return method ? otherIncomePaymentLabels[method] ?? method : "";
}

function roundMoney(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function billNumber(orderId: string | null) {
  return orderId ? `#${orderId.slice(-8).toUpperCase()}` : "";
}

/** The entry's note, minus the automatic "Order #XXXXXXXX" that repeats a bill's number. */
export function statementNote(entry: Pick<StatementEntry, "note" | "order_id" | "entry_type">) {
  const note = entry.note?.trim();
  if (!note) return null;
  if (entry.entry_type === "charge" && entry.order_id && note === `Order ${billNumber(entry.order_id)}`) {
    return null;
  }
  return note;
}

export function billItemsSummary(items: OrderItem[] | null | undefined) {
  if (!Array.isArray(items)) return "";
  return items
    .map((item) => {
      const options = (item.options ?? []).map((option) => option.name).filter(Boolean);
      return `${item.quantity} × ${item.name}${options.length ? ` (${options.join(", ")})` : ""}`;
    })
    .join("; ");
}

function chronological(first: StatementEntry, second: StatementEntry) {
  return first.created_at.localeCompare(second.created_at) || first.id.localeCompare(second.id);
}

/**
 * What is still owed on each debt entry. Credits settle the oldest-due debt
 * first — the same FIFO rule calculateCreditAging and the customer summary
 * use — so per-bill figures add up to the balance shown everywhere else.
 */
export function allocateOutstanding(entries: StatementEntry[]) {
  let availableCredits = entries.reduce(
    (sum, entry) => sum + (Number(entry.amount) < 0 ? Math.abs(Number(entry.amount)) : 0),
    0
  );
  const outstanding = new Map<string, number>();
  const debts = entries
    .filter((entry) => Number(entry.amount) > 0)
    .toSorted((first, second) => {
      const firstKey = first.due_date ? `${first.due_date}T00:00:00.000Z` : first.created_at;
      const secondKey = second.due_date ? `${second.due_date}T00:00:00.000Z` : second.created_at;
      return firstKey.localeCompare(secondKey) || first.created_at.localeCompare(second.created_at);
    });
  for (const debt of debts) {
    const amount = Number(debt.amount);
    const applied = Math.min(availableCredits, amount);
    availableCredits = roundMoney(availableCredits - applied);
    outstanding.set(debt.id, roundMoney(amount - applied));
  }
  return outstanding;
}

export function buildCustomerCreditStatement(
  entries: StatementEntry[],
  period: Pick<StatementPeriod, "startIso" | "endExclusiveIso">,
  today: string
): CustomerCreditStatement {
  const sorted = entries.toSorted(chronological);
  // Settlement is computed over the account's whole ledger up to period end,
  // so a bill shows "Paid" even if the payment came before the period.
  const upToEnd = sorted.filter((entry) => entry.created_at < period.endExclusiveIso);
  const outstanding = allocateOutstanding(upToEnd);

  let openingBalance = 0;
  const totals = { bills: 0, billCount: 0, payments: 0, writeOffs: 0, otherAdjustments: 0 };
  const lines: StatementLine[] = [];
  let running = 0;
  for (const entry of upToEnd) {
    const amount = Number(entry.amount);
    if (period.startIso && entry.created_at < period.startIso) {
      openingBalance = roundMoney(openingBalance + amount);
      running = openingBalance;
      continue;
    }
    running = roundMoney(running + amount);
    if (entry.entry_type === "charge") {
      totals.bills = roundMoney(totals.bills + amount);
      totals.billCount += 1;
    } else if (entry.entry_type === "payment") {
      totals.payments = roundMoney(totals.payments + Math.abs(amount));
    } else if (entry.entry_type === "write_off") {
      totals.writeOffs = roundMoney(totals.writeOffs + Math.abs(amount));
    } else {
      totals.otherAdjustments = roundMoney(totals.otherAdjustments + amount);
    }

    const owed = entry.entry_type === "charge" ? outstanding.get(entry.id) ?? 0 : null;
    lines.push({
      ...entry,
      amount,
      debit: amount > 0 ? amount : 0,
      credit: amount < 0 ? Math.abs(amount) : 0,
      runningBalance: running,
      outstanding: owed,
      billStatus:
        owed === null ? null : owed <= 0 ? "paid" : owed < amount ? "part_paid" : "unpaid",
      overdue: owed !== null && owed > 0 && Boolean(entry.due_date && entry.due_date < today)
    });
  }

  let unpaidBillCount = 0;
  let overdueAmount = 0;
  for (const entry of upToEnd) {
    if (entry.entry_type !== "charge") continue;
    const owed = outstanding.get(entry.id) ?? 0;
    if (owed <= 0) continue;
    unpaidBillCount += 1;
    if (entry.due_date && entry.due_date < today) overdueAmount = roundMoney(overdueAmount + owed);
  }

  return {
    openingBalance,
    lines,
    totals,
    closingBalance: running,
    unpaidBillCount,
    overdueAmount
  };
}

export function resolveStatementPeriod(
  params: { preset?: string | null; start?: string | null; end?: string | null },
  restaurant: Partial<RestaurantLocalization> | null | undefined,
  now: Date = new Date()
): StatementPeriod {
  const preset = statementPresets.some((option) => option.value === params.preset)
    ? (params.preset as StatementPreset)
    : "all";
  if (preset === "all") {
    const today = resolveReportRange("today", undefined, undefined, now, restaurant);
    return {
      startIso: null,
      endExclusiveIso: today.endExclusiveIso,
      preset,
      startDate: null,
      endDate: today.endDate,
      label: "All time"
    };
  }
  const range = resolveReportRange(
    preset,
    params.start ?? undefined,
    params.end ?? undefined,
    now,
    restaurant
  );
  return {
    startIso: range.startIso,
    endExclusiveIso: range.endExclusiveIso,
    preset,
    startDate: range.startDate,
    endDate: range.endDate,
    label: range.label
  };
}

export function statementQuery(period: StatementPeriod) {
  const params = new URLSearchParams({ preset: period.preset });
  if (period.preset === "custom" && period.startDate) {
    params.set("start", period.startDate);
    params.set("end", period.endDate);
  }
  return params;
}

/**
 * One CSV for one or many customers: an opening-balance row, every entry in
 * the period with bill details and running balance, then a closing row.
 */
export function creditStatementsToCsv(
  statements: Array<{ input: StatementInput; statement: CustomerCreditStatement }>,
  formatDateTime: (iso: string) => string
) {
  const rows: Array<Array<string | number>> = [
    [
      "Customer",
      "Phone",
      "Date",
      "Type",
      "Bill no.",
      "Items",
      "Bill total",
      "Due date",
      "Payment method",
      "Note",
      "Debit (owed)",
      "Credit (paid)",
      "Running balance",
      "Bill status",
      "Still owed on bill"
    ]
  ];
  for (const { input, statement } of statements) {
    const { name, phone } = input.customer;
    rows.push([name, phone, "", "Opening balance", "", "", "", "", "", "", "", "", statement.openingBalance.toFixed(2), "", ""]);
    for (const line of statement.lines) {
      rows.push([
        name,
        phone,
        formatDateTime(line.created_at),
        statementEntryLabels[line.entry_type],
        billNumber(line.order_id),
        billItemsSummary(line.bill?.items),
        line.bill ? Number(line.bill.total).toFixed(2) : "",
        line.due_date ?? "",
        statementPaymentLabel(line.payment_method),
        statementNote(line) ?? "",
        line.debit ? line.debit.toFixed(2) : "",
        line.credit ? line.credit.toFixed(2) : "",
        line.runningBalance.toFixed(2),
        line.billStatus
          ? `${billStatusLabels[line.billStatus]}${line.overdue ? " (overdue)" : ""}`
          : "",
        line.outstanding === null ? "" : line.outstanding.toFixed(2)
      ]);
    }
    rows.push([
      name,
      phone,
      "",
      "Closing balance",
      "",
      `${statement.totals.billCount} bills`,
      "",
      "",
      "",
      "",
      roundMoney(statement.lines.reduce((sum, line) => sum + line.debit, 0)).toFixed(2),
      roundMoney(statement.lines.reduce((sum, line) => sum + line.credit, 0)).toFixed(2),
      statement.closingBalance.toFixed(2),
      "",
      ""
    ]);
  }
  return rows.map((row) => row.map(csvCell).join(",")).join("\n");
}

/**
 * Plain-text statement for WhatsApp: totals plus every bill still owing, so
 * the customer can check their balance bill by bill. maxBills is only a
 * safety cap to keep the wa.me link a sane length (~300 short lines is well
 * inside WhatsApp's message limit); anything beyond it is summed so the
 * figures still add up.
 */
export function creditStatementWhatsAppText(
  input: { restaurantName: string; customerName: string; periodLabel: string },
  statement: CustomerCreditStatement,
  format: { money: (value: number) => string; date: (iso: string) => string },
  maxBills = 300
) {
  const owing = statement.lines.filter(
    (line) => line.entry_type === "charge" && (line.outstanding ?? 0) > 0
  );
  const lines = [
    `${input.restaurantName} — credit statement`,
    `${input.customerName} · ${input.periodLabel}`,
    ""
  ];
  if (statement.openingBalance !== 0) {
    lines.push(`Opening balance: ${format.money(statement.openingBalance)}`);
  }
  lines.push(
    `Bills: ${statement.totals.billCount} · ${format.money(statement.totals.bills)}`,
    `Payments: ${format.money(statement.totals.payments)}`
  );
  if (statement.totals.writeOffs > 0) {
    lines.push(`Written off: ${format.money(statement.totals.writeOffs)}`);
  }
  if (statement.totals.otherAdjustments !== 0) {
    lines.push(`Adjustments: ${format.money(statement.totals.otherAdjustments)}`);
  }
  lines.push(`Balance due: ${format.money(statement.closingBalance)}`);
  if (owing.length > 0) {
    lines.push("", "Bills not yet paid:");
    for (const line of owing.slice(0, maxBills)) {
      const owed = line.outstanding ?? 0;
      lines.push(
        `• ${billNumber(line.order_id) || "Bill"} · ${format.date(line.created_at)} · ${format.money(owed)}${
          owed < line.debit ? ` of ${format.money(line.debit)}` : ""
        }${line.overdue ? " (overdue)" : ""}`
      );
    }
    if (owing.length > maxBills) {
      const rest = owing.slice(maxBills);
      const restOwed = rest.reduce((sum, line) => sum + (line.outstanding ?? 0), 0);
      lines.push(
        `…and ${rest.length} more bill${rest.length === 1 ? "" : "s"} (${format.money(roundMoney(restOwed))}) — see the printed statement`
      );
    }
  }
  return lines.join("\n");
}
