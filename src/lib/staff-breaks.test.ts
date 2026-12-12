import { describe, expect, it } from "vitest";

import {
  DEFAULT_BREAK_SETTINGS,
  breakAllowanceMinutes,
  breakEndMessage,
  breakMinutesBySession,
  breakOverrunMessage,
  breakStartMessage,
  findOverruns,
  overrunMinutes,
  parseBreakSettings,
  riderTripMessage
} from "@/lib/staff-breaks";

const at = (clock: string) => `2026-12-12T${clock}:00.000Z`;

describe("breakAllowanceMinutes", () => {
  it("uses the rostered break as a total for the shift", () => {
    expect(
      breakAllowanceMinutes({ kind: "break", rosterBreakMinutes: 60, usedBreakMinutes: 0, settings: DEFAULT_BREAK_SETTINGS })
    ).toBe(60);
    expect(
      breakAllowanceMinutes({ kind: "break", rosterBreakMinutes: 60, usedBreakMinutes: 45, settings: DEFAULT_BREAK_SETTINGS })
    ).toBe(15);
    expect(
      breakAllowanceMinutes({ kind: "break", rosterBreakMinutes: 30, usedBreakMinutes: 40, settings: DEFAULT_BREAK_SETTINGS })
    ).toBe(0);
  });

  it("falls back to the owner's default per break, and errands use their own default", () => {
    expect(
      breakAllowanceMinutes({ kind: "break", rosterBreakMinutes: 0, usedBreakMinutes: 90, settings: DEFAULT_BREAK_SETTINGS })
    ).toBe(15);
    expect(
      breakAllowanceMinutes({ kind: "errand", rosterBreakMinutes: 60, usedBreakMinutes: 0, settings: DEFAULT_BREAK_SETTINGS })
    ).toBe(45);
    expect(
      breakAllowanceMinutes({ kind: "delivery", rosterBreakMinutes: 60, usedBreakMinutes: 0, settings: DEFAULT_BREAK_SETTINGS })
    ).toBe(30);
  });
});

describe("parseBreakSettings", () => {
  it("accepts valid settings and rejects out-of-range values", () => {
    expect(
      parseBreakSettings({
        alertsMode: "overrun",
        breakAllowanceMinutes: "20",
        errandAllowanceMinutes: "60",
        deliveryAllowanceMinutes: "25",
        riderTripAlertsEnabled: false
      })
    ).toEqual({
      ok: true,
      value: {
        alertsMode: "overrun",
        breakAllowanceMinutes: 20,
        errandAllowanceMinutes: 60,
        deliveryAllowanceMinutes: 25,
        riderTripAlertsEnabled: false
      }
    });
    expect(
      parseBreakSettings({
        alertsMode: "all",
        breakAllowanceMinutes: "15",
        errandAllowanceMinutes: "45",
        deliveryAllowanceMinutes: "0",
        riderTripAlertsEnabled: true
      }).ok
    ).toBe(false);
    expect(
      parseBreakSettings({ alertsMode: "loud", breakAllowanceMinutes: "20", errandAllowanceMinutes: "60", deliveryAllowanceMinutes: "30", riderTripAlertsEnabled: true }).ok
    ).toBe(false);
    expect(
      parseBreakSettings({ alertsMode: "all", breakAllowanceMinutes: "2", errandAllowanceMinutes: "60", deliveryAllowanceMinutes: "30", riderTripAlertsEnabled: true }).ok
    ).toBe(false);
    expect(
      parseBreakSettings({ alertsMode: "all", breakAllowanceMinutes: "15", errandAllowanceMinutes: "1e3", deliveryAllowanceMinutes: "30", riderTripAlertsEnabled: true }).ok
    ).toBe(false);
  });
});

describe("over-time", () => {
  const open = { allowance_minutes: 15, started_at: at("10:00"), ended_at: null, overrun_alerted_at: null };

  it("counts minutes past the allowance", () => {
    expect(overrunMinutes(open, at("10:14"))).toBe(0);
    expect(overrunMinutes(open, at("10:25"))).toBe(10);
  });

  it("alerts only past the grace, once, and never for ended breaks", () => {
    expect(findOverruns([open], at("10:20"))).toHaveLength(0);
    expect(findOverruns([open], at("10:21"))).toHaveLength(1);
    expect(findOverruns([{ ...open, overrun_alerted_at: at("10:21") }], at("10:40"))).toHaveLength(0);
    expect(findOverruns([{ ...open, ended_at: at("10:30") }], at("10:40"))).toHaveLength(0);
  });
});

describe("breakMinutesBySession", () => {
  it("totals breaks and errands per session, counting an open one up to now", () => {
    const totals = breakMinutesBySession(
      [
        { session_id: "s1", kind: "break", started_at: at("10:00"), ended_at: at("10:15") },
        { session_id: "s1", kind: "errand", started_at: at("11:00"), ended_at: null },
        { session_id: "s2", kind: "break", started_at: at("12:00"), ended_at: at("12:30") },
        { session_id: "s2", kind: "delivery", started_at: at("13:00"), ended_at: at("13:25") }
      ],
      at("11:20")
    );
    expect(totals.get("s1")).toEqual({ break: 15, errand: 20, delivery: 0 });
    expect(totals.get("s2")).toEqual({ break: 30, errand: 0, delivery: 25 });
  });
});

describe("group messages", () => {
  it("says who is still at the cafe, or that no one is", () => {
    expect(
      breakStartMessage({
        restaurantName: "Chai Xpress",
        staffName: "Ali",
        kind: "break",
        reason: null,
        time: "3:10 PM",
        allowanceMinutes: 15,
        stillOnShift: ["Sara", "Omar", "Ravi"]
      })
    ).toBe("☕ Chai Xpress: Ali on break at 3:10 PM (15 min) · still on shift: Sara, Omar & Ravi");
    expect(
      breakStartMessage({
        restaurantName: "Chai Xpress",
        staffName: "Ali",
        kind: "errand",
        reason: "Buying supplies",
        time: "3:10 PM",
        allowanceMinutes: 45,
        stillOnShift: []
      })
    ).toBe("🛍️ Chai Xpress: Ali out on an errand (Buying supplies) at 3:10 PM (45 min) · ⚠️ no one else at the cafe");
  });

  it("posts a staff delivery trip and its return", () => {
    expect(
      breakStartMessage({
        restaurantName: "Chai Xpress",
        staffName: "Ali",
        kind: "delivery",
        reason: "Al Nahda",
        time: "3:10 PM",
        allowanceMinutes: 30,
        stillOnShift: ["Sara"]
      })
    ).toBe("🛵 Chai Xpress: Ali out for delivery (Al Nahda) at 3:10 PM (30 min) · still on shift: Sara");
    expect(
      breakEndMessage({ restaurantName: "Chai Xpress", staffName: "Ali", kind: "delivery", time: "3:32 PM", minutes: 22, overMinutes: 0 })
    ).toBe("↩️ Chai Xpress: Ali back from delivery at 3:32 PM (22 min)");
  });

  it("mentions over-time on return only past the grace", () => {
    const base = { restaurantName: "Chai Xpress", staffName: "Ali", kind: "break" as const, time: "3:24 PM" };
    expect(breakEndMessage({ ...base, minutes: 14, overMinutes: 0 })).toBe("↩️ Chai Xpress: Ali back from break at 3:24 PM (14 min)");
    expect(breakEndMessage({ ...base, minutes: 19, overMinutes: 4 })).toBe("↩️ Chai Xpress: Ali back from break at 3:24 PM (19 min)");
    expect(breakEndMessage({ ...base, minutes: 30, overMinutes: 15 })).toBe(
      "↩️ Chai Xpress: Ali back from break at 3:24 PM (30 min) · 15 min over"
    );
  });

  it("lists everyone running over in one alert", () => {
    expect(
      breakOverrunMessage({
        restaurantName: "Chai Xpress",
        people: [
          { name: "Ali", kind: "break", reason: null, startedAt: "3:10 PM", minutes: 25, allowanceMinutes: 15 },
          { name: "Sara", kind: "errand", reason: "Bank / cash deposit", startedAt: "2:30 PM", minutes: 65, allowanceMinutes: 45 }
        ]
      })
    ).toBe(
      "⏰ Chai Xpress: break running over\n• Ali: on break since 3:10 PM, 25 min (allowed 15)\n• Sara: out on an errand (Bank / cash deposit) since 2:30 PM, 65 min (allowed 45)"
    );
  });

  it("describes rider trips", () => {
    const base = { restaurantName: "Chai Xpress", staffName: "Ali", orderRef: "#A1B2C3", time: "4:05 PM" };
    expect(riderTripMessage({ ...base, action: "picked_up", area: "Al Nahda" })).toBe(
      "🛵 Chai Xpress: Ali out with order #A1B2C3 (Al Nahda) at 4:05 PM"
    );
    expect(riderTripMessage({ ...base, action: "delivered", area: null })).toBe(
      "✅ Chai Xpress: Ali delivered order #A1B2C3 at 4:05 PM, heading back"
    );
    expect(riderTripMessage({ ...base, action: "failed", area: null })).toBe(
      "❌ Chai Xpress: Ali couldn't deliver order #A1B2C3 (4:05 PM), heading back"
    );
  });
});
