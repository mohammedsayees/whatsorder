import { describe, expect, it } from "vitest";
import {
  calculatePayslip,
  leaveDaysInRange,
  monthLabel,
  parsePayrollMonth,
  payslipReadyMessage,
  payslipTotals,
  shiftMonth
} from "@/lib/staff-payroll";

const november = parsePayrollMonth("2026-11")!;
const salary = {
  pay_basis: "monthly" as const,
  basic_amount: 2000,
  housing_allowance: 700,
  transport_allowance: 300,
  other_allowance: 0
};
const member = { joining_date: "2025-01-01", leaving_date: null };
const leave = (overrides: Record<string, unknown>) => ({
  leave_type: "unpaid" as const,
  status: "approved" as const,
  start_date: "2026-11-10",
  end_date: "2026-11-11",
  days: 2,
  ...overrides
});

describe("months", () => {
  it("parses, shifts and labels months", () => {
    expect(parsePayrollMonth("2026-02")).toEqual({ key: "2026-02", start: "2026-02-01", end: "2026-02-28", days: 28 });
    expect(parsePayrollMonth("2026-13")).toBeNull();
    expect(parsePayrollMonth("2026-1")).toBeNull();
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(monthLabel("2026-11")).toBe("November 2026");
  });
});

describe("leave in a month", () => {
  it("counts only the part of a request inside the range", () => {
    expect(leaveDaysInRange({ start_date: "2026-10-30", end_date: "2026-11-02", days: 4 }, "2026-11-01", "2026-11-30")).toBe(2);
    expect(leaveDaysInRange({ start_date: "2026-11-05", end_date: "2026-11-07", days: 2.5 }, "2026-11-01", "2026-11-30")).toBe(2.5);
    expect(leaveDaysInRange({ start_date: "2026-12-01", end_date: "2026-12-02", days: 2 }, "2026-11-01", "2026-11-30")).toBe(0);
  });
});

describe("calculatePayslip", () => {
  it("pays a full month", () => {
    const slip = calculatePayslip({ month: november, member, compensation: salary, leave: [], sessions: [] })!;
    expect(slip.lines.map((line) => [line.label, line.amount_fils])).toEqual([
      ["Basic salary", 200000],
      ["Housing allowance", 70000],
      ["Transport allowance", 30000]
    ]);
    expect(slip).toMatchObject({ grossFils: 300000, deductionsFils: 0, netFils: 300000 });
    expect(slip.details.dailyRateFils).toBe(10000);
  });

  it("pro-rates joining mid-month and returns null when not employed", () => {
    const slip = calculatePayslip({
      month: november,
      member: { joining_date: "2026-11-16", leaving_date: null },
      compensation: salary,
      leave: [],
      sessions: []
    })!;
    expect(slip.details.employedDays).toBe(15);
    expect(slip.grossFils).toBe(150000);
    expect(slip.lines[0].label).toBe("Basic salary (15 of 30 days)");
    expect(
      calculatePayslip({ month: november, member: { joining_date: "2026-12-01", leaving_date: null }, compensation: salary, leave: [], sessions: [] })
    ).toBeNull();
    expect(
      calculatePayslip({ month: november, member: { joining_date: "2025-01-01", leaving_date: "2026-10-31" }, compensation: salary, leave: [], sessions: [] })
    ).toBeNull();
  });

  it("deducts unpaid leave and sick leave (both unpaid), but not annual leave", () => {
    const slip = calculatePayslip({
      month: november,
      member,
      compensation: salary,
      leave: [
        leave({}),
        leave({ leave_type: "sick", start_date: "2026-03-01", end_date: "2026-03-14", days: 14 }),
        leave({ leave_type: "sick", start_date: "2026-11-20", end_date: "2026-11-22", days: 3 }),
        leave({ leave_type: "annual", start_date: "2026-11-01", end_date: "2026-11-05", days: 5 }),
        leave({ status: "pending", start_date: "2026-11-25", end_date: "2026-11-25", days: 1 })
      ],
      sessions: []
    })!;
    const deductions = slip.lines.filter((line) => line.type === "deduction");
    expect(deductions.map((line) => [line.label, line.amount_fils])).toEqual([
      ["Unpaid leave (2 days)", 20000],
      ["Sick leave, unpaid (3 days)", 30000]
    ]);
    expect(slip.details).toMatchObject({ unpaidLeaveDays: 2, sickLeaveDays: 3 });
    expect(slip.netFils).toBe(250000);
  });

  it("pays hourly and daily staff from completed attendance", () => {
    const sessions = [
      { work_date: "2026-11-02", clock_in_at: "2026-11-02T03:00:00Z", clock_out_at: "2026-11-02T11:30:00Z" },
      { work_date: "2026-11-02", clock_in_at: "2026-11-02T13:00:00Z", clock_out_at: "2026-11-02T14:00:00Z" },
      { work_date: "2026-11-03", clock_in_at: "2026-11-03T03:00:00Z", clock_out_at: "2026-11-03T09:00:00Z" },
      { work_date: "2026-11-04", clock_in_at: "2026-11-04T03:00:00Z", clock_out_at: null }
    ];
    const hourly = calculatePayslip({
      month: november,
      member,
      compensation: { ...salary, pay_basis: "hourly", basic_amount: 20, housing_allowance: 0, transport_allowance: 0 },
      leave: [leave({})],
      sessions
    })!;
    expect(hourly.lines).toHaveLength(1);
    expect(hourly.lines[0]).toMatchObject({ label: "Hours worked (15.5 × 20.00)", amount_fils: 31000 });
    expect(hourly.details).toMatchObject({ workedMinutes: 930, openSessions: 1 });

    const daily = calculatePayslip({
      month: november,
      member,
      compensation: { ...salary, pay_basis: "daily", basic_amount: 100, housing_allowance: 0, transport_allowance: 300 },
      leave: [],
      sessions
    })!;
    expect(daily.lines.map((line) => line.amount_fils)).toEqual([20000, 30000]);
    expect(daily.details.daysWorked).toBe(2);
  });

  it("keeps manual lines and never lets calculated deductions go below zero", () => {
    const slip = calculatePayslip({
      month: november,
      member,
      compensation: salary,
      leave: [leave({ start_date: "2026-11-01", end_date: "2026-11-30", days: 30 }), leave({ leave_type: "sick", start_date: "2026-01-01", end_date: "2026-03-31", days: 60 })],
      sessions: [],
      manualLines: [{ id: "m1", label: "Overtime", amount_fils: 5000, type: "earning", source: "manual" }]
    })!;
    expect(slip.lines.at(-1)?.label).toBe("Overtime");
    expect(slip.netFils).toBe(5000);
    expect(payslipTotals(slip.lines).netFils).toBe(5000);
  });
});

describe("late arrival deduction", () => {
  it("deducts the owner's late penalty at the day rate for monthly and daily pay, not hourly", () => {
    const late = { arrivals: 3, penaltyDays: 0.5, afterMinutes: 15 };
    const monthly = calculatePayslip({ month: november, member, compensation: salary, leave: [], sessions: [], late })!;
    expect(monthly.lines.at(-1)).toMatchObject({ label: "Late arrivals (3 × over 15 min): half a day", amount_fils: 5000 });
    expect(monthly.details).toMatchObject({ lateArrivals: 3, latePenaltyDays: 0.5 });

    const sessions = [{ work_date: "2026-11-02", clock_in_at: "2026-11-02T03:00:00Z", clock_out_at: "2026-11-02T11:00:00Z" }];
    const daily = calculatePayslip({
      month: november,
      member,
      compensation: { ...salary, pay_basis: "daily", basic_amount: 100, housing_allowance: 0, transport_allowance: 0 },
      leave: [],
      sessions,
      late
    })!;
    expect(daily.deductionsFils).toBe(5000);

    const hourly = calculatePayslip({
      month: november,
      member,
      compensation: { ...salary, pay_basis: "hourly", basic_amount: 20, housing_allowance: 0, transport_allowance: 0 },
      leave: [],
      sessions,
      late
    })!;
    expect(hourly.deductionsFils).toBe(0);
    expect(hourly.details.latePenaltyDays).toBe(0);
  });
});

describe("payslipReadyMessage", () => {
  it("names the month without the amount", () => {
    const message = payslipReadyMessage({ staffName: "Ali Khan", restaurantName: "Chai Xpress", monthKey: "2026-11" });
    expect(message).toContain("Hi Ali, your payslip for November 2026 from Chai Xpress is ready.");
    expect(message).not.toMatch(/AED|\d+\.\d{2}/);
  });
});

describe("salary advance on a payslip", () => {
  it("deducts what is owed within half of gross pay and carries the rest", () => {
    // Gross 3,000.00; owes 2,000.00: at most 1,500.00 this month.
    const slip = calculatePayslip({ month: november, member, compensation: salary, leave: [], sessions: [], advanceOutstandingFils: 200000 })!;
    const line = slip.lines.find((entry) => entry.id === "advance");
    expect(line).toMatchObject({ label: "Salary advance repayment", amount_fils: 150000, type: "deduction", source: "auto" });
    expect(slip.netFils).toBe(150000);
    expect(slip.details).toMatchObject({ advanceOutstandingFils: 200000, advanceRemainingFils: 50000 });
  });

  it("takes the whole balance on a final payslip and adds nothing when nothing is owed", () => {
    const leaving = calculatePayslip({
      month: november,
      member: { joining_date: "2025-01-01", leaving_date: "2026-11-30" },
      compensation: salary,
      leave: [],
      sessions: [],
      advanceOutstandingFils: 200000
    })!;
    expect(leaving.lines.find((entry) => entry.id === "advance")?.amount_fils).toBe(200000);
    const none = calculatePayslip({ month: november, member, compensation: salary, leave: [], sessions: [] })!;
    expect(none.lines.some((entry) => entry.id === "advance")).toBe(false);
    expect(none.details.advanceOutstandingFils).toBeUndefined();
  });
});
