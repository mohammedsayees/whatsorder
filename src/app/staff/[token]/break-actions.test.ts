import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getSupabaseAdmin } from "@/lib/supabase";
import { resolveStaffForDevice } from "@/lib/staff-portal-data";
import { getLateRules, getOpenSession } from "@/lib/staff-attendance-data";
import { getBreakSettings, getOpenBreak, getStaffAtCafe } from "@/lib/staff-breaks-data";
import { getRosterEntries } from "@/lib/staff-roster-data";
import { sendStaffAlert } from "@/lib/staff-alerts";
import { DEFAULT_LATE_RULES } from "@/lib/staff-late";
import { DEFAULT_BREAK_SETTINGS } from "@/lib/staff-breaks";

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
vi.mock("@/lib/staff-attendance-data", () => ({ getLateRules: vi.fn(), getOpenSession: vi.fn() }));
vi.mock("@/lib/staff-breaks-data", () => ({
  BREAK_COLUMNS: "*",
  getBreakSettings: vi.fn(),
  getOpenBreak: vi.fn(),
  getStaffAtCafe: vi.fn()
}));
vi.mock("@/lib/staff-roster-data", () => ({ getRosterEntries: vi.fn() }));
vi.mock("@/lib/staff-alerts", () => ({
  sendStaffAlert: vi.fn(),
  staffAlertHasTargets: vi.fn(
    async (_restaurantId: string, rules: { alertPhones: string[]; alertGroupJid: string | null }) =>
      Boolean(rules.alertGroupJid) || rules.alertPhones.length > 0
  )
}));
const afterTasks: Array<() => Promise<void>> = [];
vi.mock("next/server", () => ({ after: (task: () => Promise<void>) => afterTasks.push(task) }));

import { endBreakAction, startBreakAction } from "./break-actions";

const restaurantId = "23000000-0000-0000-0000-000000000001";
const staffId = "63000000-0000-4000-8000-000000000001";
const sessionId = "73000000-0000-4000-8000-000000000001";
const token = "A".repeat(32);
const groupJid = "120363000000000000@g.us";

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

const restaurantRow = { data: { name: "Chai Xpress", country_code: "AE", time_zone: "Asia/Dubai" } };
// 3:10 pm in Dubai.
const now = new Date("2026-12-12T11:10:00.000Z");

beforeEach(() => {
  vi.resetAllMocks();
  afterTasks.length = 0;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now);
  vi.mocked(resolveStaffForDevice).mockResolvedValue({ restaurantId, staffId, fullName: "Ali" });
  vi.mocked(getOpenSession).mockResolvedValue({ id: sessionId, work_date: "2026-12-12" } as never);
  vi.mocked(getStaffAtCafe).mockResolvedValue(["Sara"]);
  vi.mocked(getBreakSettings).mockResolvedValue({ ...DEFAULT_BREAK_SETTINGS });
  vi.mocked(getLateRules).mockResolvedValue({ ...DEFAULT_LATE_RULES, alertGroupJid: groupJid, alertPhones: ["971500000001"] });
  vi.mocked(getRosterEntries).mockResolvedValue([]);
  vi.mocked(sendStaffAlert).mockResolvedValue({ sent: 1, failed: 0, recorded: false });
});
afterEach(() => vi.useRealTimers());

describe("startBreakAction", () => {
  it("needs an open shift", async () => {
    vi.mocked(getSupabaseAdmin).mockReturnValue(fakeAdmin().admin as never);
    vi.mocked(getOpenSession).mockResolvedValue(null);
    expect(await startBreakAction({}, form({ kind: "break" }))).toEqual({ error: "Clock in first." });
  });

  it("asks an errand for where they're going", async () => {
    vi.mocked(getSupabaseAdmin).mockReturnValue(fakeAdmin().admin as never);
    expect(await startBreakAction({}, form({ kind: "errand" }))).toEqual({ error: "Say where you're going." });
  });

  it("asks first when no one else would be at the cafe, and records nothing", async () => {
    const { admin, calls } = fakeAdmin();
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    vi.mocked(getStaffAtCafe).mockResolvedValue([]);
    const state = await startBreakAction({}, form({ kind: "break" }));
    expect(state.confirmAlone).toMatchObject({ kind: "break", reason: null });
    expect(calls.some((call) => call.op === "insert")).toBe(false);
  });

  it("starts the break with the rostered break left and tells the group who is still on shift", async () => {
    const { admin, calls } = fakeAdmin({
      "restaurants.select": restaurantRow,
      "staff_attendance_breaks.select": { data: [{ started_at: "2026-12-12T09:00:00.000Z", ended_at: "2026-12-12T09:20:00.000Z" }] }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    vi.mocked(getRosterEntries).mockResolvedValue([
      { staff_id: staffId, entry_kind: "shift", break_minutes: 45 },
      { staff_id: "someone-else", entry_kind: "shift", break_minutes: 60 }
    ] as never);

    const state = await startBreakAction({}, form({ kind: "break", reason: "ignored for breaks" }));
    expect(state.success).toContain("Break started at 3:10");
    const insert = calls.find((call) => call.op === "insert");
    expect(insert?.args[0]).toMatchObject({
      restaurant_id: restaurantId,
      staff_id: staffId,
      session_id: sessionId,
      kind: "break",
      reason: null,
      allowance_minutes: 25,
      started_at: now.toISOString()
    });

    expect(afterTasks).toHaveLength(1);
    await afterTasks[0]();
    expect(sendStaffAlert).toHaveBeenCalledWith({
      restaurantId,
      // Group only: the alert numbers aren't pinged for every break.
      rules: { alertPhones: [], alertGroupJid: groupJid },
      message: expect.stringMatching(/^☕ Chai Xpress: Ali on break at 3:10 .*\(25 min\) · still on shift: Sara$/),
      // Also on the staff page of linked owners/managers, never about themselves.
      team: {
        kind: "break",
        title: expect.stringMatching(/^☕ Ali went on a break at 3:10/),
        subjectStaffId: expect.any(String),
        restaurantName: "Chai Xpress"
      }
    });
  });

  it("posts an unattended cafe even when only over-time alerts are on, but not an ordinary break", async () => {
    const { admin } = fakeAdmin({ "restaurants.select": restaurantRow });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    vi.mocked(getBreakSettings).mockResolvedValue({ ...DEFAULT_BREAK_SETTINGS, alertsMode: "overrun" });

    await startBreakAction({}, form({ kind: "errand", reason: "Buying supplies" }));
    expect(afterTasks).toHaveLength(0);

    vi.mocked(getStaffAtCafe).mockResolvedValue([]);
    await startBreakAction({}, form({ kind: "errand", reason: "Buying supplies", confirm_alone: "yes" }));
    expect(afterTasks).toHaveLength(1);
    await afterTasks[0]();
    expect(vi.mocked(sendStaffAlert).mock.calls[0][0].message).toContain("⚠️ no one else at the cafe");
  });

  it("starts a delivery trip with an optional destination and the delivery allowance", async () => {
    const { admin, calls } = fakeAdmin({ "restaurants.select": restaurantRow });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);

    const state = await startBreakAction({}, form({ kind: "delivery" }));
    expect(state.success).toContain("Delivery started at 3:10");
    expect(calls.find((call) => call.op === "insert")?.args[0]).toMatchObject({ kind: "delivery", reason: null, allowance_minutes: 30 });

    await startBreakAction({}, form({ kind: "delivery", reason: "Al Nahda" }));
    expect(calls.filter((call) => call.op === "insert")[1]?.args[0]).toMatchObject({ kind: "delivery", reason: "Al Nahda" });
    await afterTasks[1]();
    expect(vi.mocked(sendStaffAlert).mock.calls[0][0].message).toMatch(/^🛵 Chai Xpress: Ali out for delivery \(Al Nahda\) at 3:10 .*\(30 min\)/);
  });

  it("refuses a second break", async () => {
    const { admin } = fakeAdmin({ "staff_attendance_breaks.insert": { error: { code: "23505" } } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    expect(await startBreakAction({}, form({ kind: "break" }))).toEqual({ error: "You're already on a break." });
  });
});

describe("endBreakAction", () => {
  const openBreak = {
    id: "b1",
    staff_id: staffId,
    session_id: sessionId,
    kind: "break" as const,
    reason: null,
    allowance_minutes: 15,
    started_at: "2026-12-12T10:40:00.000Z",
    ended_at: null,
    ended_by: null,
    overrun_alerted_at: null
  };

  it("ends the break and posts how long it took and how far over", async () => {
    const { admin, calls } = fakeAdmin({
      "restaurants.select": restaurantRow,
      "staff_attendance_breaks.update": { data: [openBreak] }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    vi.mocked(getOpenBreak).mockResolvedValue(openBreak);

    const state = await endBreakAction({}, form({}));
    expect(state).toEqual({ success: "Welcome back. Break: 30 min." });
    const update = calls.find((call) => call.op === "update");
    expect(update?.args[0]).toEqual({ ended_at: now.toISOString(), ended_by: "staff" });
    expect(update?.filters).toEqual(
      expect.arrayContaining([
        ["id", "b1"],
        ["restaurant_id", restaurantId],
        ["staff_id", staffId],
        ["ended_at", null]
      ])
    );
    await afterTasks[0]();
    expect(vi.mocked(sendStaffAlert).mock.calls[0][0].message).toMatch(/back from break at 3:10 .*\(30 min\) · 15 min over$/);
  });

  it("stays quiet in over-time-only mode unless an over-time alert already went out", async () => {
    const { admin } = fakeAdmin({
      "restaurants.select": restaurantRow,
      "staff_attendance_breaks.update": { data: [openBreak] }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    vi.mocked(getOpenBreak).mockResolvedValue(openBreak);
    vi.mocked(getBreakSettings).mockResolvedValue({ ...DEFAULT_BREAK_SETTINGS, alertsMode: "overrun" });
    await endBreakAction({}, form({}));
    expect(afterTasks).toHaveLength(0);
  });

  it("says so when not on a break", async () => {
    vi.mocked(getSupabaseAdmin).mockReturnValue(fakeAdmin().admin as never);
    vi.mocked(getOpenBreak).mockResolvedValue(null);
    expect(await endBreakAction({}, form({}))).toEqual({ error: "You're not on a break." });
  });
});
