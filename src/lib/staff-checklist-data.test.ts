import { beforeEach, describe, expect, it, vi } from "vitest";

import { getSupabaseAdmin } from "@/lib/supabase";
import { getRosterEntries } from "@/lib/staff-roster-data";
import { getLateRules } from "@/lib/staff-attendance-data";
import { getApprovedLeave } from "@/lib/staff-leave-data";
import { sendStaffAlert } from "@/lib/staff-alerts";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase", () => ({ getSupabaseAdmin: vi.fn() }));
vi.mock("@/lib/staff-roster-data", () => ({ getRosterEntries: vi.fn() }));
vi.mock("@/lib/staff-attendance-data", () => ({ getLateRules: vi.fn() }));
vi.mock("@/lib/staff-leave-data", () => ({ getApprovedLeave: vi.fn() }));
vi.mock("@/lib/staff-alerts", () => ({
  sendStaffAlert: vi.fn(),
  staffAlertHasTargets: vi.fn(
    async (_restaurantId: string, rules: { alertPhones: string[]; alertGroupJid: string | null }) =>
      Boolean(rules.alertGroupJid) || rules.alertPhones.length > 0
  )
}));

import {
  closeChecklistRuns,
  getChecklistViewsForSession,
  runChecklistDeadlineCheck,
  runChecklistOwnerCheck,
  setChecklistTick,
  takeChecklistCover
} from "@/lib/staff-checklist-data";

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
    for (const name of ["eq", "in", "is", "gte", "lte"]) {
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
  vi.mocked(getApprovedLeave).mockResolvedValue([]);
  vi.mocked(getLateRules).mockResolvedValue({ alertPhones: ["971500000000"], alertGroupJid: "group@g.us", noShowMinutes: 15 } as never);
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
      clockInAt: "2026-12-07T10:00:00.000Z",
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
      clockInAt: "2026-12-07T10:00:00.000Z",
      skipReason: null,
      closedBy: "manager"
    });
    expect(outcomes).toEqual([]);
    expect(calls.some((call) => call.op === "update")).toBe(false);
  });

  describe("a start-of-shift list made after clock-in", () => {
    const opening = { id: "c-open", name: "Opening", moment: "clock_in", shift_template_id: null, active: true, created_at: "2026-12-07T11:54:00.000Z" };
    const openingItems = [
      { id: "o1", checklist_id: "c-open", label: "Boiler on", sort_order: 0 },
      { id: "o2", checklist_id: "c-open", label: "Cash counted", sort_order: 1 }
    ];
    function setup(sessionRuns: unknown[], tickRows: unknown[]) {
      return fakeAdmin((call) => {
        if (call.table === "staff_checklists") return { data: [opening] };
        if (call.table === "staff_checklist_items") return { data: openingItems };
        if (call.table === "staff_checklist_runs" && call.op === "select") return { data: sessionRuns };
        if (call.table === "staff_checklist_ticks") return { data: tickRows };
        if (call.table === "staff_checklist_runs" && call.op === "update") return { data: [{ id: "x" }] };
        return { data: [] };
      });
    }
    const close = (clockInAt: string) =>
      closeChecklistRuns({
        restaurantId,
        staffId,
        sessionId: "s1",
        workDate: "2026-12-07",
        clockInAt,
        skipReason: null,
        closedBy: "manager",
        closedAt: "2026-12-07T19:00:00.000Z"
      });

    it("isn't held against someone who never saw it", async () => {
      const { admin, calls } = setup([], []);
      vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
      expect(await close("2026-12-07T06:59:00.000Z")).toEqual([]);
      expect(calls.some((call) => call.table === "staff_checklist_runs" && (call.op === "upsert" || call.op === "update"))).toBe(false);
    });

    it("still counts what they ticked once it appeared", async () => {
      const { admin } = setup(
        [{ id: "r-open", checklist_id: "c-open", closed_at: null }],
        [{ run_id: "r-open", item_id: "o1", checked_at: "2026-12-07T12:10:00.000Z" }]
      );
      vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
      expect(await close("2026-12-07T06:59:00.000Z")).toEqual([
        expect.objectContaining({ checklistId: "c-open", doneCount: 1, missed: ["Cash counted"] })
      ]);
    });

    it("counts as usual when it existed at clock-in", async () => {
      const { admin } = setup([], []);
      vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
      expect(await close("2026-12-08T06:59:00.000Z")).toEqual([
        expect.objectContaining({ checklistId: "c-open", doneCount: 0, missed: ["Boiler on", "Cash counted"] })
      ]);
    });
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

describe("checklist owners and cover", () => {
  const ownerId = "63000000-0000-4000-8000-0000000000aa";
  const helperId = "63000000-0000-4000-8000-0000000000bb";
  const people = [
    { id: ownerId, full_name: "Ali", status: "active", joining_date: "2020-01-01", leaving_date: null, weekly_day_off: null },
    { id: helperId, full_name: "Sara", status: "active", joining_date: "2020-01-01", leaving_date: null, weekly_day_off: null }
  ];
  type Cover = {
    id: string;
    checklist_id: string;
    covered_by_staff_id: string | null;
    absent_note: string | null;
    alerted_at: string | null;
    reminded_at: string | null;
  };

  /** "Closing" (c-all) belongs to Ali. */
  function setup(
    options: {
      covers?: Cover[];
      clockedIn?: string[];
      onShiftNow?: string[];
      coverInsert?: unknown[];
      coverUpdate?: unknown[];
      settings?: unknown;
    } = {}
  ) {
    return fakeAdmin((call) => {
      if (call.table === "staff_checklists") return { data: [lists[0]] };
      if (call.table === "staff_checklist_items") return { data: items.slice(0, 2) };
      if (call.table === "staff_checklist_owners") return { data: [{ checklist_id: "c-all", staff_id: ownerId }] };
      if (call.table === "staff_checklist_covers") {
        if (call.op === "upsert") return { data: options.coverInsert ?? [{ id: "cover-1" }] };
        if (call.op === "update") return { data: options.coverUpdate ?? [{ id: "cover-1", alerted_at: null }] };
        if (call.op === "delete") return { data: null };
        return { data: options.covers ?? [] };
      }
      if (call.table === "staff_members") {
        const ids = filter(call, "id") as string[];
        return { data: people.filter((person) => ids.includes(person.id)) };
      }
      if (call.table === "staff_attendance_sessions") {
        if (call.filters.some(([column]) => column === "clock_out_at")) {
          return { data: (options.onShiftNow ?? [helperId]).map((id) => ({ staff_id: id })) };
        }
        return { data: (options.clockedIn ?? []).map((id) => ({ staff_id: id })) };
      }
      if (call.table === "staff_attendance_settings") return { data: options.settings ?? null };
      if (call.table === "restaurants") return { data: { name: "Chai Xpress" } };
      if (call.table === "staff_checklist_runs" && call.op === "select") {
        const run = { id: "r-all", checklist_id: "c-all", closed_at: null };
        return { data: filter(call, "checklist_id") ? run : [] };
      }
      return { data: null };
    });
  }
  const onLeave = () => vi.mocked(getApprovedLeave).mockResolvedValue([{ staff_id: ownerId }] as never);
  const session = { id: "s1", work_date: "2026-12-07" };
  const nowIso = "2026-12-07T10:00:00.000Z";

  it("shows an owned list only to its owners, and offers it to others when no owner is working", async () => {
    const working = setup({ clockedIn: [ownerId] });
    vi.mocked(getSupabaseAdmin).mockReturnValue(working.admin as never);
    expect(
      await getChecklistViewsForSession(restaurantId, { ...session, staff_id: helperId })
    ).toEqual({ views: [], takeable: [], coveredByOthers: [] });
    const own = await getChecklistViewsForSession(restaurantId, { ...session, staff_id: ownerId });
    expect(own.views.map((view) => view.id)).toEqual(["c-all"]);

    onLeave();
    const away = setup();
    vi.mocked(getSupabaseAdmin).mockReturnValue(away.admin as never);
    const helper = await getChecklistViewsForSession(restaurantId, { ...session, staff_id: helperId });
    expect(helper.views).toEqual([]);
    expect(helper.takeable).toEqual([
      { id: "c-all", name: "Closing", moment: "clock_out", absentNote: "Ali: on leave", itemCount: 2 }
    ]);
  });

  it("lets only the owners, or whoever took the list, tick it; a cover's run is marked covering", async () => {
    const free = setup();
    vi.mocked(getSupabaseAdmin).mockReturnValue(free.admin as never);
    expect(
      await setChecklistTick({ restaurantId, staffId: helperId, session, checklistId: "c-all", itemId: "i1", done: true })
    ).toBe(false);

    const covered = setup({
      covers: [
        { id: "cover-1", checklist_id: "c-all", covered_by_staff_id: helperId, absent_note: "Ali: on leave", alerted_at: null, reminded_at: null }
      ]
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(covered.admin as never);
    expect(
      await setChecklistTick({ restaurantId, staffId: helperId, session, checklistId: "c-all", itemId: "i1", done: true })
    ).toBe(true);
    const run = covered.calls.find((call) => call.table === "staff_checklist_runs" && call.op === "upsert");
    expect(run?.args[0]).toMatchObject({ checklist_id: "c-all", staff_id: helperId, covering: true });
    // The owner no longer ticks it that day.
    expect(
      await setChecklistTick({ restaurantId, staffId: ownerId, session, checklistId: "c-all", itemId: "i1", done: true })
    ).toBe(false);
  });

  it("takes a list for the day, first tap wins", async () => {
    onLeave();
    const first = setup();
    vi.mocked(getSupabaseAdmin).mockReturnValue(first.admin as never);
    expect(
      await takeChecklistCover({ restaurantId, staffId: helperId, workDate: "2026-12-07", checklistId: "c-all", nowIso })
    ).toEqual({ ok: true, checklistName: "Closing", absentNote: "Ali: on leave", groupWasTold: false });
    const insert = first.calls.find((call) => call.table === "staff_checklist_covers" && call.op === "upsert");
    expect(insert?.args).toEqual([
      {
        restaurant_id: restaurantId,
        checklist_id: "c-all",
        work_date: "2026-12-07",
        absent_note: "Ali: on leave",
        covered_by_staff_id: helperId,
        covered_at: nowIso
      },
      { onConflict: "checklist_id,work_date", ignoreDuplicates: true }
    ]);

    // The group was told earlier: the row exists, so the take updates it while still free.
    const alerted = setup({
      covers: [
        { id: "cover-1", checklist_id: "c-all", covered_by_staff_id: null, absent_note: "Ali: on leave", alerted_at: nowIso, reminded_at: null }
      ],
      coverInsert: [],
      coverUpdate: [{ id: "cover-1", alerted_at: nowIso }]
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(alerted.admin as never);
    expect(
      await takeChecklistCover({ restaurantId, staffId: helperId, workDate: "2026-12-07", checklistId: "c-all", nowIso })
    ).toMatchObject({ ok: true, groupWasTold: true });
    const update = alerted.calls.find((call) => call.table === "staff_checklist_covers" && call.op === "update");
    expect(update?.filters).toContainEqual(["covered_by_staff_id", null]);
    expect(update?.filters).toContainEqual(["restaurant_id", restaurantId]);

    // Someone else got there first.
    const lost = setup({ coverInsert: [], coverUpdate: [] });
    vi.mocked(getSupabaseAdmin).mockReturnValue(lost.admin as never);
    const result = await takeChecklistCover({
      restaurantId,
      staffId: helperId,
      workDate: "2026-12-07",
      checklistId: "c-all",
      nowIso
    });
    expect(result).toMatchObject({ ok: false, reason: "taken" });
  });

  it("refuses to take a list whose owner is working", async () => {
    const { admin, calls } = setup({ clockedIn: [ownerId] });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    expect(
      await takeChecklistCover({ restaurantId, staffId: helperId, workDate: "2026-12-07", checklistId: "c-all", nowIso })
    ).toEqual({ ok: false, reason: "not_available" });
    expect(calls.some((call) => call.op !== "select")).toBe(false);
  });

  describe("runChecklistOwnerCheck", () => {
    it("tells only the alert group once, while someone who could take it is on shift", async () => {
      onLeave();
      vi.mocked(sendStaffAlert).mockResolvedValue({ sent: 1, failed: 0, recorded: false });
      const { admin, calls } = setup();
      vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
      expect(await runChecklistOwnerCheck(restaurantId, nowIso)).toEqual({ alerted: 1, reminded: 0 });
      const claim = calls.find((call) => call.table === "staff_checklist_covers" && call.op === "upsert");
      expect(claim?.args[0]).toMatchObject({ checklist_id: "c-all", work_date: "2026-12-07", alerted_at: nowIso });
      expect(sendStaffAlert).toHaveBeenCalledWith(
        expect.objectContaining({
          restaurantId,
          rules: { alertPhones: [], alertGroupJid: "group@g.us" },
          message: expect.stringContaining("nobody owns Closing today (Ali: on leave)")
        })
      );
    });

    it("stays quiet when nobody else is on shift, the owner is working, or the switch is off", async () => {
      onLeave();
      const empty = setup({ onShiftNow: [] });
      vi.mocked(getSupabaseAdmin).mockReturnValue(empty.admin as never);
      expect(await runChecklistOwnerCheck(restaurantId, nowIso)).toEqual({ alerted: 0, reminded: 0 });

      vi.mocked(getApprovedLeave).mockResolvedValue([]);
      const working = setup({ clockedIn: [ownerId] });
      vi.mocked(getSupabaseAdmin).mockReturnValue(working.admin as never);
      expect(await runChecklistOwnerCheck(restaurantId, nowIso)).toEqual({ alerted: 0, reminded: 0 });

      onLeave();
      const off = setup({ settings: { checklist_owner_alerts_enabled: false } });
      vi.mocked(getSupabaseAdmin).mockReturnValue(off.admin as never);
      expect(await runChecklistOwnerCheck(restaurantId, nowIso)).toMatchObject({ skipped: "disabled" });
      expect(sendStaffAlert).not.toHaveBeenCalled();
    });

    it("reminds once after 30 minutes if nobody took it, and releases the claim when sending fails", async () => {
      onLeave();
      vi.mocked(sendStaffAlert).mockResolvedValue({ sent: 1, failed: 0, recorded: false });
      const cover = (alertedAt: string, remindedAt: string | null = null): Cover => ({
        id: "cover-1",
        checklist_id: "c-all",
        covered_by_staff_id: null,
        absent_note: "Ali: on leave",
        alerted_at: alertedAt,
        reminded_at: remindedAt
      });

      const early = setup({ covers: [cover("2026-12-07T09:45:00.000Z")] });
      vi.mocked(getSupabaseAdmin).mockReturnValue(early.admin as never);
      expect(await runChecklistOwnerCheck(restaurantId, nowIso)).toEqual({ alerted: 0, reminded: 0 });

      const due = setup({ covers: [cover("2026-12-07T09:30:00.000Z")] });
      vi.mocked(getSupabaseAdmin).mockReturnValue(due.admin as never);
      expect(await runChecklistOwnerCheck(restaurantId, nowIso)).toEqual({ alerted: 0, reminded: 1 });
      const claim = due.calls.find((call) => call.table === "staff_checklist_covers" && call.op === "update");
      expect(claim?.args[0]).toEqual({ reminded_at: nowIso });
      expect(claim?.filters).toContainEqual(["reminded_at", null]);
      expect(vi.mocked(sendStaffAlert).mock.calls[0][0].message).toContain("still nobody has taken Closing");

      const done = setup({ covers: [cover("2026-12-07T08:00:00.000Z", "2026-12-07T08:30:00.000Z")] });
      vi.mocked(getSupabaseAdmin).mockReturnValue(done.admin as never);
      expect(await runChecklistOwnerCheck(restaurantId, nowIso)).toEqual({ alerted: 0, reminded: 0 });

      vi.mocked(sendStaffAlert).mockResolvedValue({ sent: 0, failed: 1, recorded: false });
      const failing = setup();
      vi.mocked(getSupabaseAdmin).mockReturnValue(failing.admin as never);
      expect(await runChecklistOwnerCheck(restaurantId, nowIso)).toEqual({ alerted: 0, reminded: 0 });
      const release = failing.calls.find((call) => call.table === "staff_checklist_covers" && call.op === "delete");
      expect(release?.filters).toEqual([
        ["id", "cover-1"],
        ["restaurant_id", restaurantId],
        ["covered_by_staff_id", null]
      ]);
    });
  });
});

describe("runChecklistDeadlineCheck", () => {
  const nowIso = "2026-12-07T08:00:00.000Z";
  const opening = { id: "c-open", name: "Opening", moment: "clock_in", shift_template_id: null, active: true, created_at: "2026-12-01T00:00:00.000Z" };
  const closing = { id: "c-close", name: "Closing", moment: "clock_out", shift_template_id: null, active: true, created_at: "2026-12-01T00:00:00.000Z" };
  const listItems = [
    { id: "o1", checklist_id: "c-open", label: "Boiler on", sort_order: 0 },
    { id: "o2", checklist_id: "c-open", label: "Cash counted", sort_order: 1 },
    { id: "k1", checklist_id: "c-close", label: "Gas off", sort_order: 0 }
  ];
  const session = { id: "s1", staff_id: staffId, work_date: "2026-12-07", clock_in_at: "2026-12-07T07:00:00.000Z" };

  function setup(options: {
    deadline?: number | null;
    lists?: unknown[];
    sessions?: unknown[];
    runs?: unknown[];
    ticks?: unknown[];
    claimed?: boolean;
  } = {}) {
    return fakeAdmin((call) => {
      if (call.table === "staff_attendance_settings") {
        return { data: { checklist_opening_deadline_minutes: options.deadline === undefined ? 45 : options.deadline } };
      }
      if (call.table === "staff_checklists") return { data: options.lists ?? [opening, closing] };
      if (call.table === "staff_checklist_items") return { data: listItems };
      if (call.table === "staff_attendance_sessions") return { data: options.sessions ?? [session] };
      if (call.table === "restaurants") return { data: { name: "Chai Xpress", time_zone: "Asia/Dubai", phone_country_code: "971" } };
      if (call.table === "staff_members") return { data: [{ id: staffId, full_name: "Sahil" }] };
      if (call.table === "staff_checklist_runs" && call.op === "select") {
        if (filter(call, "checklist_id")) return { data: { id: "r-new", checklist_id: filter(call, "checklist_id"), closed_at: null } };
        return { data: options.runs ?? [] };
      }
      if (call.table === "staff_checklist_ticks") return { data: options.ticks ?? [] };
      if (call.table === "staff_checklist_runs" && call.op === "update") {
        return { data: options.claimed === false ? [] : [{ id: "claimed" }] };
      }
      return { data: [] };
    });
  }

  it("alerts once with what isn't ticked, only for start-of-shift lists past the deadline", async () => {
    const { admin, calls } = setup({
      runs: [{ id: "r-open", checklist_id: "c-open", closed_at: null, overdue_alerted_at: null }],
      ticks: [{ run_id: "r-open", item_id: "o1", checked_at: "2026-12-07T07:10:00.000Z" }]
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    vi.mocked(sendStaffAlert).mockResolvedValue({ sent: 2, failed: 0, recorded: false });

    expect(await runChecklistDeadlineCheck(restaurantId, nowIso)).toEqual({ alerted: 1 });

    const sessionQuery = calls.find((call) => call.table === "staff_attendance_sessions");
    expect(sessionQuery?.filters).toEqual(
      expect.arrayContaining([
        ["restaurant_id", restaurantId],
        ["clock_out_at", null],
        ["clock_in_at", "2026-12-07T07:15:00.000Z"]
      ])
    );
    const claim = calls.find((call) => call.table === "staff_checklist_runs" && call.op === "update");
    expect(claim?.args[0]).toEqual({ overdue_alerted_at: nowIso });
    expect(claim?.filters).toEqual(
      expect.arrayContaining([
        ["id", "r-open"],
        ["restaurant_id", restaurantId],
        ["closed_at", null],
        ["overdue_alerted_at", null]
      ])
    );
    const message = vi.mocked(sendStaffAlert).mock.calls[0][0].message;
    expect(message).toContain("Chai Xpress: Sahil clocked in at");
    expect(message).toContain("after 45 min");
    expect(message).toContain("Opening (1/2 done). Not done: Cash counted");
    expect(message).not.toContain("Closing");
    // Every tenant table is scoped (the restaurant row itself is read by id).
    for (const call of calls.filter((candidate) => candidate.op !== "upsert" && candidate.table !== "restaurants")) {
      expect(call.filters).toContainEqual(["restaurant_id", restaurantId]);
    }
  });

  it("makes the run for an untouched list so the alert is recorded", async () => {
    const { admin, calls } = setup();
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    vi.mocked(sendStaffAlert).mockResolvedValue({ sent: 1, failed: 0, recorded: false });
    expect(await runChecklistDeadlineCheck(restaurantId, nowIso)).toEqual({ alerted: 1 });
    const made = calls.find((call) => call.table === "staff_checklist_runs" && call.op === "upsert");
    expect(made?.args[0]).toMatchObject({ restaurant_id: restaurantId, session_id: "s1", checklist_id: "c-open" });
    expect(vi.mocked(sendStaffAlert).mock.calls[0][0].message).toContain("Opening (0/2 done)");
  });

  it("stays quiet when the list is done, already alerted, or made after clock-in", async () => {
    vi.mocked(sendStaffAlert).mockResolvedValue({ sent: 1, failed: 0, recorded: false });
    const done = setup({
      runs: [{ id: "r-open", checklist_id: "c-open", closed_at: null, overdue_alerted_at: null }],
      ticks: [
        { run_id: "r-open", item_id: "o1", checked_at: "2026-12-07T07:10:00.000Z" },
        { run_id: "r-open", item_id: "o2", checked_at: "2026-12-07T07:20:00.000Z" }
      ]
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(done.admin as never);
    expect(await runChecklistDeadlineCheck(restaurantId, nowIso)).toEqual({ alerted: 0 });

    const told = setup({ runs: [{ id: "r-open", checklist_id: "c-open", closed_at: null, overdue_alerted_at: "x" }] });
    vi.mocked(getSupabaseAdmin).mockReturnValue(told.admin as never);
    expect(await runChecklistDeadlineCheck(restaurantId, nowIso)).toEqual({ alerted: 0 });

    const late = setup({ lists: [{ ...opening, created_at: "2026-12-07T07:30:00.000Z" }] });
    vi.mocked(getSupabaseAdmin).mockReturnValue(late.admin as never);
    expect(await runChecklistDeadlineCheck(restaurantId, nowIso)).toEqual({ alerted: 0 });

    const raced = setup({ claimed: false });
    vi.mocked(getSupabaseAdmin).mockReturnValue(raced.admin as never);
    expect(await runChecklistDeadlineCheck(restaurantId, nowIso)).toEqual({ alerted: 0 });

    expect(sendStaffAlert).not.toHaveBeenCalled();
  });

  it("releases the claim when nothing could be sent", async () => {
    const { admin, calls } = setup({ runs: [{ id: "r-open", checklist_id: "c-open", closed_at: null, overdue_alerted_at: null }] });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    vi.mocked(sendStaffAlert).mockResolvedValue({ sent: 0, failed: 1, recorded: false });
    expect(await runChecklistDeadlineCheck(restaurantId, nowIso)).toEqual({ alerted: 0 });
    const updates = calls.filter((call) => call.table === "staff_checklist_runs" && call.op === "update");
    expect(updates.at(-1)?.args[0]).toEqual({ overdue_alerted_at: null });
    expect(updates.at(-1)?.filters).toEqual(expect.arrayContaining([["restaurant_id", restaurantId], ["id", ["r-open"]]]));
  });

  it("does nothing when switched off, without lists or without anyone to tell", async () => {
    const off = setup({ deadline: null });
    vi.mocked(getSupabaseAdmin).mockReturnValue(off.admin as never);
    expect(await runChecklistDeadlineCheck(restaurantId, nowIso)).toMatchObject({ alerted: 0, skipped: "disabled" });

    const none = setup({ lists: [closing] });
    vi.mocked(getSupabaseAdmin).mockReturnValue(none.admin as never);
    expect(await runChecklistDeadlineCheck(restaurantId, nowIso)).toMatchObject({ skipped: "no_lists" });

    vi.mocked(getLateRules).mockResolvedValue({ alertPhones: [], alertGroupJid: null, noShowMinutes: 15 } as never);
    const nobody = setup();
    vi.mocked(getSupabaseAdmin).mockReturnValue(nobody.admin as never);
    expect(await runChecklistDeadlineCheck(restaurantId, nowIso)).toMatchObject({ skipped: "no_targets" });
    expect(sendStaffAlert).not.toHaveBeenCalled();
  });
});
