import { describe, expect, it } from "vitest";

import { billSharesFromForm, coverInOrder, paidMessage, paymentError, similarPayments, typedFils } from "@/lib/vendor-payments";

const id = (n: number) => `4a000000-0000-4000-8000-00000000000${n}`;

describe("coverInOrder", () => {
  const bills = [{ id: "old", leftFils: 40000 }, { id: "mid", leftFils: 65000 }, { id: "new", leftFils: 75000 }];

  it("fills the first bills first and leaves the last one partly paid", () => {
    expect(coverInOrder(bills, 150000)).toEqual({ covered: { old: 40000, mid: 65000, new: 45000 }, restFils: 0 });
    expect(coverInOrder(bills, 100)).toEqual({ covered: { old: 100, mid: 0, new: 0 }, restFils: 0 });
  });

  it("says what doesn't fit", () => {
    expect(coverInOrder(bills, 180001).restFils).toBe(1);
  });
});

describe("typedFils", () => {
  it("reads what people type", () => {
    expect(typedFils("1,500.5")).toBe(150050);
    for (const bad of ["", "0", "-5", "1.234", "abc"]) expect(typedFils(bad)).toBeNull();
  });
});

describe("similarPayments", () => {
  const payment = (fils: number, paidOn: string) => ({ fils, paidOn, text: "", paidOutId: null });

  it("finds the same amount within three days, across a year end", () => {
    const payments = [payment(500, "2026-12-30"), payment(500, "2027-01-05"), payment(501, "2027-01-01")];
    expect(similarPayments(payments, 500, "2027-01-02")).toEqual([payments[0], payments[1]]);
    expect(similarPayments(payments, 500, "2027-01-03")).toEqual([payments[1]]);
  });
});

describe("billSharesFromForm", () => {
  const read = (rows: unknown) => billSharesFromForm(JSON.stringify(rows));

  it("reads bills and amounts", () => {
    expect(read([{ id: id(1), fils: 100 }, { id: id(2), fils: 5, replace: true }])).toEqual([
      { expense_id: id(1), applied_fils: 100 }, { expense_id: id(2), applied_fils: 5, replace_payment: true }
    ]);
  });

  it("refuses anything else", () => {
    for (const bad of [
      [], {}, null, [null], [{ id: "x", fils: 1 }], [{ id: id(1), fils: null }], [{ id: id(1), fils: 1.5 }],
      [{ id: id(1), fils: -1 }], [{ id: id(1), fils: "5" }], [{ id: id(1), fils: 1 }, { id: id(1), fils: 1 }],
      Array.from({ length: 101 }, () => ({ id: id(1), fils: 1 }))
    ]) expect(read(bad)).toBeNull();
    expect(billSharesFromForm("not json")).toBeNull();
    expect(billSharesFromForm(null)).toBeNull();
  });
});

describe("messages", () => {
  it("never shows a raw database error", () => {
    expect(paymentError("This is more than what is left on the bill")).toContain("Refresh the page");
    expect(paymentError("Say what the rest of the paid-out was for")).toBe("Say what the rest of the payment was for.");
    expect(paymentError("A payment of this bill also covers other bills")).toContain("undo that payment first");
    expect(paymentError("relation x does not exist")).toBe("The change could not be saved. Refresh and try again.");
  });

  it("sums up a saved payment", () => {
    const year = new Date().getUTCFullYear();
    expect(paidMessage(150000, "bank_transfer", `${year}-02-12`, 3)).toMatch(/1,500\.00 saved: by bank transfer on 12 Feb, for 3 bills\.$/);
    expect(paidMessage(100, "cash", `${year}-02-12`, 1)).toMatch(/saved: in cash on 12 Feb\.$/);
  });
});
