import { describe, expect, it } from "vitest";
import {
  advanceBalances,
  advanceDecisionMessage,
  advanceDeductionFils,
  advanceRequestAlert,
  parseAdvanceAmount
} from "@/lib/staff-advances";

describe("parseAdvanceAmount", () => {
  it("reads amounts into fils", () => {
    expect(parseAdvanceAmount("500")).toBe(50000);
    expect(parseAdvanceAmount("1,250.5")).toBe(125050);
    expect(parseAdvanceAmount("0")).toBeNull();
    expect(parseAdvanceAmount("-5")).toBeNull();
    expect(parseAdvanceAmount("12.345")).toBeNull();
    expect(parseAdvanceAmount("abc")).toBeNull();
    expect(parseAdvanceAmount("2000000")).toBeNull();
  });
});

describe("advanceBalances", () => {
  const advances = [
    { staff_id: "a", status: "paid" as const, amount_fils: 50000, paid_on: "2026-11-20" },
    { staff_id: "a", status: "paid" as const, amount_fils: 20000, paid_on: "2026-12-03" },
    { staff_id: "a", status: "approved" as const, amount_fils: 90000, paid_on: null },
    { staff_id: "b", status: "paid" as const, amount_fils: 10000, paid_on: "2026-11-01" }
  ];
  it("counts only advances given (up to a date) less repayments", () => {
    const all = advanceBalances(advances, [{ staff_id: "a", amount_fils: 30000 }]);
    expect(all.get("a")).toEqual({ givenFils: 70000, repaidFils: 30000, outstandingFils: 40000 });
    const november = advanceBalances(advances, [], "2026-11-30");
    expect(november.get("a")?.outstandingFils).toBe(50000);
    expect(advanceBalances(advances, [{ staff_id: "b", amount_fils: 99999 }]).get("b")?.outstandingFils).toBe(0);
  });
});

describe("advanceDeductionFils", () => {
  it("takes it all when it fits within half of gross pay", () => {
    expect(advanceDeductionFils({ outstandingFils: 50000, grossFils: 300000, deductionsFils: 0, finalPayslip: false })).toBe(50000);
  });
  it("keeps all deductions within half of gross pay and carries the rest", () => {
    expect(advanceDeductionFils({ outstandingFils: 200000, grossFils: 300000, deductionsFils: 20000, finalPayslip: false })).toBe(130000);
    expect(advanceDeductionFils({ outstandingFils: 200000, grossFils: 300000, deductionsFils: 160000, finalPayslip: false })).toBe(0);
  });
  it("on a final payslip takes up to the remaining pay", () => {
    expect(advanceDeductionFils({ outstandingFils: 200000, grossFils: 300000, deductionsFils: 20000, finalPayslip: true })).toBe(200000);
    expect(advanceDeductionFils({ outstandingFils: 400000, grossFils: 300000, deductionsFils: 20000, finalPayslip: true })).toBe(280000);
  });
});

describe("messages", () => {
  it("never puts the amount in the managers' alert", () => {
    expect(advanceRequestAlert({ staffName: "Ali Khan", restaurantName: "Café" })).toBe(
      "💵 Café: Ali Khan asked for a salary advance. Review it in Staff → Advances."
    );
  });
  it("tells the staff member the decision", () => {
    expect(
      advanceDecisionMessage({ staffName: "Ali Khan", restaurantName: "Café", approved: true, amount: "AED 500.00", note: null })
    ).toBe("Hi Ali, your salary advance of AED 500.00 from Café is approved.\nIt will be deducted from your next salary.");
    expect(
      advanceDecisionMessage({ staffName: "Ali", restaurantName: "Café", approved: false, amount: "", note: "Next month" })
    ).toBe("Hi Ali, your salary advance request to Café was not approved.\nNote: Next month");
  });
});
