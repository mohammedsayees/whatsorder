import { describe, expect, it } from "vitest";
import {
  classifyLocation,
  dayAttendance,
  fromLocalInputValue,
  isoToLocal,
  localToIso,
  parseReportedPosition,
  sessionMinutes,
  summarizeDays,
  toLocalInputValue,
  type AttendanceSession
} from "@/lib/staff-attendance";

const DUBAI = "+04:00";
// A point in Dubai and points ~70 m and ~250 m east of it.
const cafe = { latitude: 25.2, longitude: 55.27, radiusM: 100 };
const near = { latitude: 25.2, longitude: 55.2707, accuracyM: 20 };
const staffRoom = { latitude: 25.2, longitude: 55.2725, accuracyM: 20 };

const session = (overrides: Partial<AttendanceSession>): AttendanceSession => ({
  id: "s",
  staff_id: "p1",
  work_date: "2026-12-07",
  clock_in_at: "2026-12-07T03:00:00.000Z",
  clock_out_at: "2026-12-07T11:00:00.000Z",
  in_source: "staff_link",
  out_source: "staff_link",
  in_location_status: "inside",
  in_distance_m: 10,
  out_location_status: "inside",
  out_distance_m: 10,
  ...overrides
});

const morning = { entry_kind: "shift" as const, start_time: "07:00:00", end_time: "15:00:00", break_minutes: 30 };

describe("reported positions", () => {
  it("accepts valid positions only", () => {
    expect(parseReportedPosition({ latitude: "25.2", longitude: "55.27", accuracy: "18.5" })).toEqual({
      latitude: 25.2,
      longitude: 55.27,
      accuracyM: 18.5
    });
    expect(parseReportedPosition({ latitude: "", longitude: "55.27", accuracy: "" })).toBeNull();
    expect(parseReportedPosition({ latitude: "95", longitude: "55.27", accuracy: "" })).toBeNull();
    expect(parseReportedPosition({ latitude: "25", longitude: "x", accuracy: "" })).toBeNull();
  });
});

describe("classifyLocation", () => {
  it("accepts punches within the radius", () => {
    expect(classifyLocation(cafe, near)).toEqual({ status: "inside", distanceM: 70 });
  });

  it("flags the staff room 250 m away as outside", () => {
    expect(classifyLocation(cafe, staffRoom)).toMatchObject({ status: "outside" });
  });

  it("calls imprecise fixes outside the radius unclear, not outside", () => {
    expect(classifyLocation(cafe, { ...staffRoom, accuracyM: 400 })).toMatchObject({ status: "low_accuracy" });
  });

  it("handles missing location and an unset cafe", () => {
    expect(classifyLocation(cafe, null)).toEqual({ status: "unavailable", distanceM: null });
    expect(classifyLocation(null, near)).toEqual({ status: "not_configured", distanceM: null });
  });
});

describe("local time conversion", () => {
  it("converts restaurant local times to instants and back", () => {
    expect(localToIso("2026-12-07", "07:00", DUBAI)).toBe("2026-12-07T03:00:00.000Z");
    expect(localToIso("2026-12-07", "02:00", DUBAI)).toBe("2026-12-06T22:00:00.000Z");
    expect(localToIso("2026-12-07", "07:00", "+05:30")).toBe("2026-12-07T01:30:00.000Z");
    expect(isoToLocal("2026-12-06T22:00:00.000Z", DUBAI)).toEqual({ date: "2026-12-07", clock: "02:00" });
    expect(toLocalInputValue("2026-12-07T03:05:00.000Z", DUBAI)).toBe("2026-12-07T07:05");
    expect(fromLocalInputValue("2026-12-07T07:05", DUBAI)).toBe("2026-12-07T03:05:00.000Z");
    expect(fromLocalInputValue("yesterday", DUBAI)).toBeNull();
  });
});

describe("sessionMinutes", () => {
  it("counts open sessions up to now but not forgotten ones", () => {
    expect(sessionMinutes(session({}), "2026-12-07T20:00:00.000Z")).toBe(480);
    expect(sessionMinutes(session({ clock_out_at: null }), "2026-12-07T05:00:00.000Z")).toBe(120);
    expect(sessionMinutes(session({ clock_out_at: null }), "2026-12-08T05:00:00.000Z")).toBe(0);
  });
});

describe("dayAttendance", () => {
  const base = { date: "2026-12-07", utcOffset: DUBAI, nowIso: "2026-12-07T14:00:00.000Z" };

  it("is present with no lateness inside the grace period", () => {
    const day = dayAttendance({
      ...base,
      entries: [morning],
      sessions: [session({ clock_in_at: "2026-12-07T03:04:00.000Z" })]
    });
    expect(day).toMatchObject({ status: "present", lateMinutes: 0, earlyLeaveMinutes: 0, rosteredMinutes: 450 });
  });

  it("measures late arrival and early leave", () => {
    const day = dayAttendance({
      ...base,
      entries: [morning],
      sessions: [session({ clock_in_at: "2026-12-07T03:20:00.000Z", clock_out_at: "2026-12-07T10:30:00.000Z" })]
    });
    expect(day).toMatchObject({ lateMinutes: 20, earlyLeaveMinutes: 30, workedMinutes: 430 });
  });

  it("uses the first and last shift of a split day", () => {
    const day = dayAttendance({
      ...base,
      entries: [
        { entry_kind: "shift", start_time: "17:00:00", end_time: "23:00:00", break_minutes: 0 },
        { entry_kind: "shift", start_time: "07:00:00", end_time: "11:00:00", break_minutes: 0 }
      ],
      nowIso: "2026-12-08T00:00:00.000Z",
      sessions: [
        session({ id: "a", clock_in_at: "2026-12-07T03:00:00.000Z", clock_out_at: "2026-12-07T07:00:00.000Z" }),
        session({ id: "b", clock_in_at: "2026-12-07T13:00:00.000Z", clock_out_at: "2026-12-07T19:00:00.000Z" })
      ]
    });
    expect(day).toMatchObject({ status: "present", lateMinutes: 0, earlyLeaveMinutes: 0, workedMinutes: 600 });
  });

  it("handles overnight shifts", () => {
    const day = dayAttendance({
      ...base,
      entries: [{ entry_kind: "shift", start_time: "22:00:00", end_time: "02:00:00", break_minutes: 0 }],
      nowIso: "2026-12-08T00:00:00.000Z",
      sessions: [session({ clock_in_at: "2026-12-07T18:00:00.000Z", clock_out_at: "2026-12-07T22:00:00.000Z" })]
    });
    expect(day).toMatchObject({ status: "present", lateMinutes: 0, earlyLeaveMinutes: 0, rosteredMinutes: 240 });
  });

  it("is upcoming before the shift and absent after it starts", () => {
    expect(
      dayAttendance({ ...base, entries: [morning], sessions: [], nowIso: "2026-12-07T02:00:00.000Z" }).status
    ).toBe("upcoming");
    expect(dayAttendance({ ...base, entries: [morning], sessions: [] }).status).toBe("absent");
  });

  it("recognises days off, working now, unrostered work and forgotten clock-outs", () => {
    expect(
      dayAttendance({ ...base, entries: [{ entry_kind: "day_off", start_time: null, end_time: null, break_minutes: 0 }], sessions: [] })
        .status
    ).toBe("day_off");
    expect(
      dayAttendance({ ...base, entries: [morning], sessions: [session({ clock_out_at: null })], nowIso: "2026-12-07T06:00:00.000Z" })
        .status
    ).toBe("working");
    expect(dayAttendance({ ...base, entries: [], sessions: [session({})] }).status).toBe("not_rostered");
    const forgotten = dayAttendance({
      ...base,
      entries: [morning],
      sessions: [session({ clock_out_at: null })],
      nowIso: "2026-12-08T06:00:00.000Z"
    });
    expect(forgotten).toMatchObject({ status: "present", missingClockOut: true, workedMinutes: 0 });
  });

  it("counts flagged punches and summarises days", () => {
    const flagged = dayAttendance({
      ...base,
      entries: [morning],
      sessions: [session({ in_location_status: "outside", out_location_status: "unavailable" })]
    });
    expect(flagged.flaggedPunches).toBe(2);
    const summary = summarizeDays([
      flagged,
      dayAttendance({ ...base, entries: [morning], sessions: [] }),
      dayAttendance({
        ...base,
        entries: [morning],
        sessions: [session({ clock_in_at: "2026-12-07T03:30:00.000Z" })]
      })
    ]);
    expect(summary).toMatchObject({ daysWorked: 2, absences: 1, lateDays: 1, lateMinutes: 30, flaggedPunches: 2 });
  });
});

describe("leave in attendance", () => {
  it("shows approved leave instead of absent, and counts leave days", () => {
    const day = dayAttendance({
      date: "2026-12-07",
      utcOffset: DUBAI,
      nowIso: "2026-12-07T14:00:00.000Z",
      entries: [morning],
      sessions: [],
      leaveType: "sick"
    });
    expect(day.status).toBe("on_leave");
    expect(summarizeDays([day])).toMatchObject({ absences: 0, leaveDays: 1 });
  });
});
