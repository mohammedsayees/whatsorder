import { describe, expect, it } from "vitest";
import {
  findDueShiftReminders,
  isWithinReminderWindow,
  nextUpcomingShift,
  parseShiftReminderSettings,
  shiftReminderMessage
} from "./staff-shift-reminder";

const shift = (staff_id: string, work_date: string, start_time: string, end_time: string) => ({
  staff_id,
  work_date,
  entry_kind: "shift" as const,
  start_time,
  end_time
});

const all = () => true;

describe("findDueShiftReminders", () => {
  // 4:50 pm Dubai (UTC+4).
  const now = "2026-12-07T12:50:00.000Z";

  it("finds shifts starting within the window, not ones already started or further off", () => {
    const due = findDueShiftReminders({
      nowIso: now,
      minutes: 15,
      utcOffset: "+04:00",
      entries: [
        shift("ali", "2026-12-07", "17:00:00", "23:00:00"),
        shift("sara", "2026-12-07", "16:45:00", "23:00:00"),
        shift("omar", "2026-12-07", "17:30:00", "23:00:00"),
        { ...shift("day-off", "2026-12-07", "17:00:00", "23:00:00"), entry_kind: "day_off" as const }
      ],
      eligible: all
    });
    expect(due).toEqual([{ staffId: "ali", workDate: "2026-12-07", shiftStartIso: "2026-12-07T13:00:00.000Z" }]);
  });

  it("reminds before each part of a split shift", () => {
    const entries = [shift("ali", "2026-12-07", "07:00:00", "11:00:00"), shift("ali", "2026-12-07", "17:00:00", "23:00:00")];
    const morning = findDueShiftReminders({ nowIso: "2026-12-07T02:50:00.000Z", minutes: 15, utcOffset: "+04:00", entries, eligible: all });
    const evening = findDueShiftReminders({ nowIso: now, minutes: 15, utcOffset: "+04:00", entries, eligible: all });
    expect(morning.map((row) => row.shiftStartIso)).toEqual(["2026-12-07T03:00:00.000Z"]);
    expect(evening.map((row) => row.shiftStartIso)).toEqual(["2026-12-07T13:00:00.000Z"]);
  });

  it("reaches past midnight into tomorrow's early shifts", () => {
    // 11:55 pm Dubai on the 7th; shift at 00:05 on the 8th.
    const due = findDueShiftReminders({
      nowIso: "2026-12-07T19:55:00.000Z",
      minutes: 15,
      utcOffset: "+04:00",
      entries: [shift("ali", "2026-12-08", "00:05:00", "08:00:00")],
      eligible: all
    });
    expect(due).toEqual([{ staffId: "ali", workDate: "2026-12-08", shiftStartIso: "2026-12-07T20:05:00.000Z" }]);
  });

  it("skips people the caller says not to remind", () => {
    const due = findDueShiftReminders({
      nowIso: now,
      minutes: 15,
      utcOffset: "+04:00",
      entries: [shift("ali", "2026-12-07", "17:00:00", "23:00:00"), shift("sara", "2026-12-07", "17:00:00", "23:00:00")],
      eligible: (staffId) => staffId !== "sara"
    });
    expect(due.map((row) => row.staffId)).toEqual(["ali"]);
  });
});

describe("shift reminder settings and message", () => {
  it("validates the minutes", () => {
    expect(parseShiftReminderSettings({ enabled: true, minutes: "15" })).toEqual({ ok: true, value: { enabled: true, minutes: 15 } });
    expect(parseShiftReminderSettings({ enabled: true, minutes: "2" }).ok).toBe(false);
    expect(parseShiftReminderSettings({ enabled: true, minutes: "241" }).ok).toBe(false);
    expect(parseShiftReminderSettings({ enabled: false, minutes: "abc" }).ok).toBe(false);
  });

  it("writes a short personal reminder", () => {
    expect(
      shiftReminderMessage({ staffName: "Ali Khan", restaurantName: "Chai Xpress", shiftStart: "5:00 pm", minutesUntil: 15 })
    ).toBe(
      "⏰ Hi Ali, reminder: your shift at Chai Xpress starts at 5:00 pm (in 15 min). Remember to clock in on your staff page."
    );
  });
});

describe("next shift on the staff page", () => {
  const entries = [
    shift("ali", "2026-12-07", "07:00:00", "11:00:00"),
    shift("ali", "2026-12-07", "17:00:00", "23:00:00"),
    shift("ali", "2026-12-08", "07:00:00", "15:00:00"),
    { ...shift("ali", "2026-12-09", "07:00:00", "15:00:00"), entry_kind: "day_off" as const }
  ];

  it("picks the earliest shift that hasn't started", () => {
    // 4:50 pm Dubai on the 7th: the morning shift is over, the evening one is next.
    expect(nextUpcomingShift({ nowIso: "2026-12-07T12:50:00.000Z", utcOffset: "+04:00", entries })).toEqual({
      workDate: "2026-12-07",
      startIso: "2026-12-07T13:00:00.000Z"
    });
    // After the evening shift starts, tomorrow's is next.
    expect(nextUpcomingShift({ nowIso: "2026-12-07T13:30:00.000Z", utcOffset: "+04:00", entries })?.workDate).toBe(
      "2026-12-08"
    );
  });

  it("skips leave days and returns nothing when no shifts are left", () => {
    expect(
      nextUpcomingShift({
        nowIso: "2026-12-07T13:30:00.000Z",
        utcOffset: "+04:00",
        entries,
        leaveDates: new Set(["2026-12-08"])
      })
    ).toBeNull();
  });

  it("knows when a shift is inside the reminder window", () => {
    expect(isWithinReminderWindow("2026-12-07T13:00:00.000Z", "2026-12-07T12:50:00.000Z", 15)).toBe(true);
    expect(isWithinReminderWindow("2026-12-07T13:00:00.000Z", "2026-12-07T12:40:00.000Z", 15)).toBe(false);
    expect(isWithinReminderWindow("2026-12-07T13:00:00.000Z", "2026-12-07T13:00:00.000Z", 15)).toBe(false);
  });
});
