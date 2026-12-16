import { beforeEach, describe, expect, it, vi } from "vitest";

import { getSupabaseAdmin } from "@/lib/supabase";
import { requireRestaurantRole } from "@/lib/super-admin-auth";
import { sendRiderWhatsApp } from "@/lib/rider-whatsapp";
import { hasOverlappingLeave } from "@/lib/staff-leave-data";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ getSupabaseAdmin: vi.fn() }));
vi.mock("@/lib/super-admin-auth", () => ({ requireRestaurantRole: vi.fn() }));
vi.mock("@/lib/rider-whatsapp", () => ({ sendRiderWhatsApp: vi.fn() }));
vi.mock("@/lib/staff-leave-data", () => ({
  LEAVE_COLUMNS: "id",
  hasOverlappingLeave: vi.fn(async () => false)
}));

import { addLeaveAdjustmentAction, decideLeaveAction, recordLeaveAction } from "./actions";

const restaurantId = "23000000-0000-0000-0000-000000000001";
const staffId = "63000000-0000-4000-8000-000000000001";
const requestId = "93000000-0000-4000-8000-000000000001";

type Call = { table: string; op: string; args: unknown[]; filters: [string, unknown][] };

function fakeAdmin(results: Record<string, { data?: unknown; error?: unknown }> = {}) {
  const calls: Call[] = [];
  const from = vi.fn((table: string) => {
    const call: Call = { table, op: "select", args: [], filters: [] };
    calls.push(call);
    const result = () => results[`${table}.${call.op}`] ?? { data: null, error: null };
    const builder: Record<string, unknown> = {};
    for (const op of ["insert", "update", "delete"]) {
      builder[op] = (...args: unknown[]) => {
        call.op = op;
        call.args = args;
        return builder;
      };
    }
    builder.select = () => builder;
    for (const filter of ["eq", "gte", "lte", "neq", "in"]) {
      builder[filter] = (column: string, value: unknown) => {
        call.filters.push([`${filter}:${column}`, value]);
        return builder;
      };
    }
    builder.maybeSingle = () => Promise.resolve(result());
    builder.then = (resolve: (value: unknown) => unknown) => Promise.resolve(result()).then(resolve);
    return builder;
  });
  return { admin: { from }, calls };
}

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

const member = {
  id: staffId,
  full_name: "Ali Khan",
  phone: "+971501234567",
  status: "active",
  joining_date: "2024-01-01",
  leaving_date: null
};

const pendingRequest = {
  id: requestId,
  staff_id: staffId,
  leave_type: "annual",
  start_date: "2026-12-10",
  end_date: "2026-12-12",
  days: "3",
  reason: null,
  status: "pending",
  requested_via: "staff_link",
  decided_at: null,
  decision_note: null,
  created_at: "2026-12-01T00:00:00Z"
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(hasOverlappingLeave).mockResolvedValue(false);
  vi.mocked(sendRiderWhatsApp).mockResolvedValue({ delivered: true } as never);
  vi.mocked(requireRestaurantRole).mockResolvedValue({
    restaurantId,
    userId: "user-1",
    role: "manager",
    restaurant: { id: restaurantId, name: "Chai Xpress", country_code: "AE", time_zone: "Asia/Dubai", phone_country_code: "971" }
  } as never);
});

describe("decideLeaveAction", () => {
  it("approves with fewer days, clears the roster and messages the staff member", async () => {
    const { admin, calls } = fakeAdmin({
      "staff_leave_requests.select": { data: pendingRequest },
      "staff_leave_requests.update": { data: [{ id: requestId }] },
      "staff_members.select": { data: member }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);

    const result = await decideLeaveAction({}, form({ request_id: requestId, decision: "approve", days: "2.5", note: "Enjoy" }));

    expect(result).toEqual({ success: "Approved 2.5 days for Ali Khan." });
    const update = calls.find((call) => call.table === "staff_leave_requests" && call.op === "update");
    expect(update?.args[0]).toMatchObject({ status: "approved", days: 2.5, decision_note: "Enjoy", decided_by_user_id: "user-1" });
    expect(update?.filters).toEqual(
      expect.arrayContaining([
        ["eq:restaurant_id", restaurantId],
        ["eq:status", "pending"]
      ])
    );
    const cleared = calls.find((call) => call.table === "staff_roster_entries" && call.op === "delete");
    expect(cleared?.filters).toEqual([
      ["eq:restaurant_id", restaurantId],
      ["eq:staff_id", staffId],
      ["gte:work_date", "2026-12-10"],
      ["lte:work_date", "2026-12-12"]
    ]);
    const flagged = calls.find((call) => call.table === "staff_roster_weeks" && call.op === "update");
    expect(flagged?.filters).toEqual([
      ["eq:restaurant_id", restaurantId],
      ["gte:week_start", "2026-12-07"],
      ["lte:week_start", "2026-12-07"]
    ]);
    expect(vi.mocked(sendRiderWhatsApp).mock.calls[0][0].message).toContain("was approved");
  });

  it("rejects without touching the roster and offers a manual WhatsApp link when sending fails", async () => {
    const { admin, calls } = fakeAdmin({
      "staff_leave_requests.select": { data: pendingRequest },
      "staff_leave_requests.update": { data: [{ id: requestId }] },
      "staff_members.select": { data: member }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    vi.mocked(sendRiderWhatsApp).mockResolvedValue({ delivered: false, reason: "no_open_service_window" } as never);

    const result = await decideLeaveAction({}, form({ request_id: requestId, decision: "reject", note: "Busy week" }));

    expect(result.success).toBe("Request from Ali Khan not approved.");
    expect(result.manualWhatsAppUrl).toContain("whatsapp.com");
    expect(calls.some((call) => call.table === "staff_roster_entries")).toBe(false);
  });

  it("refuses requests already decided, bad day counts and overlapping approved leave", async () => {
    const { admin } = fakeAdmin({
      "staff_leave_requests.select": { data: { ...pendingRequest, status: "approved" } },
      "staff_members.select": { data: member }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    expect((await decideLeaveAction({}, form({ request_id: requestId, decision: "approve" }))).error).toContain("already");

    const second = fakeAdmin({
      "staff_leave_requests.select": { data: pendingRequest },
      "staff_members.select": { data: member }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(second.admin as never);
    expect((await decideLeaveAction({}, form({ request_id: requestId, decision: "approve", days: "4" }))).error).toContain(
      "between 0.5 and 3"
    );
    vi.mocked(hasOverlappingLeave).mockResolvedValue(true);
    expect((await decideLeaveAction({}, form({ request_id: requestId, decision: "approve" }))).error).toContain(
      "already has approved leave"
    );
    expect(second.calls.some((call) => call.op === "update")).toBe(false);
  });
});

describe("recordLeaveAction", () => {
  it("records approved leave for a staff member", async () => {
    const { admin, calls } = fakeAdmin({ "staff_members.select": { data: member } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);

    const result = await recordLeaveAction(
      {},
      form({ staff_id: staffId, leave_type: "sick", start_date: "2026-11-20", end_date: "2026-11-21", reason: "Fever" })
    );

    expect(result.success).toBe("Recorded 2 days of leave for Ali Khan.");
    const insert = calls.find((call) => call.op === "insert");
    expect(insert?.args[0]).toMatchObject({
      restaurant_id: restaurantId,
      staff_id: staffId,
      leave_type: "sick",
      status: "approved",
      requested_via: "manager",
      days: 2
    });
    expect(calls.some((call) => call.table === "staff_roster_entries" && call.op === "delete")).toBe(true);
  });

  it("refuses overlapping leave", async () => {
    const { admin, calls } = fakeAdmin({ "staff_members.select": { data: member } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    vi.mocked(hasOverlappingLeave).mockResolvedValue(true);

    const result = await recordLeaveAction({}, form({ staff_id: staffId, leave_type: "annual", start_date: "2026-12-20" }));

    expect(result.error).toContain("already has leave");
    expect(calls.some((call) => call.op === "insert")).toBe(false);
  });
});

describe("addLeaveAdjustmentAction", () => {
  it("is for owners only", async () => {
    await addLeaveAdjustmentAction({}, form({ staff_id: staffId, days: "14", reason: "2027" })).catch(() => undefined);
    expect(requireRestaurantRole).toHaveBeenCalledWith(["restaurant_admin", "owner"], { area: "staff" });
  });

  it("needs a reason and half-day steps", async () => {
    const { admin, calls } = fakeAdmin({ "staff_members.select": { data: member } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);

    expect((await addLeaveAdjustmentAction({}, form({ staff_id: staffId, days: "1.3", reason: "x" }))).error).toBeTruthy();
    expect((await addLeaveAdjustmentAction({}, form({ staff_id: staffId, days: "5", reason: "" }))).error).toBeTruthy();
    expect(await addLeaveAdjustmentAction({}, form({ staff_id: staffId, days: "-2", reason: "Correction" }))).toEqual({
      success: "Took back 2 days of annual leave from Ali Khan."
    });
    expect(calls.find((call) => call.op === "insert")?.args[0]).toMatchObject({ restaurant_id: restaurantId, days: -2 });
  });
});
