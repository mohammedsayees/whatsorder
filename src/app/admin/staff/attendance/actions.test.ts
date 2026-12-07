import { beforeEach, describe, expect, it, vi } from "vitest";

import { getSupabaseAdmin } from "@/lib/supabase";
import { requireRestaurantRole } from "@/lib/super-admin-auth";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ getSupabaseAdmin: vi.fn() }));
vi.mock("@/lib/super-admin-auth", () => ({ requireRestaurantRole: vi.fn() }));

import {
  addAttendanceSessionAction,
  editAttendanceSessionAction,
  removeAttendanceSessionAction,
  saveAttendanceSettingsAction,
  saveLateRulesAction
} from "./actions";

const restaurantId = "23000000-0000-0000-0000-000000000001";
const staffId = "63000000-0000-4000-8000-000000000001";
const sessionId = "83000000-0000-4000-8000-000000000001";

type Call = { table: string; op: string; args: unknown[]; filters: [string, unknown][] };

function fakeAdmin(results: Record<string, { data?: unknown; error?: unknown }> = {}) {
  const calls: Call[] = [];
  const from = vi.fn((table: string) => {
    const call: Call = { table, op: "select", args: [], filters: [] };
    calls.push(call);
    const result = () => results[`${table}.${call.op}`] ?? { data: null, error: null };
    const builder: Record<string, unknown> = {};
    for (const op of ["insert", "update", "upsert", "delete"]) {
      builder[op] = (...args: unknown[]) => {
        call.op = op;
        call.args = args;
        return builder;
      };
    }
    for (const passthrough of ["select", "gte", "lte"]) builder[passthrough] = () => builder;
    builder.eq = (column: string, value: unknown) => {
      call.filters.push([column, value]);
      return builder;
    };
    builder.maybeSingle = () => Promise.resolve(result());
    builder.single = () => Promise.resolve(result());
    // Awaiting a select (a list read) can be given its own result via "<table>.list".
    const listResult = () =>
      call.op === "select" && results[`${table}.list`] ? results[`${table}.list`] : result();
    builder.then = (resolve: (value: unknown) => unknown) => Promise.resolve(listResult()).then(resolve);
    return builder;
  });
  return { admin: { from }, calls };
}

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

const existing = {
  id: sessionId,
  staff_id: staffId,
  work_date: "2026-12-01",
  clock_in_at: "2026-12-01T03:00:00.000Z",
  clock_out_at: null,
  in_source: "staff_link",
  out_source: null
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(requireRestaurantRole).mockResolvedValue({
    restaurantId,
    userId: "user-1",
    role: "manager",
    restaurant: { id: restaurantId, name: "Chai Xpress", country_code: "AE", time_zone: "Asia/Dubai" }
  } as never);
});

describe("addAttendanceSessionAction", () => {
  const values = {
    staff_id: staffId,
    clock_in: "2026-12-02T07:00",
    clock_out: "2026-12-02T15:00",
    reason: "Forgot to clock in"
  };

  it("adds a manager session in restaurant time and logs the reason", async () => {
    const { admin, calls } = fakeAdmin({
      "staff_members.select": { data: { id: staffId, joining_date: "2025-01-01", leaving_date: null } },
      "staff_attendance_sessions.list": { data: [] },
      "staff_attendance_sessions.insert": { data: { id: sessionId } }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);

    const result = await addAttendanceSessionAction({}, form(values));

    expect(result.success).toBe("Attendance added.");
    expect(calls.find((c) => c.table === "staff_attendance_sessions" && c.op === "insert")?.args[0]).toMatchObject({
      restaurant_id: restaurantId,
      staff_id: staffId,
      work_date: "2026-12-02",
      clock_in_at: "2026-12-02T03:00:00.000Z",
      clock_out_at: "2026-12-02T11:00:00.000Z",
      in_source: "manager",
      out_source: "manager"
    });
    expect(calls.find((c) => c.table === "staff_attendance_corrections")?.args[0]).toMatchObject({
      restaurant_id: restaurantId,
      session_id: sessionId,
      action: "added",
      reason: "Forgot to clock in",
      corrected_by_user_id: "user-1"
    });
  });

  it("requires a reason and rejects overlaps", async () => {
    vi.mocked(getSupabaseAdmin).mockReturnValue(fakeAdmin().admin as never);
    expect((await addAttendanceSessionAction({}, form({ ...values, reason: "" }))).error).toContain("reason");

    const { admin, calls } = fakeAdmin({
      "staff_members.select": { data: { id: staffId, joining_date: "2025-01-01", leaving_date: null } },
      "staff_attendance_sessions.list": {
        data: [{ ...existing, clock_in_at: "2026-12-02T05:00:00.000Z", clock_out_at: "2026-12-02T06:00:00.000Z" }]
      }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    expect((await addAttendanceSessionAction({}, form(values))).error).toContain("overlaps");
    expect(calls.some((c) => c.op === "insert")).toBe(false);
  });

  it("rejects clock-out before clock-in", async () => {
    vi.mocked(getSupabaseAdmin).mockReturnValue(fakeAdmin().admin as never);
    const result = await addAttendanceSessionAction({}, form({ ...values, clock_out: "2026-12-02T06:00" }));
    expect(result.error).toContain("after clock-in");
  });
});

describe("editAttendanceSessionAction", () => {
  it("clocks out a forgotten session and logs old and new times", async () => {
    const { admin, calls } = fakeAdmin({
      "staff_attendance_sessions.select": { data: existing },
      "staff_attendance_sessions.list": { data: [existing] }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);

    const result = await editAttendanceSessionAction(
      {},
      form({ session_id: sessionId, clock_in: "2026-12-01T07:00", clock_out: "2026-12-01T15:00", reason: "Forgot" })
    );

    expect(result.success).toBe("Saved.");
    const update = calls.find((c) => c.table === "staff_attendance_sessions" && c.op === "update");
    expect(update?.args[0]).toMatchObject({ clock_out_at: "2026-12-01T11:00:00.000Z", out_source: "manager" });
    expect(update?.filters).toEqual(expect.arrayContaining([["restaurant_id", restaurantId]]));
    expect(calls.find((c) => c.table === "staff_attendance_corrections")?.args[0]).toMatchObject({
      action: "clocked_out",
      old_clock_out_at: null,
      new_clock_out_at: "2026-12-01T11:00:00.000Z",
      reason: "Forgot"
    });
  });

  it("won't reopen a finished session", async () => {
    vi.mocked(getSupabaseAdmin).mockReturnValue(
      fakeAdmin({
        "staff_attendance_sessions.select": { data: { ...existing, clock_out_at: "2026-12-01T11:00:00.000Z" } }
      }).admin as never
    );
    const result = await editAttendanceSessionAction(
      {},
      form({ session_id: sessionId, clock_in: "2026-12-01T07:00", clock_out: "", reason: "x" })
    );
    expect(result.error).toContain("can't be reopened");
  });
});

describe("removeAttendanceSessionAction", () => {
  it("deletes within the tenant and keeps a log", async () => {
    const { admin, calls } = fakeAdmin({ "staff_attendance_sessions.delete": { data: [existing] } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);

    const result = await removeAttendanceSessionAction({}, form({ session_id: sessionId, reason: "Clocked in by mistake" }));

    expect(result.success).toBe("Removed.");
    expect(calls.find((c) => c.op === "delete")?.filters).toEqual(
      expect.arrayContaining([["id", sessionId], ["restaurant_id", restaurantId]])
    );
    expect(calls.find((c) => c.table === "staff_attendance_corrections")?.args[0]).toMatchObject({
      action: "removed",
      old_clock_in_at: existing.clock_in_at
    });
  });
});

describe("saveAttendanceSettingsAction", () => {
  it("saves the cafe point and radius; rejects silly radii", async () => {
    const { admin, calls } = fakeAdmin();
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    expect(
      (await saveAttendanceSettingsAction({}, form({ latitude: "25.2", longitude: "55.27", radius_m: "100" }))).success
    ).toBeDefined();
    expect(calls[0].args[0]).toMatchObject({ restaurant_id: restaurantId, latitude: 25.2, longitude: 55.27, radius_m: 100 });
    expect(
      (await saveAttendanceSettingsAction({}, form({ latitude: "", longitude: "", radius_m: "5" }))).error
    ).toContain("between 25 and 2000");
  });
});

describe("saveLateRulesAction", () => {
  const values = {
    alert_minutes: "5",
    alert_group_jid: "120363012345678901@g.us",
    alert_group_name: "Chai staff",
    no_show_enabled: "on",
    no_show_minutes: "20",
    deduction_enabled: "on",
    deduction_after_minutes: "15",
    deduction_count: "3",
    deduction_days: "0.5",
    deduction_repeats: "on"
  };

  it("is owner-only and saves the rules for this restaurant", async () => {
    const { admin, calls } = fakeAdmin();
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    const data = form(values);
    data.append("alert_phone", "050 123 4567");
    data.append("alert_phone", "");

    const result = await saveLateRulesAction({}, data);

    expect(requireRestaurantRole).toHaveBeenCalledWith(["restaurant_admin", "owner"]);
    expect(result).toEqual({ success: "Late rules saved." });
    const upsert = calls.find((call) => call.op === "upsert");
    expect(upsert?.args[0]).toMatchObject({
      restaurant_id: restaurantId,
      late_alert_phones: ["971501234567"],
      late_alert_group_jid: "120363012345678901@g.us",
      late_alert_group_name: "Chai staff",
      no_show_alerts_enabled: true,
      no_show_alert_minutes: 20,
      late_deduction_enabled: true,
      late_deduction_after_minutes: 15,
      late_deduction_count: 3,
      late_deduction_days: 0.5,
      late_deduction_repeats: true
    });
    expect(upsert?.args[0]).not.toHaveProperty("latitude");
    expect(upsert?.args[1]).toEqual({ onConflict: "restaurant_id" });
  });

  it("rejects invalid rules without saving", async () => {
    const { admin, calls } = fakeAdmin();
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    const result = await saveLateRulesAction({}, form({ ...values, deduction_days: "0.2" }));
    expect(result.error).toBeTruthy();
    expect(calls).toHaveLength(0);
  });
});
