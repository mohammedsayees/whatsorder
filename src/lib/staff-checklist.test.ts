import { describe, expect, it } from "vitest";
import {
  CHECKLIST_ITEMS_MAX,
  checklistMissedAlertMessage,
  checklistOutcome,
  checklistView,
  checklistsForShift,
  missedCount,
  parseChecklistItems,
  parseChecklistName,
  planItemChanges,
  runSummary,
  type Checklist
} from "@/lib/staff-checklist";

const closing: Checklist = {
  id: "c1",
  name: "Closing",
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

  it("shows lists for every shift plus those of the shifts they're rostered on", () => {
    const ids = (lists: Checklist[]) => lists.map((list) => list.id);
    expect(ids(checklistsForShift([closing, opening, night, off, empty], ["t-night"]))).toEqual(["c1", "c3"]);
    expect(ids(checklistsForShift([closing, opening, night], []))).toEqual(["c1"]);
  });
});

describe("outcomes and views", () => {
  it("lists missed duties in checklist order", () => {
    expect(checklistOutcome(closing, new Set(["i2"]))).toEqual({
      checklistId: "c1",
      name: "Closing",
      itemCount: 3,
      doneCount: 1,
      missed: ["Gas valve off", "Rubbish out"]
    });
    const view = checklistView(closing, new Set(["i2"]));
    expect(view.items.map((item) => [item.label, item.done])).toEqual([
      ["Gas valve off", false],
      ["Floor mopped", true],
      ["Rubbish out", false]
    ]);
    expect(missedCount([view, checklistView(closing, new Set(["i1", "i2", "i3"]))])).toBe(2);
  });

  it("writes the alert with what was missed and the reason", () => {
    const message = checklistMissedAlertMessage({
      restaurantName: "Chai Xpress",
      staffName: "Ali Khan",
      time: "11:05 PM",
      outcomes: [checklistOutcome(closing, new Set(["i2"])), checklistOutcome({ ...closing, name: "Bar" }, new Set(["i1", "i2", "i3"]))],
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
