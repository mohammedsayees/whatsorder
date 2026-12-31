import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  comparePaidOutToExpense,
  formatDifference,
  paidOutAmountToFils,
  rankLinkCandidates,
  receiptAttachError,
  receiptPostingError,
  tillPaymentError
} from "@/lib/finance-paid-outs";

describe("paidOutAmountToFils", () => {
  it("converts 2-decimal amounts without float drift", () => {
    expect(paidOutAmountToFils(12.3)).toBe(1230);
    expect(paidOutAmountToFils("45.67")).toBe(4567);
    expect(paidOutAmountToFils(0.1 + 0.2)).toBe(30);
  });

  it("rejects empty, zero and negative amounts", () => {
    expect(paidOutAmountToFils(0)).toBeNull();
    expect(paidOutAmountToFils(-5)).toBeNull();
    expect(paidOutAmountToFils("abc")).toBeNull();
  });
});

describe("comparePaidOutToExpense", () => {
  it("treats an exact match as paid without confirmation", () => {
    expect(comparePaidOutToExpense(5000, 5000)).toEqual({
      differenceFils: 0, paymentStatus: "paid", needsConfirmation: false
    });
  });

  it("marks a short paid-out as partial and requires confirmation", () => {
    expect(comparePaidOutToExpense(4000, 5000)).toEqual({
      differenceFils: -1000, paymentStatus: "partial", needsConfirmation: true
    });
  });

  it("keeps an over-paid bill as paid but requires confirmation", () => {
    expect(comparePaidOutToExpense(5250, 5000)).toEqual({
      differenceFils: 250, paymentStatus: "paid", needsConfirmation: true
    });
  });

  it("rejects invalid amounts", () => {
    expect(() => comparePaidOutToExpense(0, 100)).toThrow();
    expect(() => comparePaidOutToExpense(100, 1.5)).toThrow();
  });
});

describe("rankLinkCandidates", () => {
  const candidates = [
    { id: "far-date", total_fils: 5000, incurred_on: "2026-10-01" },
    { id: "close-amount", total_fils: 5100, incurred_on: "2026-11-10" },
    { id: "exact", total_fils: 5000, incurred_on: "2026-11-09" },
    { id: "way-off", total_fils: 90000, incurred_on: "2026-11-10" }
  ];

  it("orders by amount gap first, then by date distance", () => {
    expect(rankLinkCandidates(candidates, 5000, "2026-11-10").map((row) => row.id))
      .toEqual(["exact", "far-date", "close-amount", "way-off"]);
  });

  it("respects the limit", () => {
    expect(rankLinkCandidates(candidates, 5000, "2026-11-10", 2)).toHaveLength(2);
  });
});

describe("formatDifference", () => {
  const format = (fils: number) => `AED ${(fils / 100).toFixed(2)}`;
  it("describes the direction of the difference", () => {
    expect(formatDifference(0, format)).toBe("Exact match");
    expect(formatDifference(250, format)).toBe("Till paid AED 2.50 more than the bill");
    expect(formatDifference(-1000, format)).toBe("Till paid AED 10.00 less than the bill");
  });
});

describe("paid-out link migration", () => {
  const sql = readFileSync(
    resolve(process.cwd(), "supabase/migrations/20261119090000_finance_shift_paid_out_links.sql"),
    "utf8"
  ).toLowerCase();

  it("keeps writes service-role-only and self-verifies", () => {
    expect(sql).not.toMatch(/for\s+(insert|update|delete|all)\s+to\s+authenticated/);
    expect(sql).toContain("finance paid-out link write policy detected");
    expect(sql).toContain("using (public.has_finance_permission(restaurant_id, 'view'))");
    expect(sql).toMatch(/grant execute on function[\s\S]*to service_role;/);
  });

  it("enforces one paid-out = one bill with tenant-consistent keys", () => {
    expect(sql).toContain("on public.finance_paid_out_links(paid_out_id) where removed_at is null");
    expect(sql).toContain("where removed_at is null and expense_id is not null");
    expect(sql).toContain("references public.shift_cash_paid_outs(id, restaurant_id)");
    expect(sql).toContain("references public.finance_expenses(id, restaurant_id)");
  });

  it("requires a reason whenever the amounts differ", () => {
    expect(sql).toContain("difference_fils = paid_out_amount_fils - expense_total_fils");
    expect(sql).toContain("(difference_fils = 0 or mismatch_reason is not null)");
    expect(sql).toContain("amounts differ: confirm the mismatch and give a reason");
  });

  it("never redefines shift cash math", () => {
    expect(sql).not.toContain("calculate_restaurant_shift_summary");
    expect(sql).not.toContain("close_restaurant_shift");
    expect(sql).not.toContain("add_shift_cash_paid_out");
    expect(sql).not.toContain("refresh_closed_shift_report");
    expect(sql).not.toMatch(/update\s+public\.shift_cash_paid_outs/);
    expect(sql).not.toMatch(/update\s+public\.restaurant_shifts/);
  });

  it("is gated on finance being enabled and AED", () => {
    expect(sql).toContain("finance is not enabled for this restaurant");
    expect(sql).toContain("currency_code <> 'aed'");
  });
});

describe("tillPaymentError", () => {
  it("explains the same-amount guard and closed shifts in plain words", () => {
    expect(tillPaymentError("A paid-out of the same amount without a bill is already on this shift"))
      .toContain("link it on the Cash paid-outs page");
    expect(tillPaymentError("The shift is no longer open")).toContain("The shift has closed");
    expect(tillPaymentError("Open shift not found")).toContain("The shift has closed");
  });

  it("never echoes raw database errors", () => {
    expect(tillPaymentError("duplicate key value violates unique constraint \"x\""))
      .toBe("The bill could not be paid from the till. Nothing was saved. Try again.");
    expect(tillPaymentError(undefined)).toContain("Nothing was saved");
  });
});

describe("pay-bill-from-till migration", () => {
  const sql = readFileSync(
    resolve(process.cwd(), "supabase/migrations/20261120090000_finance_pay_bill_from_till.sql"),
    "utf8"
  ).toLowerCase();

  it("reuses the existing shift and link guards instead of redefining them", () => {
    expect(sql).toContain("public.add_shift_cash_paid_out(");
    expect(sql).toContain("public.link_finance_paid_out_to_expense(");
    expect(sql).not.toContain("function public.calculate_restaurant_shift_summary");
    expect(sql).not.toContain("function public.add_shift_cash_paid_out");
    expect(sql).not.toMatch(/alter\s+table/);
  });

  it("is service-role only", () => {
    expect(sql).toMatch(/revoke all on function[\s\S]*from public, anon, authenticated;/);
    expect(sql).toMatch(/grant execute on function[\s\S]*to service_role;/);
    expect(sql).not.toMatch(/to\s+authenticated/);
  });
});

describe("receipt messages", () => {
  it("maps attach and posting guards to plain words", () => {
    expect(receiptAttachError("Receipts can be attached only while the shift is open")).toContain("only while the shift is open");
    expect(receiptAttachError('duplicate key value violates unique constraint "finance_documents_active_paid_out_receipt"'))
      .toBe("A receipt is already attached to this paid-out.");
    expect(receiptPostingError("Amounts differ: confirm the mismatch and give a reason")).toContain("give a reason");
    expect(receiptPostingError("Paid-out not found")).toContain("voided");
  });

  it("never echoes raw database errors", () => {
    expect(receiptAttachError("permission denied for table x")).toBe("The receipt could not be attached. Try again.");
    expect(receiptPostingError(undefined)).toContain("Nothing was saved");
  });
});

describe("paid-out receipts migration", () => {
  const sql = readFileSync(
    resolve(process.cwd(), "supabase/migrations/20261120120000_finance_paid_out_receipts.sql"),
    "utf8"
  ).toLowerCase();

  it("keeps one live receipt per paid-out with a tenant-consistent key", () => {
    expect(sql).toContain("foreign key (shift_paid_out_id, restaurant_id)");
    expect(sql).toContain("where shift_paid_out_id is not null and status <> 'deleted'");
  });

  it("reuses existing guards and never touches shift math", () => {
    expect(sql).toContain("public.create_finance_document_job(");
    expect(sql).toContain("public.link_finance_paid_out_to_expense(");
    expect(sql).not.toContain("calculate_restaurant_shift_summary");
    expect(sql).not.toMatch(/alter\s+table\s+public\.(shift_cash_paid_outs|restaurant_shifts)/);
    expect(sql).not.toMatch(/to\s+authenticated/);
  });
});

describe("rankLinkCandidates with a vendor", () => {
  const bill = (id: string, total_fils: number, vendorId: string | null) => ({
    id, total_fils, incurred_on: "2026-12-20", vendor: vendorId ? { id: vendorId } : null
  });

  it("puts the same vendor's bills first, then the best of the rest", () => {
    const pool = [bill("a", 100, "x"), bill("b", 500, "v"), bill("c", 110, "v"), bill("d", 100, null)];
    expect(rankLinkCandidates(pool, 100, "2026-12-20", 10, "v").map(({ id }) => id)).toEqual(["c", "b", "a", "d"]);
    expect(rankLinkCandidates(pool, 100, "2026-12-20").map(({ id }) => id)).toEqual(["a", "d", "c", "b"]);
  });

  it("always leaves places for other vendors' bills", () => {
    const pool = [...Array.from({ length: 12 }, (_, index) => bill(`v${index}`, 900, "v")), bill("exact", 100, null)];
    const ids = rankLinkCandidates(pool, 100, "2026-12-20", 10, "v").map(({ id }) => id);
    expect(ids).toHaveLength(10);
    expect(ids.at(-1)).toBe("exact");
  });
});
