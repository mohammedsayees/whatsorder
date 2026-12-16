import { beforeEach, describe, expect, it, vi } from "vitest";

import { getSupabaseAdmin } from "@/lib/supabase";
import { getLateRules, getOpenSessions } from "@/lib/staff-attendance-data";
import { getRosterEntries } from "@/lib/staff-roster-data";
import { closeChecklistRuns } from "@/lib/staff-checklist-data";
import { sendStaffAlert, staffAlertHasTargets } from "@/lib/staff-alerts";
import { DEFAULT_LATE_RULES } from "@/lib/staff-late";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase", () => ({ getSupabaseAdmin: vi.fn() }));
vi.mock("@/lib/staff-attendance-data", () => ({ getLateRules: vi.fn(), getOpenSessions: vi.fn() }));
vi.mock("@/lib/staff-roster-data", () => ({ getRosterEntries: vi.fn() }));
vi.mock("@/lib/staff-checklist-data", () => ({ closeChecklistRuns: vi.fn() }));
vi.mock("@/lib/staff-alerts", () => ({ sendStaffAlert: vi.fn(), staffAlertHasTargets: vi.fn() }));

import { getAutoClockOutHours, runAutoClockOut } from "./staff-auto-clock-out";

const restaurantId = "23000000-0000-0000-0000-000000000001";
type Call = { table: string; op: string; args: unknown[]; filters: [string, unknown][] };

function fakeAdmin(results: Record<string, { data?: unknown; error?: unknown }>) {
  const calls: Call[] = [];
  const from = vi.fn((table: string) => {
    const call: Call = { table, op: "select", args: [], filters: [] };
    calls.push(call);
    const result = () => results[`${table}.${call.op}`] ?? { data: null, error: null };
    const builder: Record<string, unknown> = {};
    for (const op of ["insert", "update", "upsert"]) {
      builder[op] = (...args: unknown[]) => {
        call.op = op;
        call.args = args;
        return builder;
      };
    }
    builder.select = () => builder;
    for (const filter of ["eq", "is", "in"]) {
      builder[filter] = (column: string, value: unknown) => {
        call.filters.push([column, value]);
        return builder;
      };
    }
    builder.maybeSingle = () => Promise.resolve(result());
    builder.then = (resolve: (value: unknown) => unknown) => Promise.resolve(result()).then(resolve);
    return builder;
  });
  return { admin: { from }, calls };
}

const open = {
  id: "83000000-0000-4000-8000-000000000001",
  staff_id: "63000000-0000-4000-8000-000000000001",
  work_date: "2026-12-15",
  clock_in_at: "2026-12-15T13:07:00.000Z",
  clock_out_at: null
};
const night = { staff_id: open.staff_id, work_date: "2026-12-15", entry_kind: "shift", start_time: "16:00:00", end_time: "04:00:00" };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getOpenSessions).mockResolvedValue([open] as never);
  vi.mocked(getRosterEntries).mockResolvedValue([night] as never);
  vi.mocked(getLateRules).mockResolvedValue({ ...DEFAULT_LATE_RULES, alertPhones: ["971500000001"] });
  vi.mocked(staffAlertHasTargets).mockResolvedValue(true);
  vi.mocked(closeChecklistRuns).mockResolvedValue([]);
});

describe("runAutoClockOut", () => {
  it("closes the shift at the rostered end, logs it, closes checklists and alerts once", async () => {
    const { admin, calls } = fakeAdmin({
      "staff_attendance_settings.select": { data: { auto_clock_out_hours: 6 } },
      "restaurants.select": { data: { name: "Chai Xpress", country_code: "AE", time_zone: "Asia/Dubai" } },
      "staff_members.select": { data: [{ id: open.staff_id, full_name: "Hannan" }] },
      "staff_attendance_sessions.update": { data: [{ id: open.id }] }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);

    expect(await runAutoClockOut(restaurantId, "2026-12-16T06:30:00.000Z")).toEqual({ closed: 1 });

    const update = calls.find((c) => c.table === "staff_attendance_sessions" && c.op === "update");
    expect(update?.args[0]).toEqual({ clock_out_at: "2026-12-16T00:00:00.000Z", out_source: "auto" });
    expect(update?.filters).toEqual(
      expect.arrayContaining([["id", open.id], ["restaurant_id", restaurantId], ["clock_out_at", null]])
    );
    expect(calls.find((c) => c.table === "staff_attendance_corrections")?.args[0]).toMatchObject({
      restaurant_id: restaurantId,
      action: "clocked_out",
      new_clock_out_at: "2026-12-16T00:00:00.000Z",
      corrected_by_user_id: null
    });
    expect(vi.mocked(closeChecklistRuns).mock.calls[0][0]).toMatchObject({ closedAt: "2026-12-16T00:00:00.000Z" });
    expect(vi.mocked(sendStaffAlert).mock.calls[0][0].message).toContain("Hannan didn't clock out");
    expect(vi.mocked(sendStaffAlert).mock.calls[0][0].team).toMatchObject({ dedupeKey: `auto_clock_out:${open.id}`, onlyOnce: true });
  });

  it("does nothing before the hours are up, when off, or when another run already closed it", async () => {
    const settings = { data: { auto_clock_out_hours: 6 } };
    let fake = fakeAdmin({ "staff_attendance_settings.select": settings, "restaurants.select": { data: { time_zone: "Asia/Dubai" } } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(fake.admin as never);
    expect(await runAutoClockOut(restaurantId, "2026-12-16T03:17:00.000Z")).toEqual({ closed: 0 });

    fake = fakeAdmin({ "staff_attendance_settings.select": { data: { auto_clock_out_hours: null } } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(fake.admin as never);
    expect(await runAutoClockOut(restaurantId, "2026-12-17T00:00:00.000Z")).toEqual({ closed: 0, skipped: "disabled" });

    fake = fakeAdmin({
      "staff_attendance_settings.select": settings,
      "restaurants.select": { data: { time_zone: "Asia/Dubai" } },
      "staff_attendance_sessions.update": { data: [] }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(fake.admin as never);
    expect(await runAutoClockOut(restaurantId, "2026-12-17T00:00:00.000Z")).toEqual({ closed: 0 });
    expect(fake.calls.some((c) => c.table === "staff_attendance_corrections")).toBe(false);
    expect(sendStaffAlert).not.toHaveBeenCalled();
  });
});

describe("getAutoClockOutHours", () => {
  it("defaults to 6 with no settings row and reads errors as off", async () => {
    vi.mocked(getSupabaseAdmin).mockReturnValue(fakeAdmin({}).admin as never);
    expect(await getAutoClockOutHours(restaurantId)).toBe(6);
    vi.mocked(getSupabaseAdmin).mockReturnValue(
      fakeAdmin({ "staff_attendance_settings.select": { error: { message: "column missing" } } }).admin as never
    );
    expect(await getAutoClockOutHours(restaurantId)).toBeNull();
  });
});
