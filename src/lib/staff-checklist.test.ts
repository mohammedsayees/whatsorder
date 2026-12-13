import { describe, expect, it } from "vitest";
import {
  TICK_BURST_MIN_TICKS,
  tickedAllAtOnce,
  dutiesRows,
  exampleChecklistName,
  CHECKLIST_ITEMS_MAX,
  checklistMissedAlertMessage,
  checklistOutcome,
  checklistView,
  checklistsForShift,
  countsForShift,
  missedCount,
  openingDueAt,
  openingOverdueMessage,
  parseOpeningDeadline,
  parseChecklistItems,
  parseChecklistName,
  planItemChanges,
  runSummary,
  absentNote,
  coverTakenMessage,
  ownerAbsence,
  ownerMissingAlertMessage,
  planChecklists,
  type Checklist,
  type ChecklistDay,
  type OwnerDay
} from "@/lib/staff-checklist";

/** Ticked duties, each ticked at the given minute past 7:00 UTC. */
const ticked = (entries: Record<string, number> | string[]) =>
  new Map(
    (Array.isArray(entries) ? entries.map((id) => [id, 0] as const) : Object.entries(entries)).map(([id, minute]) => [
      id,
      `2026-12-07T07:${String(minute).padStart(2, "0")}:00.000Z`
    ])
  );

const closing: Checklist = {
  id: "c1",
  name: "Closing",
  moment: "clock_out",
  shift_template_id: null,
  active: true,
  items: [
    { id: "i2", label: "Floor mopped", sort_order: 1 },
    { id: "i1", label: "Gas valve off", sort_order: 0 },
    { id: "i3", label: "Rubbish out", sort_order: 2 }
  ]
};

describe("parseChecklistItems", () => {
  it("takes one duty per line, dropping list markers, blanks and repeats", () => {
    const parsed = parseChecklistItems("- Gas valve off\r\n\n1. Floor   mopped\n[ ] Rubbish out\n• gas valve OFF\n  ");
    expect(parsed).toEqual({ ok: true, value: ["Gas valve off", "Floor mopped", "Rubbish out"] });
  });

  it("refuses an empty list, long duties and too many duties", () => {
    expect(parseChecklistItems(" \n ").ok).toBe(false);
    expect(parseChecklistItems("x".repeat(121)).ok).toBe(false);
    const many = Array.from({ length: CHECKLIST_ITEMS_MAX + 1 }, (_, index) => `Duty ${index}`).join("\n");
    expect(parseChecklistItems(many)).toEqual({ ok: false, error: `A checklist can have up to ${CHECKLIST_ITEMS_MAX} duties.` });
  });
});

describe("parseChecklistName", () => {
  it("trims and limits the name", () => {
    expect(parseChecklistName("  Night   closing ")).toEqual({ ok: true, value: "Night closing" });
    expect(parseChecklistName("").ok).toBe(false);
    expect(parseChecklistName("x".repeat(61)).ok).toBe(false);
  });
});

describe("planItemChanges", () => {
  it("keeps duties whose text is unchanged so this shift's ticks survive an edit", () => {
    const plan = planItemChanges(
      [
        { id: "i1", label: "Gas valve off" },
        { id: "i2", label: "Floor mopped" },
        { id: "i3", label: "Lights off" }
      ],
      ["Floor Mopped", "Fridges closed", "Gas valve off"]
    );
    expect(plan.keep).toEqual([
      { id: "i2", label: "Floor Mopped", sort_order: 0 },
      { id: "i1", label: "Gas valve off", sort_order: 2 }
    ]);
    expect(plan.insert).toEqual([{ label: "Fridges closed", sort_order: 1 }]);
    expect(plan.remove).toEqual(["i3"]);
  });
});

describe("checklistsForShift", () => {
  const opening = { ...closing, id: "c2", shift_template_id: "t-morning" };
  const night = { ...closing, id: "c3", shift_template_id: "t-night" };
  const off = { ...closing, id: "c4", active: false };
  const empty = { ...closing, id: "c5", items: [] };

  it("puts opening lists first", () => {
    const opening1 = { ...closing, id: "o1", moment: "clock_in" as const };
    expect(checklistsForShift([closing, opening1], []).map((list) => list.id)).toEqual(["o1", "c1"]);
  });

  it("shows lists for every shift plus those of the shifts they're rostered on", () => {
    const ids = (lists: Checklist[]) => lists.map((list) => list.id);
    expect(ids(checklistsForShift([closing, opening, night, off, empty], ["t-night"]))).toEqual(["c1", "c3"]);
    expect(ids(checklistsForShift([closing, opening, night], []))).toEqual(["c1"]);
  });
});

describe("outcomes and views", () => {
  it("lists missed duties in checklist order", () => {
    expect(checklistOutcome(closing, ticked(["i2"]))).toEqual({
      checklistId: "c1",
      name: "Closing",
      itemCount: 3,
      doneCount: 1,
      missed: ["Gas valve off", "Rubbish out"],
      completedAt: null
    });
    const view = checklistView(closing, ticked(["i2"]));
    expect(view.items.map((item) => [item.label, item.done])).toEqual([
      ["Gas valve off", false],
      ["Floor mopped", true],
      ["Rubbish out", false]
    ]);
    expect(missedCount([view, checklistView(closing, ticked(["i1", "i2", "i3"]))])).toBe(2);
  });

  it("records when a fully done list was finished: the last tick", () => {
    expect(checklistOutcome(closing, ticked({ i1: 25, i2: 5, i3: 12 })).completedAt).toBe("2026-12-07T07:25:00.000Z");
    expect(checklistOutcome({ ...closing, items: [] }, ticked([])).completedAt).toBeNull();
    expect(checklistView({ ...closing, moment: "clock_in" }, ticked([])).moment).toBe("clock_in");
  });

  it("writes the alert with what was missed and the reason", () => {
    const message = checklistMissedAlertMessage({
      restaurantName: "Chai Xpress",
      staffName: "Ali Khan",
      time: "11:05 PM",
      outcomes: [checklistOutcome(closing, ticked(["i2"])), checklistOutcome({ ...closing, name: "Bar" }, ticked(["i1", "i2", "i3"]))],
      reason: null
    });
    expect(message).toBe(
      "⚠️ Chai Xpress: Ali Khan clocked out at 11:05 PM with duties not done.\n" +
        "Closing (1/3 done). Not done: Gas valve off, Rubbish out\n" +
        "No reason given."
    );
  });

  it("summarizes runs", () => {
    expect(runSummary({ closed_at: null, item_count: null, done_count: null })).toBe("Still on shift");
    expect(runSummary({ closed_at: "x", item_count: 5, done_count: 5 })).toBe("All 5 done");
    expect(runSummary({ closed_at: "x", item_count: 5, done_count: 3 })).toBe("3/5 done");
  });
});

describe("ownerAbsence", () => {
  const base: OwnerDay = {
    employed: true,
    onLeave: false,
    clockedIn: false,
    rosterDayOff: false,
    usualDayOff: false,
    shiftStartIso: null
  };
  const at = (nowIso: string, tiedToShift = false) => ({ nowIso, graceMinutes: 15, tiedToShift });
  const now = "2026-12-07T10:00:00.000Z";

  it("for a list on every shift: working unless clocked out of reach, on leave, off, or a no-show", () => {
    expect(ownerAbsence(base, at(now))).toBeNull();
    expect(ownerAbsence({ ...base, clockedIn: true, onLeave: true }, at(now))).toBeNull();
    expect(ownerAbsence({ ...base, onLeave: true }, at(now))).toBe("leave");
    expect(ownerAbsence({ ...base, rosterDayOff: true }, at(now))).toBe("day_off");
    expect(ownerAbsence({ ...base, usualDayOff: true }, at(now))).toBe("day_off");
    expect(ownerAbsence({ ...base, employed: false, clockedIn: true }, at(now))).toBe("left");
    // Rostered at 9:50: still within the 15-minute grace; at 9:45 it's a no-show.
    expect(ownerAbsence({ ...base, shiftStartIso: "2026-12-07T09:50:00.000Z" }, at(now))).toBeNull();
    expect(ownerAbsence({ ...base, shiftStartIso: "2026-12-07T09:45:00.000Z" }, at(now))).toBe("not_clocked_in");
    // Rostered later today: may still arrive.
    expect(ownerAbsence({ ...base, shiftStartIso: "2026-12-07T15:00:00.000Z" }, at(now))).toBeNull();
  });

  it("for a list tied to one shift: only owners rostered on that shift count", () => {
    expect(ownerAbsence(base, at(now, true))).toBe("not_on_shift");
    expect(ownerAbsence({ ...base, onLeave: true }, at(now, true))).toBe("leave");
    expect(ownerAbsence({ ...base, rosterDayOff: true }, at(now, true))).toBe("day_off");
    const rostered = { ...base, shiftStartIso: "2026-12-07T09:00:00.000Z" };
    expect(ownerAbsence(rostered, at(now, true))).toBe("not_clocked_in");
    expect(ownerAbsence({ ...rostered, clockedIn: true }, at(now, true))).toBeNull();
    expect(ownerAbsence(rostered, at("2026-12-07T09:10:00.000Z", true))).toBeNull();
  });
});

describe("planChecklists", () => {
  const night: Checklist = { ...closing, id: "c2", name: "Night bar", moment: "clock_in", shift_template_id: "t-night" };
  const day = (overrides: Partial<ChecklistDay> = {}): ChecklistDay => ({
    checklists: [closing, night],
    owners: new Map([["c1", ["ali", "omar"]]]),
    covers: new Map(),
    absences: null,
    names: new Map([
      ["ali", "Ali"],
      ["omar", "Omar"],
      ["sara", "Sara"]
    ]),
    ...overrides
  });
  const away = new Map([["c1", new Map([["ali", "leave" as const], ["omar", "day_off" as const]])]]);

  it("keeps lists without owners for everyone and owned lists for their owners", () => {
    const sara = planChecklists(day(), { staffId: "sara", rosteredTemplateIds: ["t-night"] });
    expect(sara.mine.map((entry) => entry.checklist.id)).toEqual(["c2"]);
    expect(sara.takeable).toEqual([]);
    const ali = planChecklists(day(), { staffId: "ali", rosteredTemplateIds: [] });
    expect(ali.mine).toEqual([{ checklist: closing, covering: false, coveringFor: null }]);
  });

  it("offers an owned list to others only when every owner is away", () => {
    const oneWorking = new Map([["c1", new Map([["ali", "leave" as const], ["omar", null]])]]);
    expect(planChecklists(day({ absences: oneWorking }), { staffId: "sara", rosteredTemplateIds: [] }).takeable).toEqual([]);
    expect(planChecklists(day({ absences: away }), { staffId: "sara", rosteredTemplateIds: [] }).takeable).toEqual([
      { checklist: closing, absentNote: "Ali: on leave, Omar: day off" }
    ]);
  });

  it("gives a taken list to whoever took it, and tells its owners", () => {
    const covers = new Map([["c1", { coveredBy: "sara", absentNote: "Ali: on leave, Omar: day off" }]]);
    const sara = planChecklists(day({ covers, absences: away }), { staffId: "sara", rosteredTemplateIds: [] });
    expect(sara.mine).toEqual([{ checklist: closing, covering: true, coveringFor: "Ali: on leave, Omar: day off" }]);
    expect(sara.takeable).toEqual([]);
    const ali = planChecklists(day({ covers }), { staffId: "ali", rosteredTemplateIds: [] });
    expect(ali.mine).toEqual([]);
    expect(ali.coveredByOthers).toEqual([{ checklist: closing, coveredByName: "Sara" }]);
    // Someone not involved sees nothing of it.
    expect(planChecklists(day({ covers }), { staffId: "zaid", rosteredTemplateIds: [] }).mine).toEqual([]);
  });

  it("never offers a shift's list to someone not on that shift", () => {
    const nightOwned = day({
      owners: new Map([["c2", ["ali"]]]),
      absences: new Map([["c2", new Map([["ali", "not_on_shift" as const]])]])
    });
    expect(planChecklists(nightOwned, { staffId: "sara", rosteredTemplateIds: [] }).takeable).toEqual([]);
    expect(
      planChecklists(nightOwned, { staffId: "sara", rosteredTemplateIds: ["t-night"] }).takeable.map((entry) => entry.checklist.id)
    ).toEqual(["c2"]);
  });
});

describe("owner messages", () => {
  it("names the list, who is away and what to do", () => {
    expect(absentNote(["ali", "gone"], new Map([["ali", "leave"]]), new Map([["ali", "Ali"]]))).toBe(
      "Ali: on leave, Former staff: working"
    );
    expect(
      ownerMissingAlertMessage({ restaurantName: "Chai Xpress", checklistName: "Opening", absentNote: "Ali: on leave", reminder: false })
    ).toBe(
      '📋 Chai Xpress: nobody owns Opening today (Ali: on leave). Ask someone on shift to tap "I\'ll do it today" on their staff page.'
    );
    expect(
      ownerMissingAlertMessage({ restaurantName: "Chai Xpress", checklistName: "Opening", absentNote: "Ali: on leave", reminder: true })
    ).toContain("⏰ Chai Xpress: still nobody has taken Opening today");
    expect(
      coverTakenMessage({ restaurantName: "Chai Xpress", staffName: "Sara", checklistName: "Opening", absentNote: "Ali: on leave" })
    ).toBe("✅ Chai Xpress: Sara is doing Opening today (Ali: on leave).");
  });
});

describe("start-of-shift lists made mid-shift", () => {
  const clockInAt = "2026-12-12T06:59:00.000Z";
  it("doesn't count a start-of-shift list made after clock-in", () => {
    expect(countsForShift({ moment: "clock_in", created_at: "2026-12-12T11:54:25.063Z" }, clockInAt)).toBe(false);
    expect(countsForShift({ moment: "clock_in", created_at: "2026-12-12T06:59:00.000Z" }, clockInAt)).toBe(true);
    expect(countsForShift({ moment: "clock_in", created_at: "2026-12-01T00:00:00.000Z" }, clockInAt)).toBe(true);
  });
  it("always counts end-of-shift lists and lists without a creation time", () => {
    expect(countsForShift({ moment: "clock_out", created_at: "2026-12-12T11:54:25.063Z" }, clockInAt)).toBe(true);
    expect(countsForShift({ moment: "clock_in", created_at: null }, clockInAt)).toBe(true);
    expect(countsForShift({ moment: "clock_in" }, clockInAt)).toBe(true);
  });
});

describe("start-of-shift deadline", () => {
  it("parses whole minutes in range", () => {
    expect(parseOpeningDeadline(" 45 ")).toEqual({ ok: true, value: 45 });
    expect(parseOpeningDeadline("9").ok).toBe(false);
    expect(parseOpeningDeadline("241").ok).toBe(false);
    expect(parseOpeningDeadline("30.5").ok).toBe(false);
    expect(parseOpeningDeadline("soon").ok).toBe(false);
  });
  it("is due after clock-in, or after taking the list if that was later", () => {
    const clockInAt = "2026-12-13T07:00:00.000Z";
    expect(openingDueAt({ clockInAt, minutes: 45 })).toBe(Date.parse("2026-12-13T07:45:00.000Z"));
    expect(openingDueAt({ clockInAt, coveredAt: "2026-12-13T09:00:00.000Z", minutes: 45 })).toBe(
      Date.parse("2026-12-13T09:45:00.000Z")
    );
    expect(openingDueAt({ clockInAt, coveredAt: "2026-12-13T06:00:00.000Z", minutes: 45 })).toBe(
      Date.parse("2026-12-13T07:45:00.000Z")
    );
  });
  it("names the person, the wait and what is left", () => {
    expect(
      openingOverdueMessage({
        restaurantName: "Chai Xpress",
        staffName: "Sahil",
        clockInTime: "11:00 AM",
        minutes: 45,
        outcomes: [
          { checklistId: "c", name: "Opening", itemCount: 8, doneCount: 6, missed: ["Cash counted", "Delivery device On"], completedAt: null }
        ]
      })
    ).toBe(
      "⏰ Chai Xpress: Sahil clocked in at 11:00 AM and start-of-shift duties aren't done after 45 min.\nOpening (6/8 done). Not done: Cash counted, Delivery device On"
    );
  });
});

describe("exampleChecklistName", () => {
  it("suggests the usual name when it is free", () => {
    expect(exampleChecklistName("clock_out", ["Opening"])).toBe("Closing");
    expect(exampleChecklistName("clock_in", [])).toBe("Opening");
  });

  it("skips names already used, ignoring case and spaces", () => {
    expect(exampleChecklistName("clock_out", ["Closing", "Closing hannan"])).toBe("Night close");
    expect(exampleChecklistName("clock_in", [" opening "])).toBe("Morning prep");
  });

  it("falls back to the last example when all are taken", () => {
    expect(exampleChecklistName("clock_out", ["Closing", "Night close", "End of shift"])).toBe("End of shift");
  });
});

describe("dutiesRows", () => {
  it("fits every duty plus a spare line, at least 6 rows", () => {
    expect(dutiesRows([])).toBe(6);
    expect(dutiesRows(Array(5).fill("x"))).toBe(6);
    expect(dutiesRows(Array(8).fill("x"))).toBe(9);
  });

  it("stops growing at the duty limit", () => {
    expect(dutiesRows(Array(40).fill("x"))).toBe(26);
  });
});

describe("tick times", () => {
  const closing: Checklist = {
    id: "c1",
    name: "Closing",
    moment: "clock_out",
    shift_template_id: null,
    active: true,
    items: [
      { id: "i1", label: "Gas off", sort_order: 0 },
      { id: "i2", label: "Floor mopped", sort_order: 1 }
    ]
  } as Checklist;

  it("gives each ticked duty its tick time and leaves the rest empty", () => {
    const view = checklistView(closing, new Map([["i2", "2026-12-13T10:14:00.000Z"]]));
    expect(view.items).toEqual([
      { id: "i1", label: "Gas off", done: false, doneAt: null },
      { id: "i2", label: "Floor mopped", done: true, doneAt: "2026-12-13T10:14:00.000Z" }
    ]);
  });

  const at = (minute: number, second = 0) =>
    `2026-12-13T22:${String(minute).padStart(2, "0")}:${String(second).padStart(2, "0")}.000Z`;

  it("flags every duty ticked within two minutes", () => {
    expect(tickedAllAtOnce([at(58), at(58, 20), at(59), at(59, 50)])).toBe(true);
    expect(tickedAllAtOnce([at(59, 59), at(58, 30), at(58), at(59)])).toBe(true);
  });

  it("doesn't flag duties ticked through the shift", () => {
    expect(tickedAllAtOnce([at(10), at(25), at(40), at(58)])).toBe(false);
    expect(tickedAllAtOnce([at(55), at(56), at(57), at(58)])).toBe(false);
  });

  it(`needs at least ${TICK_BURST_MIN_TICKS} ticks, since a short list is quick to do`, () => {
    expect(tickedAllAtOnce([at(58), at(58), at(58)])).toBe(false);
    expect(tickedAllAtOnce([])).toBe(false);
    expect(tickedAllAtOnce(["not a time", at(58), at(58), at(58)])).toBe(false);
  });
});
