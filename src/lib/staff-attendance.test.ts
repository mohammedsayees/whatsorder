import { describe, expect, it } from "vitest";
import {
  autoClockOutMessage,
  findAutoClockOuts,
  parseAutoClockOutHours,
  selfReportedClockOutMessage,
  isOverlongSession,
  overlapMessage,
  blockedClockMessage,
  classifyLocation,
  clockLocationDecision,
  clockRequestAlert,
  dayAttendance,
  fromLocalInputValue,
  isoToLocal,
  localToIso,
  autoMissedClockOutMessage,
  findMissedClockOuts,
  missedClockOutMessage,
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

describe("clockLocationDecision", () => {
  const base = { mode: "require" as const, radiusM: 100 };

  it("flag mode allows everything", () => {
    expect(clockLocationDecision({ ...base, mode: "flag", status: "unavailable", distanceM: null, accuracyM: null })).toEqual({
      allowed: true
    });
  });

  it("require mode allows the cafe (or no cafe set) and blocks no location or outside", () => {
    expect(clockLocationDecision({ ...base, status: "inside", distanceM: 40, accuracyM: 20 }).allowed).toBe(true);
    expect(clockLocationDecision({ ...base, status: "not_configured", distanceM: null, accuracyM: null }).allowed).toBe(true);
    expect(clockLocationDecision({ ...base, status: "unavailable", distanceM: null, accuracyM: null })).toEqual({
      allowed: false,
      reason: "no_location"
    });
    expect(clockLocationDecision({ ...base, status: "outside", distanceM: 400, accuracyM: 30 })).toEqual({
      allowed: false,
      reason: "outside"
    });
  });

  it("gives an imprecise fix the benefit of the doubt only if it could be at the cafe", () => {
    expect(clockLocationDecision({ ...base, status: "low_accuracy", distanceM: 250, accuracyM: 200 }).allowed).toBe(true);
    expect(clockLocationDecision({ ...base, status: "low_accuracy", distanceM: 900, accuracyM: 300 })).toEqual({
      allowed: false,
      reason: "unclear"
    });
    expect(clockLocationDecision({ ...base, status: "low_accuracy", distanceM: 1500, accuracyM: 2000 })).toEqual({
      allowed: false,
      reason: "unclear"
    });
  });
});

describe("clock messages", () => {
  it("tells staff why the punch was refused and how to fix it", () => {
    expect(blockedClockMessage({ reason: "outside", intent: "in", distanceM: 2140, locationError: null })).toBe(
      "You're about 2.1 km from the cafe. You can only clock in at the cafe."
    );
    expect(blockedClockMessage({ reason: "no_location", intent: "out", distanceM: null, locationError: "denied" })).toContain(
      "open it in Chrome or Safari"
    );
    expect(blockedClockMessage({ reason: "no_location", intent: "in", distanceM: null, locationError: "timeout" })).toContain(
      "didn't share a location in time"
    );
  });

  it("alerts the owner with where the phone was", () => {
    expect(
      clockRequestAlert({
        staffName: "Ali",
        restaurantName: "Chai Xpress",
        intent: "in",
        time: "9:02 AM",
        status: "unavailable",
        distanceM: null,
        note: null
      })
    ).toBe("🕒 Chai Xpress: Ali asked to be clocked in at 9:02 AM (location not shared). Approve or reject in Staff → Attendance.");
  });
});

describe("missedClockOutMessage", () => {
  it("names the person, the day and who clocked them out", () => {
    expect(
      missedClockOutMessage({
        staffName: "Shahul",
        restaurantName: "Chai Xpress",
        day: "7 Dec",
        clockIn: "4:02 PM",
        clockOut: "4:00 AM",
        by: "A manager"
      })
    ).toBe(
      "⏰ Chai Xpress: Shahul forgot to clock out (7 Dec, in at 4:02 PM).\nA manager clocked them out at 4:00 AM.\nShahul, please clock out on your staff page before you leave."
    );
  });
});

describe("findMissedClockOuts", () => {
  const dubai = "+04:00";
  // Firoz, 4pm–4am shift on 13 Dec; clocked in 4:05 pm Dubai.
  const session = {
    id: "s1",
    staff_id: "firoz",
    work_date: "2026-12-13",
    clock_in_at: "2026-12-13T12:05:00.000Z",
    clock_out_at: null
  };
  const shift = { staff_id: "firoz", work_date: "2026-12-13", entry_kind: "shift" as const, start_time: "16:00:00", end_time: "04:00:00" };

  it("waits until an hour after an overnight shift ends", () => {
    const at = (nowIso: string) => findMissedClockOuts({ sessions: [session], entries: [shift], nowIso, utcOffset: dubai });
    // 4:59 am Dubai: not yet.
    expect(at("2026-12-14T00:59:00.000Z")).toEqual([]);
    // 5:00 am Dubai: due, with the shift end.
    expect(at("2026-12-14T01:00:00.000Z")).toEqual([
      {
        session: { id: "s1", staff_id: "firoz", work_date: "2026-12-13", clock_in_at: session.clock_in_at },
        shiftEndIso: "2026-12-14T00:00:00.000Z"
      }
    ]);
  });

  it("uses 14 hours after clock-in when not rostered, and skips closed or old sessions", () => {
    const find = (nowIso: string, sessions = [session]) =>
      findMissedClockOuts({ sessions, entries: [], nowIso, utcOffset: dubai });
    expect(find("2026-12-14T02:04:00.000Z")).toEqual([]);
    expect(find("2026-12-14T02:05:00.000Z")[0]?.shiftEndIso).toBeNull();
    expect(find("2026-12-14T02:05:00.000Z", [{ ...session, clock_out_at: "2026-12-14T00:00:00.000Z" } as never])).toEqual([]);
    // More than 36 hours since clock-in: left to managers.
    expect(find("2026-12-15T01:00:00.000Z")).toEqual([]);
  });

  it("ignores other people's shifts and a later shift of their own", () => {
    const missed = findMissedClockOuts({
      sessions: [session],
      entries: [
        { ...shift, staff_id: "other", end_time: "18:00:00" },
        { ...shift, start_time: "11:00:00", end_time: "15:00:00" }
      ],
      nowIso: "2026-12-14T01:00:00.000Z",
      utcOffset: dubai
    });
    // The 11–3 shift ended before they clocked in, so it falls back to 14 hours: not due yet.
    expect(missed).toEqual([]);
  });
});

describe("autoMissedClockOutMessage", () => {
  it("mentions the shift end when rostered", () => {
    expect(
      autoMissedClockOutMessage({ restaurantName: "Chai Xpress", staffName: "Firoz", clockIn: "4:05 PM", shiftEnd: "4:00 AM" })
    ).toBe(
      "⏰ Chai Xpress: Firoz hasn't clocked out (in at 4:05 PM, shift ended 4:00 AM).\nFiroz, if you've left, open your staff page, tap Clock out and choose \"I left earlier\". Managers can fix the time on the Attendance page."
    );
    expect(
      autoMissedClockOutMessage({ restaurantName: "Chai Xpress", staffName: "Firoz", clockIn: "4:05 PM", shiftEnd: null })
    ).toContain("(in at 4:05 PM).");
  });
});

describe("forgotten clock-outs", () => {
  it("flags finished sessions longer than the stale cut-off", () => {
    expect(isOverlongSession({ clock_in_at: "2026-12-14T07:03:00Z", clock_out_at: "2026-12-16T08:40:00Z" })).toBe(true);
    expect(isOverlongSession({ clock_in_at: "2026-12-14T07:00:00Z", clock_out_at: "2026-12-14T19:00:00Z" })).toBe(false);
    expect(isOverlongSession({ clock_in_at: "2026-12-14T07:00:00Z", clock_out_at: null })).toBe(false);
  });

  it("names the clashing shift in the overlap message", () => {
    const fmt = (iso: string) => iso.slice(0, 16);
    expect(
      overlapMessage({ work_date: "2026-12-14", clock_in_at: "2026-12-14T07:03", clock_out_at: "2026-12-16T08:40" }, fmt)
    ).toBe("This overlaps their 14 Dec shift (2026-12-14T07:03 to 2026-12-16T08:40). Fix that shift first: open 14 Dec and use Fix.");
    expect(overlapMessage({ work_date: "2026-12-14", clock_in_at: "2026-12-14T07:03", clock_out_at: null }, fmt)).toContain(
      "still clocked in"
    );
  });
});

describe("selfReportedClockOutMessage", () => {
  it("names the shift and the time they say they left", () => {
    expect(
      selfReportedClockOutMessage({ restaurantName: "Chai Xpress", staffName: "Sahil", day: "14 Dec", clockIn: "11:03 AM", leftAt: "11:00 PM (14 Dec)" })
    ).toBe(
      "⏰ Chai Xpress: Sahil forgot to clock out (14 Dec, in at 11:03 AM).\nThey entered that they left at 11:00 PM (14 Dec). Check it on the Attendance page and use Fix if it's wrong."
    );
  });
});

describe("findAutoClockOuts", () => {
  const dubai = "+04:00";
  // Hannan, 4pm–4am shift on 15 Dec (ends 16 Dec 00:00Z); clocked in 5:07 pm Dubai.
  const open = { id: "s1", staff_id: "hannan", work_date: "2026-12-15", clock_in_at: "2026-12-15T13:07:00.000Z", clock_out_at: null };
  const night = { staff_id: "hannan", work_date: "2026-12-15", entry_kind: "shift" as const, start_time: "16:00:00", end_time: "04:00:00" };
  const find = (nowIso: string, extra: Array<typeof night> = [], hours: number | null = 6) =>
    findAutoClockOuts({ sessions: [open], entries: [night, ...extra], nowIso, utcOffset: dubai, hours });

  it("waits the set hours after the rostered end, then closes at the shift end", () => {
    // 7:17 am Dubai: 3.3h after the 4 am end. Still a real late night: left alone.
    expect(find("2026-12-16T03:17:00.000Z")).toEqual([]);
    // 10:00 am Dubai: 6h after.
    expect(find("2026-12-16T06:00:00.000Z")).toEqual([
      {
        session: { id: "s1", staff_id: "hannan", work_date: "2026-12-15", clock_in_at: open.clock_in_at },
        clockOutAt: "2026-12-16T00:00:00.000Z"
      }
    ]);
  });

  it("closes as soon as their next rostered shift starts, if that is sooner", () => {
    const early = { ...night, work_date: "2026-12-16", start_time: "08:00:00", end_time: "16:00:00" };
    // 8:30 am Dubai on 16 Dec: only 4.5h after the end, but the next shift has started.
    expect(find("2026-12-16T04:30:00.000Z", [early])).toHaveLength(1);
    expect(find("2026-12-16T03:30:00.000Z", [early])).toEqual([]);
  });

  it("is off with no hours, and never touches unrostered or closed shifts", () => {
    expect(find("2026-12-17T00:00:00.000Z", [], null)).toEqual([]);
    expect(
      findAutoClockOuts({ sessions: [open], entries: [], nowIso: "2026-12-17T00:00:00.000Z", utcOffset: dubai, hours: 6 })
    ).toEqual([]);
    expect(
      findAutoClockOuts({
        sessions: [{ ...open, clock_out_at: "2026-12-16T01:00:00.000Z" }],
        entries: [night],
        nowIso: "2026-12-17T00:00:00.000Z",
        utcOffset: dubai,
        hours: 6
      })
    ).toEqual([]);
  });
});

describe("parseAutoClockOutHours", () => {
  it("accepts 2–12 hours or off", () => {
    expect(parseAutoClockOutHours("6")).toEqual({ ok: true, value: 6 });
    expect(parseAutoClockOutHours("")).toEqual({ ok: true, value: null });
    expect(parseAutoClockOutHours("1").ok).toBe(false);
    expect(parseAutoClockOutHours("13").ok).toBe(false);
    expect(parseAutoClockOutHours("6.5").ok).toBe(false);
  });
});

describe("autoClockOutMessage", () => {
  it("says when they were clocked out and how to fix it", () => {
    expect(
      autoClockOutMessage({ restaurantName: "Chai Xpress", staffName: "Hannan", day: "15 Dec", clockIn: "5:07 PM", shiftEnd: "4:00 AM (16 Dec)", hours: 6 })
    ).toBe(
      "⏰ Chai Xpress: Hannan didn't clock out (15 Dec, in at 5:07 PM).\nClocked out automatically at 4:00 AM (16 Dec), the end of their rostered shift, after 6 hours. Use Fix on the Attendance page if they stayed later."
    );
  });
});
