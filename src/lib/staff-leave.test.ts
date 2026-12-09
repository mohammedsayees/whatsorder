import { describe, expect, it } from "vitest";
import {
  annualBalance,
  approvedLeaveByDate,
  calendarDays,
  dateRangesOverlap,
  formatDays,
  leaveDecisionMessage,
  leaveRequestAlert,
  sickDaysInYear,
  validateLeaveRequest,
  type LeaveRequest
} from "@/lib/staff-leave";

const request = (overrides: Partial<LeaveRequest>): LeaveRequest => ({
  id: "l",
  staff_id: "s1",
  leave_type: "annual",
  start_date: "2026-12-10",
  end_date: "2026-12-12",
  days: 3,
  reason: null,
  status: "approved",
  requested_via: "staff_link",
  decided_at: "2026-12-01T00:00:00Z",
  decision_note: null,
  created_at: "2026-12-01T00:00:00Z",
  ...overrides
});

const context: Parameters<typeof validateLeaveRequest>[1] = {
  today: "2026-12-06",
  joiningDate: "2025-01-01",
  leavingDate: null,
  byStaff: true
};

describe("annual leave balance", () => {
  it("is only the days the owner gave, minus taken and booked leave", () => {
    const balance = annualBalance({
      today: "2026-12-06",
      requests: [
        request({ start_date: "2026-03-01", days: 10 }),
        request({ start_date: "2026-12-20", days: 5 }),
        request({ status: "pending", days: 2 }),
        request({ status: "rejected", days: 9 }),
        request({ leave_type: "sick", days: 4 })
      ],
      adjustments: [{ days: 30 }, { days: -1.5 }]
    });
    expect(balance).toEqual({ given: 28.5, taken: 10, booked: 5, pending: 2, balance: 13.5 });
  });

  it("is zero when the owner hasn't given any days", () => {
    expect(annualBalance({ today: "2026-12-06", requests: [], adjustments: [] }).balance).toBe(0);
  });
});

describe("sick leave", () => {
  it("counts approved sick days in a calendar year", () => {
    expect(
      sickDaysInYear(
        [
          request({ leave_type: "sick", start_date: "2026-02-01", days: 4 }),
          request({ leave_type: "sick", start_date: "2025-12-30", days: 3 }),
          request({ leave_type: "sick", status: "pending", start_date: "2026-03-01", days: 2 })
        ],
        2026
      )
    ).toBe(4);
  });
});

describe("validateLeaveRequest", () => {
  it("accepts a valid request and counts calendar days", () => {
    expect(validateLeaveRequest({ leaveType: "annual", start: "2026-12-10", end: "2026-12-12", reason: " Trip " }, context)).toEqual({
      ok: true,
      value: { leaveType: "annual", start: "2026-12-10", end: "2026-12-12", reason: "Trip", days: 3 }
    });
  });

  it("treats a missing end date as one day", () => {
    expect(validateLeaveRequest({ leaveType: "sick", start: "2026-12-05", end: "", reason: "" }, context)).toMatchObject({
      ok: true,
      value: { end: "2026-12-05", days: 1 }
    });
  });

  it("rejects bad requests", () => {
    const check = (raw: Partial<Parameters<typeof validateLeaveRequest>[0]>, ctx = context) =>
      validateLeaveRequest({ leaveType: "annual", start: "2026-12-10", end: "2026-12-12", reason: "", ...raw }, ctx);
    expect(check({ leaveType: "holiday" })).toMatchObject({ ok: false });
    expect(check({ end: "2026-12-09" })).toMatchObject({ ok: false });
    expect(check({ start: "2024-12-01" })).toMatchObject({ ok: false });
    expect(check({ start: "2026-10-01", end: "2026-10-02" })).toMatchObject({ ok: false });
    expect(check({ start: "2026-10-01", end: "2026-10-02" }, { ...context, byStaff: false })).toMatchObject({ ok: true });
    expect(check({}, { ...context, leavingDate: "2026-12-11" })).toMatchObject({ ok: false });
  });

  it("lets a manager count fewer days, in halves", () => {
    expect(validateLeaveRequest({ leaveType: "annual", start: "2026-12-10", end: "2026-12-12", reason: "", days: "2.5" }, context)).toMatchObject(
      { ok: true, value: { days: 2.5 } }
    );
    expect(validateLeaveRequest({ leaveType: "annual", start: "2026-12-10", end: "2026-12-12", reason: "", days: "4" }, context)).toMatchObject(
      { ok: false }
    );
    expect(validateLeaveRequest({ leaveType: "annual", start: "2026-12-10", end: "2026-12-12", reason: "", days: "1.3" }, context)).toMatchObject(
      { ok: false }
    );
  });
});

describe("leave dates", () => {
  it("counts days and overlaps inclusively", () => {
    expect(calendarDays("2026-12-30", "2027-01-02")).toBe(4);
    expect(dateRangesOverlap({ start_date: "2026-12-10", end_date: "2026-12-12" }, { start_date: "2026-12-12", end_date: "2026-12-14" })).toBe(true);
    expect(dateRangesOverlap({ start_date: "2026-12-10", end_date: "2026-12-12" }, { start_date: "2026-12-13", end_date: "2026-12-14" })).toBe(false);
  });

  it("maps approved leave onto dates within a range", () => {
    const map = approvedLeaveByDate(
      [
        request({ start_date: "2026-12-05", end_date: "2026-12-08" }),
        request({ staff_id: "s2", leave_type: "sick", start_date: "2026-12-13", end_date: "2026-12-20" }),
        request({ staff_id: "s3", status: "pending" })
      ],
      "2026-12-07",
      "2026-12-13"
    );
    expect([...(map.get("s1")?.keys() ?? [])]).toEqual(["2026-12-07", "2026-12-08"]);
    expect(map.get("s2")?.get("2026-12-13")).toBe("sick");
    expect(map.has("s3")).toBe(false);
  });
});

describe("messages", () => {
  it("formats days and decision messages", () => {
    expect(formatDays(1)).toBe("1 day");
    expect(formatDays(2.5)).toBe("2.5 days");
    const message = leaveDecisionMessage({
      staffName: "Ali Khan",
      restaurantName: "Chai Xpress",
      leaveType: "annual",
      startLabel: "10 Dec",
      endLabel: "12 Dec",
      approved: true,
      note: "Enjoy"
    });
    expect(message).toContain("Hi Ali, your annual leave request at Chai Xpress for 10 Dec – 12 Dec was approved");
    expect(message).toContain("Note: Enjoy");
  });
});

describe("leaveRequestAlert", () => {
  it("names the person, type and dates but not the reason", () => {
    expect(
      leaveRequestAlert({ staffName: "Ali Khan", restaurantName: "Chai Xpress", leaveType: "annual", days: 3, startLabel: "10 Dec", endLabel: "12 Dec", appUrl: "https://app.example" })
    ).toBe(
      "🏖️ Chai Xpress: Ali Khan asked for 3 days of annual leave (10 Dec – 12 Dec). Review it in Staff → Leave: https://app.example/admin/staff/leave"
    );
    expect(
      leaveRequestAlert({ staffName: "Ali Khan", restaurantName: "Café", leaveType: "sick", days: 1, startLabel: "10 Dec", endLabel: "10 Dec", appUrl: "https://app.example/" })
    ).toBe("🏖️ Café: Ali Khan asked for 1 day of sick leave (10 Dec). Review it in Staff → Leave: https://app.example/admin/staff/leave");
  });
});
