import { beforeEach, describe, expect, it, vi } from "vitest";

import { getSupabaseAdmin } from "@/lib/supabase";
import { getRosterEntries } from "@/lib/staff-roster-data";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase", () => ({ getSupabaseAdmin: vi.fn() }));
vi.mock("@/lib/staff-roster-data", () => ({ getRosterEntries: vi.fn() }));

import { closeChecklistRuns, setChecklistTick } from "@/lib/staff-checklist-data";

const restaurantId = "23000000-0000-0000-0000-000000000001";
const staffId = "63000000-0000-4000-8000-000000000001";

type Call = { table: string; op: string; args: unknown[]; filters: [string, unknown][] };
type Responder = (call: Call) => { data?: unknown; error?: unknown };

/** A Supabase stand-in whose answers depend on the table, operation and filters. */
function fakeAdmin(respond: Responder) {
  const calls: Call[] = [];
  const from = vi.fn((table: string) => {
    const call: Call = { table, op: "select", args: [], filters: [] };
    calls.push(call);
    const result = () => respond(call) ?? { data: null, error: null };
    const builder: Record<string, unknown> = {};
    for (const op of ["insert", "update", "upsert", "delete"]) {
      builder[op] = (...args: unknown[]) => {
        call.op = op;
        call.args = args;
        return builder;
      };
    }
    builder.select = () => builder;
    for (const name of ["eq", "in", "is", "gte"]) {
      builder[name] = (column: string, value: unknown) => {
        call.filters.push([column, value]);
        return builder;
      };
    }
    builder.order = () => builder;
    builder.limit = () => builder;
    builder.maybeSingle = () => Promise.resolve(result());
    builder.then = (resolve: (value: unknown) => unknown) => Promise.resolve(result()).then(resolve);
    return builder;
  });
  return { admin: { from }, calls };
}

const lists = [
  { id: "c-all", name: "Closing", moment: "clock_out", shift_template_id: null, active: true },
  { id: "c-night", name: "Night bar", moment: "clock_in", shift_template_id: "t-night", active: true },
  { id: "c-old", name: "Old list", moment: "clock_out", shift_template_id: null, active: false }
];
const items = [
  { id: "i1", checklist_id: "c-all", label: "Gas valve off", sort_order: 0 },
  { id: "i2", checklist_id: "c-all", label: "Floor mopped", sort_order: 1 },
  { id: "i3", checklist_id: "c-night", label: "Bar fridge locked", sort_order: 0 },
  { id: "i4", checklist_id: "c-old", label: "Old duty", sort_order: 0 }
];

const filter = (call: Call, column: string) => call.filters.find(([name]) => name === column)?.[1];

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getRosterEntries).mockResolvedValue([]);
});

describe("closeChecklistRuns", () => {
  it("records done and missed duties for every list of the shift, including untouched ones", async () => {
    const { admin, calls } = fakeAdmin((call) => {
      if (call.table === "staff_checklists") return { data: lists };
      if (call.table === "staff_checklist_items") return { data: items };
      if (call.table === "staff_checklist_runs" && call.op === "select") {
        // The session's runs: one started for the closing list, and the old
        // list that was switched off mid-shift.
        if (filter(call, "checklist_id") === "c-night") return { data: { id: "r-night", checklist_id: "c-night", closed_at: null } };
        return {
          data: [
            { id: "r-all", checklist_id: "c-all", closed_at: null },
            { id: "r-old", checklist_id: "c-old", closed_at: null }
          ]
        };
      }
      if (call.table === "staff_checklist_ticks") {
        return {
          data: [
            { run_id: "r-all", item_id: "i2", checked_at: "2026-12-07T18:40:00.000Z" },
            { run_id: "r-old", item_id: "i4", checked_at: "2026-12-07T15:05:00.000Z" }
          ]
        };
      }
      if (call.table === "staff_checklist_runs" && call.op === "update") return { data: [{ id: "x" }] };
      return { data: null };
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    vi.mocked(getRosterEntries).mockResolvedValue([
      { staff_id: staffId, work_date: "2026-12-07", entry_kind: "shift", template_id: "t-night" }
    ] as never);

    const outcomes = await closeChecklistRuns({
      restaurantId,
      staffId,
      sessionId: "s1",
      workDate: "2026-12-07",
      skipReason: "Ran out of time",
      closedBy: "staff",
      closedAt: "2026-12-07T19:00:00.000Z"
    });

    expect(getRosterEntries).toHaveBeenCalledWith(restaurantId, "2026-12-07", "2026-12-07", staffId);
    // The opening (start-of-shift) night list comes first.
    expect(outcomes).toEqual([
      { checklistId: "c-night", name: "Night bar", itemCount: 1, doneCount: 0, missed: ["Bar fridge locked"], completedAt: null },
      { checklistId: "c-all", name: "Closing", itemCount: 2, doneCount: 1, missed: ["Gas valve off"], completedAt: null },
      {
        checklistId: "c-old",
        name: "Old list",
        itemCount: 1,
        doneCount: 1,
        missed: [],
        completedAt: "2026-12-07T15:05:00.000Z"
      }
    ]);
    // The untouched night list got its run made at clock-out.
    const made = calls.find((call) => call.table === "staff_checklist_runs" && call.op === "upsert");
    expect(made?.args[0]).toMatchObject({ restaurant_id: restaurantId, session_id: "s1", checklist_id: "c-night" });
    const updates = calls.filter((call) => call.table === "staff_checklist_runs" && call.op === "update");
    expect(updates.map((call) => call.args[0])).toEqual([
      expect.objectContaining({ done_count: 0, missed_items: ["Bar fridge locked"], skip_reason: "Ran out of time" }),
      expect.objectContaining({
        done_count: 1,
        missed_items: ["Gas valve off"],
        skip_reason: "Ran out of time",
        closed_by: "staff",
        completed_at: null
      }),
      expect.objectContaining({ done_count: 1, missed_items: [], skip_reason: null, completed_at: "2026-12-07T15:05:00.000Z" })
    ]);
    for (const call of calls.filter((candidate) => candidate.op !== "upsert")) {
      expect(call.filters).toContainEqual(["restaurant_id", restaurantId]);
    }
    for (const update of updates) expect(update.filters).toContainEqual(["closed_at", null]);
  });

  it("leaves runs that are already closed alone", async () => {
    const { admin, calls } = fakeAdmin((call) => {
      if (call.table === "staff_checklists") return { data: [lists[0]] };
      if (call.table === "staff_checklist_items") return { data: items.slice(0, 2) };
      if (call.table === "staff_checklist_runs") return { data: [{ id: "r-all", checklist_id: "c-all", closed_at: "x" }] };
      return { data: [] };
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    const outcomes = await closeChecklistRuns({
      restaurantId,
      staffId,
      sessionId: "s1",
      workDate: "2026-12-07",
      skipReason: null,
      closedBy: "manager"
    });
    expect(outcomes).toEqual([]);
    expect(calls.some((call) => call.op === "update")).toBe(false);
  });
});

describe("setChecklistTick", () => {
  function setup(closedAt: string | null = null) {
    return fakeAdmin((call) => {
      if (call.table === "staff_checklists") return { data: lists };
      if (call.table === "staff_checklist_items") return { data: items };
      if (call.table === "staff_checklist_runs" && call.op === "select") {
        return { data: { id: "r-all", checklist_id: "c-all", closed_at: closedAt } };
      }
      return { data: null };
    });
  }
  const session = { id: "s1", work_date: "2026-12-07" };

  it("ticks with the duty's label and unticks by deleting, on the session's run", async () => {
    const { admin, calls } = setup();
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);

    expect(await setChecklistTick({ restaurantId, staffId, session, checklistId: "c-all", itemId: "i1", done: true })).toBe(true);
    const tick = calls.find((call) => call.table === "staff_checklist_ticks" && call.op === "upsert");
    expect(tick?.args).toEqual([
      { restaurant_id: restaurantId, run_id: "r-all", item_id: "i1", label: "Gas valve off" },
      { onConflict: "run_id,item_id", ignoreDuplicates: true }
    ]);

    expect(await setChecklistTick({ restaurantId, staffId, session, checklistId: "c-all", itemId: "i1", done: false })).toBe(true);
    const untick = calls.find((call) => call.table === "staff_checklist_ticks" && call.op === "delete");
    expect(untick?.filters).toEqual([
      ["restaurant_id", restaurantId],
      ["run_id", "r-all"],
      ["item_id", "i1"]
    ]);
  });

  it("refuses duties not on today's lists, duties of another list, and closed runs", async () => {
    const { admin, calls } = setup();
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    // Night list without being rostered on the night shift; old list switched off; item of another list.
    expect(await setChecklistTick({ restaurantId, staffId, session, checklistId: "c-night", itemId: "i3", done: true })).toBe(false);
    expect(await setChecklistTick({ restaurantId, staffId, session, checklistId: "c-old", itemId: "i4", done: true })).toBe(false);
    expect(await setChecklistTick({ restaurantId, staffId, session, checklistId: "c-all", itemId: "i3", done: true })).toBe(false);
    expect(calls.some((call) => call.op !== "select")).toBe(false);

    const closed = setup("2026-12-07T19:00:00.000Z");
    vi.mocked(getSupabaseAdmin).mockReturnValue(closed.admin as never);
    expect(await setChecklistTick({ restaurantId, staffId, session, checklistId: "c-all", itemId: "i1", done: true })).toBe(false);
    expect(closed.calls.some((call) => call.table === "staff_checklist_ticks")).toBe(false);
  });
});
