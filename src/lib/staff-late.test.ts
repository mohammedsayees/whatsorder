import { describe, expect, it } from "vitest";
import {
  DEFAULT_LATE_RULES,
  countLateArrivals,
  describeDeductionRule,
  findNoShows,
  firstShiftStartIso,
  hasAlertTargets,
  lateMinutesAt,
  latePenaltyDays,
  lateWarningText,
  noShowAlertMessage,
  parseLateRules
} from "@/lib/staff-late";

const shift = (work_date: string, start_time: string, end_time: string) => ({
  work_date,
  entry_kind: "shift" as const,
  start_time,
  end_time
});

describe("late at clock-in", () => {
  it("compares with the first shift of the local day (Dubai, +04:00)", () => {
    const start = firstShiftStartIso(
      "2026-12-07",
      [shift("2026-12-07", "17:00", "23:00"), shift("2026-12-07", "09:00", "12:00"), { entry_kind: "day_off", start_time: null, end_time: null }],
      "+04:00"
    );
    expect(start).toBe("2026-12-07T05:00:00.000Z");
    expect(firstShiftStartIso("2026-12-07", [], "+04:00")).toBeNull();
  });

  it("counts whole minutes late, never negative", () => {
    // Shift 5:00 pm Dubai = 13:00Z; arrived 5:15 pm.
    expect(lateMinutesAt("2026-12-07T13:00:00.000Z", "2026-12-07T13:15:40.000Z")).toBe(15);
    expect(lateMinutesAt("2026-12-07T13:00:00.000Z", "2026-12-07T12:50:00.000Z")).toBe(0);
  });

  it("warns the staff member, mentioning the deduction only when it applies", () => {
    expect(lateWarningText({ lateMinutes: 15, shiftStart: "5:00 PM", rules: DEFAULT_LATE_RULES })).toBe(
      "You're 15 minutes late. Your shift started at 5:00 PM."
    );
    const on = { ...DEFAULT_LATE_RULES, deductionEnabled: true };
    expect(lateWarningText({ lateMinutes: 16, shiftStart: "5:00 PM", rules: on })).toContain("pay deduction");
    expect(lateWarningText({ lateMinutes: 15, shiftStart: "5:00 PM", rules: on })).not.toContain("pay deduction");
  });
});

describe("monthly deduction rule", () => {
  const rules = { ...DEFAULT_LATE_RULES, deductionEnabled: true };

  it("deducts half a day per 3 late arrivals, or once when not repeating", () => {
    expect(latePenaltyDays(2, rules)).toBe(0);
    expect(latePenaltyDays(3, rules)).toBe(0.5);
    expect(latePenaltyDays(7, rules)).toBe(1);
    expect(latePenaltyDays(7, { ...rules, deductionRepeats: false })).toBe(0.5);
    expect(latePenaltyDays(9, { ...rules, deductionEnabled: false })).toBe(0);
    expect(describeDeductionRule(rules)).toBe(
      "half a day's pay when someone is more than 15 minutes late 3 times in a month, and again for every further 3"
    );
  });

  it("counts only the first clock-in of each day, more than the threshold late", () => {
    const entries = [
      shift("2026-11-02", "17:00", "23:00"),
      shift("2026-11-03", "17:00", "23:00"),
      shift("2026-11-04", "17:00", "23:00"),
      shift("2026-11-05", "17:00", "23:00")
    ];
    const sessions = [
      { work_date: "2026-11-02", clock_in_at: "2026-11-02T13:20:00Z" }, // 20 min late
      { work_date: "2026-11-03", clock_in_at: "2026-11-03T13:15:00Z" }, // exactly 15: not counted
      { work_date: "2026-11-04", clock_in_at: "2026-11-04T12:58:00Z" }, // on time...
      { work_date: "2026-11-04", clock_in_at: "2026-11-04T16:30:00Z" }, // ...back from a break
      { work_date: "2026-11-06", clock_in_at: "2026-11-06T14:00:00Z" }, // not rostered
      { work_date: "2026-10-31", clock_in_at: "2026-10-31T14:00:00Z" } // other month
    ];
    expect(
      countLateArrivals({ entries, sessions, utcOffset: "+04:00", afterMinutes: 15, from: "2026-11-01", to: "2026-11-30" })
    ).toBe(1);
  });
});

describe("parseLateRules", () => {
  const base = {
    phones: ["050 123 4567", "", "0501234567"],
    groupJid: "",
    groupName: "",
    noShowEnabled: true,
    noShowMinutes: "15",
    alertMinutes: "5",
    deductionEnabled: true,
    deductionAfterMinutes: "15",
    deductionCount: "3",
    deductionDays: "0.5",
    deductionRepeats: true
  };
  const normalize = (value: string) => {
    const digits = value.replace(/\D/g, "");
    return digits.startsWith("05") ? `971${digits.slice(1)}` : digits;
  };

  it("normalises and de-duplicates numbers", () => {
    expect(parseLateRules(base, normalize)).toEqual({
      ok: true,
      value: { ...DEFAULT_LATE_RULES, alertPhones: ["971501234567"], deductionEnabled: true }
    });
  });

  it("rejects bad values", () => {
    expect(parseLateRules({ ...base, phones: ["12"] }, normalize).ok).toBe(false);
    expect(parseLateRules({ ...base, phones: ["0501111111", "0502222222", "0503333333", "0504444444"] }, normalize).ok).toBe(false);
    expect(parseLateRules({ ...base, deductionAfterMinutes: "3" }, normalize).ok).toBe(false);
    expect(parseLateRules({ ...base, deductionCount: "0" }, normalize).ok).toBe(false);
    expect(parseLateRules({ ...base, deductionDays: "0.3" }, normalize).ok).toBe(false);
    expect(parseLateRules({ ...base, noShowMinutes: "2" }, normalize).ok).toBe(false);
    expect(parseLateRules({ ...base, groupJid: "971501234567@s.whatsapp.net" }, normalize).ok).toBe(false);
  });

  it("keeps a chosen WhatsApp group as an alert target", () => {
    const parsed = parseLateRules(
      { ...base, phones: [], groupJid: "120363012345678901@g.us", groupName: " Staff ", noShowEnabled: false, noShowMinutes: "30" },
      normalize
    );
    expect(parsed).toMatchObject({
      ok: true,
      value: { alertPhones: [], alertGroupJid: "120363012345678901@g.us", alertGroupName: "Staff", noShowEnabled: false, noShowMinutes: 30 }
    });
    if (parsed.ok) expect(hasAlertTargets(parsed.value)).toBe(true);
    expect(hasAlertTargets(DEFAULT_LATE_RULES)).toBe(false);
  });
});

describe("no-show alerts", () => {
  const entries = [
    { staff_id: "a", ...shift("2026-12-07", "17:00", "23:00") },
    { staff_id: "b", ...shift("2026-12-07", "17:00", "23:00") },
    { staff_id: "c", ...shift("2026-12-07", "18:00", "23:00") },
    { staff_id: "d", ...shift("2026-12-07", "09:00", "12:00") }
  ];
  const run = (nowIso: string, clockedIn: string[] = []) =>
    findNoShows({
      date: "2026-12-07",
      nowIso,
      utcOffset: "+04:00",
      minutes: 15,
      staffIds: ["a", "b", "c", "d", "e"],
      entries,
      clockedInStaffIds: new Set(clockedIn)
    });

  it("flags rostered staff not clocked in 15 minutes after the shift starts, until it ends", () => {
    // 5:14 pm Dubai: too early.
    expect(run("2026-12-07T13:14:00Z")).toEqual([]);
    // 5:15 pm Dubai: a and b are due; b clocked in. d's morning shift is over; e isn't rostered.
    expect(run("2026-12-07T13:15:00Z", ["b"])).toEqual([{ staffId: "a", shiftStartIso: "2026-12-07T13:00:00.000Z" }]);
    expect(run("2026-12-07T14:20:00Z", ["b"]).map((row) => row.staffId)).toEqual(["a", "c"]);
  });

  it("writes one line per person, or a list", () => {
    expect(
      noShowAlertMessage({ restaurantName: "Chai Xpress", people: [{ name: "Ali", shiftStart: "5:00 PM", minutesAgo: 15 }] })
    ).toBe("🚫 Chai Xpress: Ali hasn't clocked in. Shift started 5:00 PM (15 min ago).");
    expect(
      noShowAlertMessage({
        restaurantName: "Chai Xpress",
        people: [
          { name: "Ali", shiftStart: "5:00 PM", minutesAgo: 20 },
          { name: "Sara", shiftStart: "5:00 PM", minutesAgo: 20 }
        ]
      })
    ).toBe("🚫 Chai Xpress: not clocked in yet\n• Ali (shift started 5:00 PM)\n• Sara (shift started 5:00 PM)");
  });
});
