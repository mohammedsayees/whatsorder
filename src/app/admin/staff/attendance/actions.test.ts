import { beforeEach, describe, expect, it, vi } from "vitest";

import { getSupabaseAdmin } from "@/lib/supabase";
import { requireRestaurantRole } from "@/lib/super-admin-auth";
import { closeChecklistRuns } from "@/lib/staff-checklist-data";
import { sendStaffAlert } from "@/lib/staff-alerts";
import { getLateRules } from "@/lib/staff-attendance-data";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ getSupabaseAdmin: vi.fn() }));
vi.mock("@/lib/super-admin-auth", () => ({ requireRestaurantRole: vi.fn() }));
vi.mock("@/lib/staff-checklist-data", () => ({ closeChecklistRuns: vi.fn() }));
vi.mock("@/lib/staff-alerts", () => ({ sendStaffAlert: vi.fn() }));
vi.mock("@/lib/staff-attendance-data", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/staff-attendance-data")>()),
  getLateRules: vi.fn()
}));

import {
  addAttendanceSessionAction,
  decideClockRequestAction,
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
    for (const passthrough of ["select", "gte", "lte", "lt", "is", "or", "order", "limit"]) builder[passthrough] = () => builder;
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

  it("names the clashing shift, e.g. a forgotten clock-out from days before", async () => {
    const { admin, calls } = fakeAdmin({
      "staff_members.select": { data: { id: staffId, joining_date: "2025-01-01", leaving_date: null } },
      "staff_attendance_sessions.list": {
        data: [
          {
            ...existing,
            work_date: "2026-11-30",
            clock_in_at: "2026-11-30T07:03:00.000Z",
            clock_out_at: "2026-12-03T08:40:00.000Z"
          }
        ]
      }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    const error = (await addAttendanceSessionAction({}, form(values))).error ?? "";
    expect(error).toContain("30 Nov shift");
    expect(error).toContain("Fix");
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
      "staff_attendance_sessions.update": { data: { id: sessionId } },
      "staff_attendance_sessions.list": { data: [existing] }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);

    const result = await editAttendanceSessionAction(
      {},
      form({ session_id: sessionId, clock_in: "2026-12-01T07:00", clock_out: "2026-12-01T15:00", reason: "Forgot" })
    );

    expect(result.success).toBe("Clocked out.");
    expect(sendStaffAlert).not.toHaveBeenCalled();
    const update = calls.find((c) => c.table === "staff_attendance_sessions" && c.op === "update");
    expect(update?.args[0]).toMatchObject({ clock_out_at: "2026-12-01T11:00:00.000Z", out_source: "manager" });
    expect(update?.filters).toEqual(expect.arrayContaining([["restaurant_id", restaurantId]]));
    expect(calls.find((c) => c.table === "staff_attendance_corrections")?.args[0]).toMatchObject({
      action: "clocked_out",
      old_clock_out_at: null,
      new_clock_out_at: "2026-12-01T11:00:00.000Z",
      reason: "Forgot"
    });
    expect(closeChecklistRuns).toHaveBeenCalledWith({
      restaurantId,
      staffId: existing.staff_id,
      sessionId,
      workDate: "2026-12-01",
      clockInAt: existing.clock_in_at,
      closedAt: "2026-12-01T11:00:00.000Z",
      skipReason: null,
      closedBy: "manager"
    });
  });

  it("can remind the alert group after clocking someone out", async () => {
    const { admin } = fakeAdmin({
      "staff_attendance_sessions.select": { data: existing },
      "staff_attendance_sessions.update": { data: { id: sessionId } },
      "staff_attendance_sessions.list": { data: [existing] },
      "staff_members.select": {
        data: { id: staffId, full_name: "Shahul", phone: "", status: "active", joining_date: "2025-01-01", leaving_date: null }
      }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    vi.mocked(getLateRules).mockResolvedValue({ alertPhones: [], alertGroupJid: "120363000000000000@g.us" } as never);
    vi.mocked(sendStaffAlert).mockResolvedValue({ sent: 1, failed: 0, recorded: true });

    const result = await editAttendanceSessionAction(
      {},
      form({
        session_id: sessionId,
        clock_in: "2026-12-01T07:00",
        clock_out: "2026-12-01T15:00",
        reason: "Forgot to clock out",
        notify_group: "on"
      })
    );

    expect(result.success).toBe("Clocked out. Reminder sent to the staff group.");
    const sent = vi.mocked(sendStaffAlert).mock.calls[0][0];
    expect(sent.restaurantId).toBe(restaurantId);
    expect(sent.message).toContain("Shahul forgot to clock out (1 Dec");
    expect(sent.message).toContain("A manager clocked them out");
    expect(sent.team).toMatchObject({ kind: "punch", subjectStaffId: staffId, title: "⏰ Shahul forgot to clock out" });
  });

  it("says so when no alert group is set up", async () => {
    const { admin } = fakeAdmin({
      "staff_attendance_sessions.select": { data: existing },
      "staff_attendance_sessions.update": { data: { id: sessionId } },
      "staff_attendance_sessions.list": { data: [existing] }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    vi.mocked(getLateRules).mockResolvedValue({ alertPhones: [], alertGroupJid: null } as never);
    vi.mocked(sendStaffAlert).mockResolvedValue({ sent: 0, failed: 0, recorded: true });

    const result = await editAttendanceSessionAction(
      {},
      form({ session_id: sessionId, clock_in: "2026-12-01T07:00", clock_out: "2026-12-01T15:00", reason: "x", notify_group: "on" })
    );
    expect(result.success).toContain("No WhatsApp alert group is set up");
  });

  it("uses the server time and original clock-in for one-tap clock-out", async () => {
    const current = { ...existing, clock_in_at: new Date(Date.now() - 3600000).toISOString() };
    const { admin, calls } = fakeAdmin({
      "staff_attendance_sessions.select": { data: current },
      "staff_attendance_sessions.update": { data: { id: sessionId } },
      "staff_attendance_sessions.list": { data: [current] }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    const start = Date.now();
    const result = await editAttendanceSessionAction({}, form({
      session_id: sessionId, clock_out_now: "yes", clock_in: "2000-01-01T00:00", clock_out: "2000-01-01T01:00"
    }));
    expect(result.success).toBe("Clocked out.");
    const write = calls.find(c => c.op === "update")!;
    const values = write.args[0] as { clock_in_at: string; clock_out_at: string };
    expect(values.clock_in_at).toBe(current.clock_in_at);
    expect(Date.parse(values.clock_out_at)).toBeGreaterThanOrEqual(start);
    expect(write.filters).toContainEqual(["restaurant_id", restaurantId]);
    expect(sendStaffAlert).not.toHaveBeenCalled();
  });

  it("does not audit or notify twice if the employee clocks out first", async () => {
    const current = { ...existing, clock_in_at: new Date(Date.now() - 3600000).toISOString() };
    const { admin, calls } = fakeAdmin({
      "staff_attendance_sessions.select": { data: current },
      "staff_attendance_sessions.list": { data: [current] },
      "staff_attendance_sessions.update": { data: null }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    const result = await editAttendanceSessionAction({}, form({ session_id: sessionId, clock_out_now: "yes" }));
    expect(result.error).toContain("Attendance changed");
    expect(calls.some(c => c.table === "staff_attendance_corrections")).toBe(false);
    expect(closeChecklistRuns).not.toHaveBeenCalled();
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

    expect(requireRestaurantRole).toHaveBeenCalledWith(["restaurant_admin", "owner"], { area: "staff" });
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

describe("clock location mode", () => {
  it("saves 'must be at the cafe', but only when the cafe location is known", async () => {
    const { admin, calls } = fakeAdmin({ "restaurants.select": { data: { latitude: null, longitude: null } } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    const noPin = await saveAttendanceSettingsAction({}, form({ radius_m: "100", clock_location_mode: "require" }));
    expect(noPin.error).toContain("Set the cafe location");
    expect(calls.some((call) => call.op === "upsert")).toBe(false);

    const saved = await saveAttendanceSettingsAction(
      {},
      form({ latitude: "25.2", longitude: "55.27", radius_m: "150", clock_location_mode: "require" })
    );
    expect(saved.success).toContain("have to be at the cafe");
    expect(calls.find((call) => call.op === "upsert")?.args[0]).toMatchObject({
      restaurant_id: restaurantId,
      radius_m: 150,
      clock_location_mode: "require"
    });
  });
});

describe("decideClockRequestAction", () => {
  const requestId = "93000000-0000-4000-8000-000000000001";
  const request = {
    id: requestId,
    staff_id: staffId,
    intent: "in",
    requested_at: "2026-12-07T05:02:00.000Z",
    session_id: null,
    latitude: 25.21,
    longitude: 55.27,
    accuracy_m: 20,
    distance_m: 1100,
    location_status: "outside",
    note: "GPS issue",
    status: "pending"
  };

  it("approving a clock-in records it at the time they asked and logs a correction", async () => {
    const { admin, calls } = fakeAdmin({
      "staff_clock_requests.select": { data: request },
      "staff_clock_requests.update": { data: [{ id: requestId }] },
      "staff_attendance_sessions.insert": { data: { id: sessionId } }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);

    const result = await decideClockRequestAction({}, form({ request_id: requestId, decision: "approve" }));
    expect(result.success).toContain("clocked in");
    const claim = calls.find((call) => call.table === "staff_clock_requests" && call.op === "update");
    expect(claim?.args[0]).toMatchObject({ status: "approved", decided_by_user_id: "user-1" });
    expect(claim?.filters).toEqual(expect.arrayContaining([["restaurant_id", restaurantId], ["status", "pending"]]));
    expect(calls.find((call) => call.table === "staff_attendance_sessions" && call.op === "insert")?.args[0]).toMatchObject({
      restaurant_id: restaurantId,
      staff_id: staffId,
      work_date: "2026-12-07",
      clock_in_at: request.requested_at,
      in_source: "manager",
      in_location_status: "outside",
      in_distance_m: 1100
    });
    expect(calls.find((call) => call.table === "staff_attendance_corrections")?.args[0]).toMatchObject({
      action: "added",
      reason: "Approved clock-in request (outside the cafe, 1100 m away)"
    });
  });

  it("approving a clock-out closes the open shift; a closed shift puts the request back", async () => {
    const outRequest = { ...request, intent: "out", session_id: sessionId };
    const { admin, calls } = fakeAdmin({
      "staff_clock_requests.select": { data: outRequest },
      "staff_clock_requests.update": { data: [{ id: requestId }] },
      "staff_attendance_sessions.update": { data: [{ id: sessionId, clock_in_at: "2026-12-07T01:00:00.000Z" }] }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    expect((await decideClockRequestAction({}, form({ request_id: requestId, decision: "approve" }))).success).toContain(
      "clocked out"
    );
    const close = calls.find((call) => call.table === "staff_attendance_sessions");
    expect(close?.args[0]).toMatchObject({ clock_out_at: outRequest.requested_at, out_source: "manager" });
    expect(close?.filters).toEqual(expect.arrayContaining([["id", sessionId], ["restaurant_id", restaurantId]]));
    expect(closeChecklistRuns).toHaveBeenCalledWith(
      expect.objectContaining({ restaurantId, sessionId, closedAt: outRequest.requested_at, closedBy: "manager" })
    );

    const closed = fakeAdmin({
      "staff_clock_requests.select": { data: outRequest },
      "staff_clock_requests.update": { data: [{ id: requestId }] },
      "staff_attendance_sessions.update": { data: [] }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(closed.admin as never);
    expect((await decideClockRequestAction({}, form({ request_id: requestId, decision: "approve" }))).error).toContain(
      "no longer open"
    );
    const updates = closed.calls.filter((call) => call.table === "staff_clock_requests" && call.op === "update");
    expect(updates.at(-1)?.args[0]).toMatchObject({ status: "pending", decided_at: null });
  });

  it("won't approve a clock-in that overlaps recorded attendance", async () => {
    const { admin, calls } = fakeAdmin({
      "staff_clock_requests.select": { data: request },
      "staff_attendance_sessions.list": {
        data: [{ ...existing, clock_in_at: "2026-12-07T04:00:00.000Z", clock_out_at: "2026-12-07T12:00:00.000Z" }]
      }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    expect((await decideClockRequestAction({}, form({ request_id: requestId, decision: "approve" }))).error).toContain("overlaps");
    expect(calls.some((call) => call.op === "update" || call.op === "insert")).toBe(false);
  });

  it("rejects without touching attendance, and refuses requests already handled", async () => {
    const { admin, calls } = fakeAdmin({
      "staff_clock_requests.select": { data: request },
      "staff_clock_requests.update": { data: [{ id: requestId }] }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    expect((await decideClockRequestAction({}, form({ request_id: requestId, decision: "reject" }))).success).toBe("Rejected.");
    expect(calls.some((call) => call.table === "staff_attendance_sessions")).toBe(false);

    const handled = fakeAdmin({ "staff_clock_requests.select": { data: { ...request, status: "approved" } } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(handled.admin as never);
    expect((await decideClockRequestAction({}, form({ request_id: requestId, decision: "approve" }))).error).toContain(
      "already handled"
    );
  });
});
