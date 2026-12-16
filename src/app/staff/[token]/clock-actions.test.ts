import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getSupabaseAdmin } from "@/lib/supabase";
import { resolveStaffForDevice } from "@/lib/staff-portal-data";
import { getAttendanceSessions, getCafeLocation, getLateRules, getOpenSession } from "@/lib/staff-attendance-data";
import { getRosterEntries } from "@/lib/staff-roster-data";
import { sendRiderWhatsApp } from "@/lib/rider-whatsapp";
import { DEFAULT_LATE_RULES } from "@/lib/staff-late";
import { sendRestaurantWhatsAppText } from "@/lib/whatsapp-integration";
import { closeChecklistRuns, getChecklistAlertsEnabled } from "@/lib/staff-checklist-data";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({ get: () => ({ value: "device-secret" }) }))
}));
vi.mock("@/lib/supabase", () => ({ getSupabaseAdmin: vi.fn() }));
vi.mock("@/lib/staff-portal-data", () => ({
  STAFF_DEVICE_COOKIE: "wo_staff_device",
  STAFF_TOKEN_PATTERN: /^[A-Za-z0-9_-]{30,64}$/,
  resolveStaffForDevice: vi.fn()
}));
vi.mock("@/lib/staff-attendance-data", () => ({
  getAttendanceSessions: vi.fn(),
  getCafeLocation: vi.fn(),
  getLateRules: vi.fn(),
  getOpenSession: vi.fn()
}));
vi.mock("@/lib/staff-roster-data", () => ({ getRosterEntries: vi.fn() }));
vi.mock("@/lib/staff-checklist-data", () => ({ closeChecklistRuns: vi.fn(), getChecklistAlertsEnabled: vi.fn() }));
vi.mock("@/lib/rider-whatsapp", () => ({ sendRiderWhatsApp: vi.fn() }));
vi.mock("@/lib/whatsapp-integration", () => ({ sendRestaurantWhatsAppText: vi.fn() }));
const afterTasks: Array<() => Promise<void>> = [];
vi.mock("next/server", () => ({ after: (task: () => Promise<void>) => afterTasks.push(task) }));

import { clockAction, clockOutEarlierAction, requestClockAction } from "./clock-actions";

const restaurantId = "23000000-0000-0000-0000-000000000001";
const staffId = "63000000-0000-4000-8000-000000000001";
const token = "A".repeat(32);

type Call = { table: string; op: string; args: unknown[]; filters: [string, unknown][] };

function fakeAdmin(results: Record<string, { data?: unknown; error?: unknown }> = {}) {
  const calls: Call[] = [];
  const from = vi.fn((table: string) => {
    const call: Call = { table, op: "select", args: [], filters: [] };
    calls.push(call);
    const result = () => results[`${table}.${call.op}`] ?? { data: null, error: null };
    const builder: Record<string, unknown> = {};
    for (const op of ["insert", "update"]) {
      builder[op] = (...args: unknown[]) => {
        call.op = op;
        call.args = args;
        return builder;
      };
    }
    builder.select = () => builder;
    builder.eq = (column: string, value: unknown) => {
      call.filters.push([column, value]);
      return builder;
    };
    builder.is = builder.eq;
    builder.maybeSingle = () => Promise.resolve(result());
    builder.then = (resolve: (value: unknown) => unknown) => Promise.resolve(result()).then(resolve);
    return builder;
  });
  return { admin: { from }, calls };
}

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries({ token, ...values })) data.set(key, value);
  return data;
}

const atCafe = { latitude: "25.2", longitude: "55.2702", accuracy: "15" };
const staffRoom = { latitude: "25.2", longitude: "55.2725", accuracy: "15" };

beforeEach(() => {
  vi.resetAllMocks();
  afterTasks.length = 0;
  vi.mocked(getRosterEntries).mockResolvedValue([]);
  vi.mocked(getAttendanceSessions).mockResolvedValue([]);
  vi.mocked(getLateRules).mockResolvedValue({ ...DEFAULT_LATE_RULES });
  vi.mocked(closeChecklistRuns).mockResolvedValue([]);
  vi.mocked(getChecklistAlertsEnabled).mockResolvedValue(false);
  vi.mocked(resolveStaffForDevice).mockResolvedValue({ restaurantId, staffId, fullName: "Ali Khan" });
  vi.mocked(getCafeLocation).mockResolvedValue({
    cafe: { latitude: 25.2, longitude: 55.27, radiusM: 100 },
    source: "custom",
    radiusM: 100,
    custom: { latitude: 25.2, longitude: 55.27 },
    mode: "flag"
  });
});

describe("late clock-in", () => {
  // 5:15 pm in Dubai for a 5:00 pm shift.
  const now = new Date("2026-12-07T13:15:00.000Z");
  const roster = [
    { staff_id: staffId, work_date: "2026-12-07", entry_kind: "shift", start_time: "17:00:00", end_time: "23:00:00" },
    { staff_id: "other", work_date: "2026-12-07", entry_kind: "shift", start_time: "09:00:00", end_time: "17:00:00" }
  ];

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(now);
    vi.mocked(getRosterEntries).mockResolvedValue(roster as never);
    vi.mocked(getAttendanceSessions).mockResolvedValue([{ clock_in_at: now.toISOString() }] as never);
  });
  afterEach(() => vi.useRealTimers());

  it("warns the staff member and WhatsApps the owner's alert numbers", async () => {
    const { admin } = fakeAdmin({
      "restaurants.select": { data: { name: "Chai Xpress", country_code: "AE", time_zone: "Asia/Dubai", phone_country_code: "971" } }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    vi.mocked(getLateRules).mockResolvedValue({ ...DEFAULT_LATE_RULES, alertPhones: ["971500000001", "971500000002"], deductionEnabled: true });

    const result = await clockAction({}, form({ intent: "in", ...atCafe }));

    expect(result.success).toMatch(/^Clocked in at /);
    expect(result.warning).toMatch(/^You're 15 minutes late\. Your shift started at 5:00/);
    expect(result.warning).not.toContain("pay deduction");
    expect(afterTasks).toHaveLength(1);
    await afterTasks[0]();
    expect(sendRiderWhatsApp).toHaveBeenCalledTimes(2);
    expect(vi.mocked(sendRiderWhatsApp).mock.calls[0][0]).toMatchObject({ restaurantId, phone: "971500000001" });
    expect(vi.mocked(sendRiderWhatsApp).mock.calls[0][0].message).toMatch(/Chai Xpress: Ali Khan clocked in 15 min late at 5:15/);
  });

  it("does nothing for a later clock-in the same day, within the grace period, or with no numbers set", async () => {
    const { admin } = fakeAdmin({ "restaurants.select": { data: { time_zone: "Asia/Dubai" } } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);

    expect((await clockAction({}, form({ intent: "in", ...atCafe }))).warning).toBeDefined();
    await Promise.all(afterTasks.map((task) => task()));
    expect(sendRiderWhatsApp).not.toHaveBeenCalled();

    vi.mocked(getAttendanceSessions).mockResolvedValue([
      { clock_in_at: "2026-12-07T12:58:00.000Z" },
      { clock_in_at: now.toISOString() }
    ] as never);
    expect((await clockAction({}, form({ intent: "in", ...atCafe }))).warning).toBeUndefined();

    vi.mocked(getAttendanceSessions).mockResolvedValue([{ clock_in_at: now.toISOString() }] as never);
    vi.setSystemTime(new Date("2026-12-07T13:04:00.000Z"));
    vi.mocked(getAttendanceSessions).mockResolvedValue([{ clock_in_at: "2026-12-07T13:04:00.000Z" }] as never);
    expect((await clockAction({}, form({ intent: "in", ...atCafe }))).warning).toBeUndefined();
  });

  it("never fails the punch when the late check breaks", async () => {
    const { admin } = fakeAdmin();
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    vi.mocked(getRosterEntries).mockRejectedValue(new Error("down"));
    expect((await clockAction({}, form({ intent: "in", ...atCafe }))).success).toMatch(/^Clocked in/);
  });
});

describe("clockAction", () => {
  it("only works on the phone the link is locked to", async () => {
    vi.mocked(resolveStaffForDevice).mockResolvedValue(null);
    const { admin, calls } = fakeAdmin();
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);

    const result = await clockAction({}, form({ intent: "in", ...atCafe }));

    expect(result.error).toContain("isn't active on this phone");
    expect(calls).toHaveLength(0);
    expect(resolveStaffForDevice).toHaveBeenCalledWith(token, "device-secret");
  });

  it("clocks in at the cafe, scoped to the link's staff member", async () => {
    const { admin, calls } = fakeAdmin({ "restaurants.select": { data: { time_zone: "Asia/Dubai" } } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);

    const result = await clockAction({}, form({ intent: "in", ...atCafe, staff_id: "someone-else" }));

    expect(result.success).toMatch(/^Clocked in at /);
    expect(result.warning).toBeUndefined();
    const insert = calls.find((call) => call.op === "insert");
    expect(insert?.args[0]).toMatchObject({
      restaurant_id: restaurantId,
      staff_id: staffId,
      in_source: "staff_link",
      in_location_status: "inside",
      in_distance_m: 20
    });
  });

  it("records a punch from the staff room but flags it", async () => {
    const { admin, calls } = fakeAdmin();
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);

    const result = await clockAction({}, form({ intent: "in", ...staffRoom }));

    expect(result.success).toBeDefined();
    expect(result.warning).toContain("Outside the cafe");
    expect(calls.find((call) => call.op === "insert")?.args[0]).toMatchObject({ in_location_status: "outside" });
  });

  it("records a punch without location and flags it", async () => {
    const { admin, calls } = fakeAdmin();
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);

    const result = await clockAction({}, form({ intent: "in" }));

    expect(result.warning).toContain("location wasn't shared");
    expect(calls.find((call) => call.op === "insert")?.args[0]).toMatchObject({
      in_location_status: "unavailable",
      in_latitude: null
    });
  });

  it("explains a double clock-in", async () => {
    const { admin } = fakeAdmin({ "staff_attendance_sessions.insert": { error: { code: "23505" } } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    expect((await clockAction({}, form({ intent: "in", ...atCafe }))).error).toBe("You're already clocked in.");
  });

  it("clocks out the open session only", async () => {
    vi.mocked(getOpenSession).mockResolvedValue({ id: "open-1", clock_in_at: "2026-01-01T00:00:00.000Z" } as never);
    const { admin, calls } = fakeAdmin({ "staff_attendance_sessions.update": { data: [{ id: "open-1" }] } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);

    const result = await clockAction({}, form({ intent: "out", ...atCafe }));

    expect(result.success).toMatch(/^Clocked out at /);
    const update = calls.find((call) => call.op === "update");
    expect(update?.args[0]).toMatchObject({ out_source: "staff_link", out_location_status: "inside" });
    expect(update?.filters).toEqual(
      expect.arrayContaining([
        ["id", "open-1"],
        ["restaurant_id", restaurantId],
        ["staff_id", staffId],
        ["clock_out_at", null]
      ])
    );
  });

  it("refuses to clock out when not clocked in", async () => {
    vi.mocked(getOpenSession).mockResolvedValue(null);
    vi.mocked(getSupabaseAdmin).mockReturnValue(fakeAdmin().admin as never);
    expect((await clockAction({}, form({ intent: "out" }))).error).toBe("You're not clocked in.");
  });
});

describe("location rule", () => {
  const requireCafe = () =>
    vi.mocked(getCafeLocation).mockResolvedValue({
      cafe: { latitude: 25.2, longitude: 55.27, radiusM: 100 },
      source: "custom",
      radiusM: 100,
      custom: { latitude: 25.2, longitude: 55.27 },
      mode: "require"
    });

  it("flag mode still records punches away from the cafe, flagged", async () => {
    const { admin, calls } = fakeAdmin();
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    const result = await clockAction({}, form({ intent: "in", ...staffRoom }));
    expect(result.success).toBeDefined();
    expect(result.warning).toContain("Your manager will check");
    expect(calls.find((call) => call.op === "insert")?.args[0]).toMatchObject({ in_location_status: "outside" });
  });

  it("require mode refuses punches away from the cafe or without a location, and records nothing", async () => {
    requireCafe();
    const { admin, calls } = fakeAdmin();
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);

    const away = await clockAction({}, form({ intent: "in", ...staffRoom }));
    expect(away.error).toMatch(/You're about \d+ m from the cafe/);
    expect(away.blocked).toEqual({ intent: "in", reason: "outside" });

    const denied = await clockAction({}, form({ intent: "in", location_error: "denied" }));
    expect(denied.error).toContain("Chrome or Safari");
    expect(denied.blocked).toEqual({ intent: "in", reason: "no_location" });

    const vague = await clockAction({}, form({ intent: "in", latitude: "25.3", longitude: "55.27", accuracy: "5000" }));
    expect(vague.blocked).toEqual({ intent: "in", reason: "unclear" });

    expect(calls.some((call) => call.op === "insert" || call.op === "update")).toBe(false);
  });

  it("require mode lets in punches at the cafe, and imprecise fixes that could be at the cafe", async () => {
    requireCafe();
    const { admin, calls } = fakeAdmin();
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    expect((await clockAction({}, form({ intent: "in", ...atCafe }))).success).toBeDefined();
    // ~250 m away but only accurate to 300 m: could be inside, so allowed and flagged.
    const unclear = await clockAction({}, form({ intent: "in", ...staffRoom, accuracy: "300" }));
    expect(unclear.success).toBeDefined();
    expect(unclear.warning).toContain("Location unclear");
    const inserts = calls.filter((call) => call.op === "insert");
    expect(inserts.map((call) => (call.args[0] as Record<string, unknown>).in_location_status)).toEqual(["inside", "low_accuracy"]);
    // A successful punch cancels any waiting request.
    expect(calls.find((call) => call.table === "staff_clock_requests")?.args[0]).toEqual({ status: "cancelled" });
  });
});

describe("requestClockAction", () => {
  it("saves the request with the phone's location and alerts the owner", async () => {
    const { admin, calls } = fakeAdmin({
      "restaurants.select": { data: { name: "Chai Xpress", time_zone: "Asia/Dubai", phone_country_code: "971" } }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    vi.mocked(getOpenSession).mockResolvedValue(null);
    vi.mocked(getLateRules).mockResolvedValue({ ...DEFAULT_LATE_RULES, alertPhones: ["971500000001"] });

    const result = await requestClockAction({}, form({ intent: "in", ...staffRoom, note: "GPS is off" }));
    expect(result.success).toContain("Asked your manager to clock you in");
    expect(calls.find((call) => call.op === "insert")?.args[0]).toMatchObject({
      restaurant_id: restaurantId,
      staff_id: staffId,
      intent: "in",
      session_id: null,
      location_status: "outside",
      note: "GPS is off"
    });
    await Promise.all(afterTasks.map((task) => task()));
    const message = vi.mocked(sendRiderWhatsApp).mock.calls[0][0].message;
    expect(message).toMatch(/Chai Xpress: Ali Khan asked to be clocked in at .* m from the cafe/);
    expect(message).toContain("Note: GPS is off");
  });

  it("links a clock-out request to the open shift and refuses impossible or repeated requests", async () => {
    const { admin, calls } = fakeAdmin({ "staff_clock_requests.insert": { error: { code: "23505" } } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    vi.mocked(getOpenSession).mockResolvedValue({ id: "session-1" } as never);
    expect((await requestClockAction({}, form({ intent: "in" }))).error).toContain("already clocked in");
    expect((await requestClockAction({}, form({ intent: "out" }))).error).toContain("already asked");
    expect(calls.find((call) => call.op === "insert")?.args[0]).toMatchObject({
      intent: "out",
      session_id: "session-1",
      location_status: "unavailable"
    });
    vi.mocked(getOpenSession).mockResolvedValue(null);
    expect((await requestClockAction({}, form({ intent: "out" }))).error).toContain("not clocked in");
  });
});

describe("clock-in/out group posts", () => {
  const group = "120363000000000000@g.us";

  it("posts every punch to the group only, when the owner turned it on", async () => {
    const { admin } = fakeAdmin({
      "restaurants.select": { data: { name: "Chai Xpress", time_zone: "Asia/Dubai" } },
      "staff_attendance_sessions.update": { data: [{ id: "s1" }] }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    vi.mocked(sendRestaurantWhatsAppText).mockResolvedValue(true as never);
    vi.mocked(getLateRules).mockResolvedValue({
      ...DEFAULT_LATE_RULES,
      alertPhones: ["971500000001"],
      alertGroupJid: group,
      punchAlertsEnabled: true
    });

    await clockAction({}, form({ intent: "in", ...atCafe }));
    vi.mocked(getOpenSession).mockResolvedValue({ id: "s1", clock_in_at: "2020-01-01T00:00:00.000Z" } as never);
    await clockAction({}, form({ intent: "out", ...staffRoom }));
    await Promise.all(afterTasks.map((task) => task()));

    const posts = vi.mocked(sendRestaurantWhatsAppText).mock.calls;
    expect(posts).toHaveLength(2);
    expect(posts[0][1]).toBe(group);
    expect(posts[0][2]).toMatch(/^✅ Chai Xpress: Ali Khan clocked in at .* · at the cafe$/);
    expect(posts[1][2]).toMatch(/^👋 Chai Xpress: Ali Khan clocked out at .* · outside the cafe \(about \d+ m away\)$/);
    expect(sendRiderWhatsApp).not.toHaveBeenCalled();
  });

  it("posts nothing when it's off", async () => {
    const { admin } = fakeAdmin();
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    vi.mocked(getLateRules).mockResolvedValue({ ...DEFAULT_LATE_RULES, alertGroupJid: group, punchAlertsEnabled: false });
    await clockAction({}, form({ intent: "in", ...atCafe }));
    await Promise.all(afterTasks.map((task) => task()));
    expect(sendRestaurantWhatsAppText).not.toHaveBeenCalled();
  });
});

describe("closing checklist at clock-out", () => {
  const group = "120363000000000000@g.us";
  const outcome = (missed: string[]) => ({
    checklistId: "c1",
    name: "Closing",
    itemCount: 5,
    doneCount: 5 - missed.length,
    missed,
    completedAt: null
  });

  beforeEach(() => {
    vi.mocked(getOpenSession).mockResolvedValue({
      id: "s1",
      work_date: "2026-12-07",
      clock_in_at: "2020-01-01T00:00:00.000Z"
    } as never);
    const { admin } = fakeAdmin({
      "restaurants.select": { data: { name: "Chai Xpress", time_zone: "Asia/Dubai", phone_country_code: "971" } },
      "staff_attendance_sessions.update": { data: [{ id: "s1" }] }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
  });

  it("records the checklist for the closed session with the reason given", async () => {
    vi.mocked(closeChecklistRuns).mockResolvedValue([outcome(["Gas valve off"])]);

    const result = await clockAction(
      {},
      form({ intent: "out", ...atCafe, checklist_skip_reason: "  Ahmed is closing the gas  " })
    );

    expect(result.success).toMatch(/^Clocked out at .*\. Checklist: 4\/5 done\.$/);
    expect(closeChecklistRuns).toHaveBeenCalledWith(
      expect.objectContaining({
        restaurantId,
        staffId,
        sessionId: "s1",
        workDate: "2026-12-07",
        skipReason: "Ahmed is closing the gas",
        closedBy: "staff"
      })
    );
  });

  it("thanks them when everything is done, and never checks the list on clock-in", async () => {
    vi.mocked(closeChecklistRuns).mockResolvedValue([outcome([])]);
    expect((await clockAction({}, form({ intent: "out", ...atCafe }))).success).toMatch(/Checklist done, thank you\.$/);

    vi.mocked(closeChecklistRuns).mockClear();
    await clockAction({}, form({ intent: "in", ...atCafe }));
    expect(closeChecklistRuns).not.toHaveBeenCalled();
  });

  it("never fails the clock-out when the checklist can't be saved", async () => {
    vi.mocked(closeChecklistRuns).mockRejectedValue(new Error("down"));
    const result = await clockAction({}, form({ intent: "out", ...atCafe }));
    expect(result.error).toBeUndefined();
    expect(result.success).toMatch(/^Clocked out at [^.]*\.$/);
  });

  it("alerts the group and numbers about missed duties instead of the plain punch post", async () => {
    vi.mocked(closeChecklistRuns).mockResolvedValue([outcome(["Gas valve off", "Floor mopped"])]);
    vi.mocked(getChecklistAlertsEnabled).mockResolvedValue(true);
    vi.mocked(sendRestaurantWhatsAppText).mockResolvedValue(true as never);
    vi.mocked(sendRiderWhatsApp).mockResolvedValue({ delivered: true } as never);
    vi.mocked(getLateRules).mockResolvedValue({
      ...DEFAULT_LATE_RULES,
      alertPhones: ["971500000001"],
      alertGroupJid: group,
      punchAlertsEnabled: true
    });

    await clockAction({}, form({ intent: "out", ...atCafe, checklist_skip_reason: "Ran out of time" }));
    await Promise.all(afterTasks.map((task) => task()));

    const posts = vi.mocked(sendRestaurantWhatsAppText).mock.calls;
    expect(posts).toHaveLength(1);
    expect(posts[0][2]).toContain("Ali Khan clocked out at");
    expect(posts[0][2]).toContain("Closing (3/5 done). Not done: Gas valve off, Floor mopped");
    expect(posts[0][2]).toContain("Reason: Ran out of time");
    expect(vi.mocked(sendRiderWhatsApp).mock.calls[0][0]).toMatchObject({ phone: "971500000001" });
  });

  it("falls back to the plain punch post when checklist alerts are off", async () => {
    vi.mocked(closeChecklistRuns).mockResolvedValue([outcome(["Gas valve off"])]);
    vi.mocked(sendRestaurantWhatsAppText).mockResolvedValue(true as never);
    vi.mocked(getLateRules).mockResolvedValue({ ...DEFAULT_LATE_RULES, alertGroupJid: group, punchAlertsEnabled: true });

    await clockAction({}, form({ intent: "out", ...atCafe }));
    await Promise.all(afterTasks.map((task) => task()));

    const posts = vi.mocked(sendRestaurantWhatsAppText).mock.calls;
    expect(posts).toHaveLength(1);
    expect(posts[0][2]).toMatch(/^👋 Chai Xpress: Ali Khan clocked out at /);
    expect(sendRiderWhatsApp).not.toHaveBeenCalled();
  });
});

describe("clockOutEarlierAction (forgot to clock out)", () => {
  // Now: 16 Dec, 12:40 pm Dubai. Open shift from 14 Dec, 11:03 am Dubai.
  const now = new Date("2026-12-16T08:40:00.000Z");
  const open = {
    id: "83000000-0000-4000-8000-000000000001",
    staff_id: staffId,
    work_date: "2026-12-14",
    clock_in_at: "2026-12-14T07:03:00.000Z",
    clock_out_at: null
  };
  const restaurant = { name: "Chai Xpress", country_code: "AE", time_zone: "Asia/Dubai", phone_country_code: "971" };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(now);
    vi.mocked(getOpenSession).mockResolvedValue(open as never);
  });
  afterEach(() => vi.useRealTimers());

  it("closes the shift at the time they left, logs it and tells the managers", async () => {
    const { admin, calls } = fakeAdmin({
      "restaurants.select": { data: restaurant },
      "staff_attendance_sessions.update": { data: [{ id: open.id }] }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    vi.mocked(getLateRules).mockResolvedValue({ ...DEFAULT_LATE_RULES, alertPhones: ["971500000001"] });

    const result = await clockOutEarlierAction({}, form({ left_at: "2026-12-14T23:00" }));

    expect(result.error).toBeUndefined();
    expect(result.success).toMatch(/^Clocked out at 11:00.PM on 14 Dec\./);
    const update = calls.find((c) => c.table === "staff_attendance_sessions" && c.op === "update");
    expect(update?.args[0]).toEqual({ clock_out_at: "2026-12-14T19:00:00.000Z", out_source: "staff_link" });
    expect(update?.filters).toEqual(
      expect.arrayContaining([["id", open.id], ["restaurant_id", restaurantId], ["staff_id", staffId], ["clock_out_at", null]])
    );
    expect(calls.find((c) => c.table === "staff_attendance_corrections")?.args[0]).toMatchObject({
      restaurant_id: restaurantId,
      staff_id: staffId,
      session_id: open.id,
      action: "clocked_out",
      new_clock_out_at: "2026-12-14T19:00:00.000Z",
      corrected_by_user_id: null
    });
    expect(vi.mocked(closeChecklistRuns).mock.calls[0][0]).toMatchObject({
      sessionId: open.id,
      closedAt: "2026-12-14T19:00:00.000Z",
      skipReason: "Forgot to clock out"
    });
    await Promise.all(afterTasks.map((task) => task()));
    expect(sendRiderWhatsApp).toHaveBeenCalledTimes(1);
    expect(vi.mocked(sendRiderWhatsApp).mock.calls[0][0].message).toContain("Ali Khan forgot to clock out (14 Dec, in at 11:03");
  });

  it("refuses a time before clock-in, in the future, or when not clocked in", async () => {
    const { admin, calls } = fakeAdmin({ "restaurants.select": { data: restaurant } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);

    expect((await clockOutEarlierAction({}, form({ left_at: "2026-12-14T10:00" }))).error).toContain("before you clocked in");
    expect((await clockOutEarlierAction({}, form({ left_at: "2026-12-16T18:00" }))).error).toContain("future");
    expect((await clockOutEarlierAction({}, form({ left_at: "" }))).error).toContain("Enter the date");
    vi.mocked(getOpenSession).mockResolvedValue(null);
    expect((await clockOutEarlierAction({}, form({ left_at: "2026-12-14T23:00" }))).error).toContain("not clocked in");
    expect(calls.some((c) => c.op === "update" || c.op === "insert")).toBe(false);
  });

  it("only works on the phone the link is locked to", async () => {
    vi.mocked(resolveStaffForDevice).mockResolvedValue(null);
    vi.mocked(getSupabaseAdmin).mockReturnValue(fakeAdmin().admin as never);
    expect((await clockOutEarlierAction({}, form({ left_at: "2026-12-14T23:00" }))).error).toContain("isn't active");
  });
});
