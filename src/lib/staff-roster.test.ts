import { describe, expect, it } from "vitest";
import {
  addDays,
  buildRosterGroupMessage,
  buildRosterMessage,
  dayLines,
  formatClock,
  formatDuration,
  isoWeekday,
  mondayOf,
  parseClock,
  resolveWeekStart,
  shiftWorkedMinutes,
  shiftsOverlap,
  sortEntries,
  toClock,
  validateShift,
  weekDates,
  weekRangeLabel,
  weeklyMinutesByStaff,
  worksOn,
  type RosterEntry
} from "@/lib/staff-roster";

const entry = (overrides: Partial<RosterEntry>): RosterEntry => ({
  id: "e",
  staff_id: "s1",
  work_date: "2026-12-07",
  entry_kind: "shift",
  start_time: "07:00:00",
  end_time: "15:00:00",
  break_minutes: 0,
  template_id: null,
  note: null,
  ...overrides
});

describe("clock times", () => {
  it("parses and normalizes times", () => {
    expect(parseClock("07:30")).toBe(450);
    expect(parseClock("23:59:00")).toBe(1439);
    expect(parseClock("24:00")).toBeNull();
    expect(parseClock("7:30")).toBeNull();
    expect(toClock("15:00:00")).toBe("15:00");
  });

  it("formats readable times", () => {
    expect(formatClock("07:00:00")).toBe("7am");
    expect(formatClock("15:30")).toBe("3:30pm");
    expect(formatClock("00:00")).toBe("12am");
    expect(formatClock("12:00")).toBe("12pm");
    expect(formatDuration(450)).toBe("7h 30m");
    expect(formatDuration(480)).toBe("8h");
    expect(formatDuration(45)).toBe("45m");
  });
});

describe("shifts", () => {
  it("counts worked minutes, including past midnight", () => {
    expect(shiftWorkedMinutes("07:00", "15:00", 30)).toBe(450);
    expect(shiftWorkedMinutes("22:00", "02:00", 0)).toBe(240);
  });

  it("validates shift input", () => {
    expect(validateShift({ start: "07:00", end: "15:00", breakMinutes: "30" })).toEqual({
      ok: true,
      value: { start: "07:00", end: "15:00", breakMinutes: 30 }
    });
    expect(validateShift({ start: "", end: "15:00", breakMinutes: "" })).toMatchObject({ ok: false });
    expect(validateShift({ start: "09:00", end: "09:00", breakMinutes: "" })).toMatchObject({ ok: false });
    expect(validateShift({ start: "09:00", end: "10:00", breakMinutes: "60" })).toMatchObject({ ok: false });
    expect(validateShift({ start: "09:00", end: "17:00", breakMinutes: "1.5" })).toMatchObject({ ok: false });
  });

  it("detects overlapping shifts on the same day", () => {
    expect(shiftsOverlap({ start: "07:00", end: "11:00" }, { start: "17:00", end: "23:00" })).toBe(false);
    expect(shiftsOverlap({ start: "07:00", end: "11:00" }, { start: "11:00", end: "15:00" })).toBe(false);
    expect(shiftsOverlap({ start: "07:00", end: "12:00" }, { start: "11:00", end: "15:00" })).toBe(true);
    expect(shiftsOverlap({ start: "18:00", end: "02:00" }, { start: "23:00", end: "23:30" })).toBe(true);
  });
});

describe("weeks", () => {
  it("finds Mondays and weekdays", () => {
    expect(isoWeekday("2026-12-06")).toBe(7);
    expect(mondayOf("2026-12-06")).toBe("2026-11-30");
    expect(mondayOf("2026-12-07")).toBe("2026-12-07");
    expect(addDays("2026-12-28", 7)).toBe("2027-01-04");
    expect(weekDates("2026-12-28")).toHaveLength(7);
    expect(resolveWeekStart("2026-12-10", "2026-12-06")).toBe("2026-12-07");
    expect(resolveWeekStart("garbage", "2026-12-06")).toBe("2026-11-30");
  });

  it("labels weeks", () => {
    expect(weekRangeLabel("2026-12-07")).toBe("7–13 Dec");
    expect(weekRangeLabel("2026-12-28")).toBe("28 Dec – 3 Jan");
  });

  it("knows when someone is employed", () => {
    const member = { joining_date: "2026-12-08", leaving_date: "2026-12-10" };
    expect(worksOn(member, "2026-12-07")).toBe(false);
    expect(worksOn(member, "2026-12-08")).toBe(true);
    expect(worksOn(member, "2026-12-11")).toBe(false);
  });
});

describe("weekly totals and messages", () => {
  const entries = [
    entry({ id: "a", start_time: "17:00:00", end_time: "23:00:00" }),
    entry({ id: "b", start_time: "07:00:00", end_time: "11:00:00", note: "Delivery day" }),
    entry({ id: "c", work_date: "2026-12-08", entry_kind: "day_off", start_time: null, end_time: null }),
    entry({ id: "d", staff_id: "s2", break_minutes: 60 })
  ];

  it("sums worked minutes per person", () => {
    const totals = weeklyMinutesByStaff(entries);
    expect(totals.get("s1")).toBe(600);
    expect(totals.get("s2")).toBe(420);
  });

  it("sorts days off first, then shifts by start time", () => {
    expect(sortEntries(entries.filter((e) => e.staff_id === "s1")).map((e) => e.id)).toEqual(["b", "a", "c"]);
  });

  it("describes each day, including split shifts", () => {
    const lines = dayLines("2026-12-07", entries.filter((e) => e.staff_id === "s1"));
    expect(lines[0]).toEqual({ date: "2026-12-07", label: "Mon 7 Dec", text: "7am–11am & 5pm–11pm (Delivery day)" });
    expect(lines[1].text).toBe("Day off");
    expect(lines[2].text).toBe("Not scheduled");
  });

  it("builds the WhatsApp roster message", () => {
    const message = buildRosterMessage({
      staffName: "Ali Khan",
      restaurantName: "Chai Xpress",
      weekStart: "2026-12-07",
      entries: entries.filter((e) => e.staff_id === "s1"),
      updated: true
    });
    expect(message).toContain("Hi Ali, your updated duty roster at Chai Xpress for 7–13 Dec:");
    expect(message).toContain("Tue 8 Dec: Day off");
    expect(message).toContain("Sun 13 Dec: Not scheduled");
  });
});

describe("group roster message", () => {
  it("lists who works each day and skips people with nothing that day", () => {
    const aliEntries = [
      entry({ id: "a" }),
      entry({ id: "b", work_date: "2026-12-08", entry_kind: "day_off", start_time: null, end_time: null })
    ];
    const binaEntries = [entry({ id: "c", staff_id: "s2", start_time: "15:00:00", end_time: "23:00:00" })];
    const message = buildRosterGroupMessage({
      restaurantName: "Chai Xpress",
      weekStart: "2026-12-07",
      updated: true,
      people: [
        { name: "Ali Khan", entries: aliEntries },
        { name: "Bina Roy", entries: binaEntries }
      ]
    });
    expect(message).toContain("Updated duty roster at Chai Xpress for 7–13 Dec:");
    expect(message).toContain("*Mon 7 Dec*\nAli Khan: 7am–3pm\nBina Roy: 3pm–11pm");
    expect(message).toContain("*Tue 8 Dec*\nAli Khan: Day off\n");
    expect(message).toContain("*Sun 13 Dec*\nNo one scheduled");
  });
});

describe("leave in day lines", () => {
  it("shows leave instead of shifts", () => {
    const lines = dayLines("2026-12-07", [entry({})], new Map([["2026-12-07", "annual" as const]]));
    expect(lines[0].text).toBe("On leave (Annual leave)");
    expect(lines[1].text).toBe("Not scheduled");
  });
});
