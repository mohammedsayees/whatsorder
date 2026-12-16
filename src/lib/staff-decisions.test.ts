import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase", () => ({ getSupabaseAdmin: vi.fn() }));
vi.mock("@/lib/rider-whatsapp", () => ({ sendRiderWhatsApp: vi.fn() }));
vi.mock("@/lib/staff-push", () => ({ sendStaffPush: vi.fn() }));
vi.mock("@/lib/staff-team-alerts-data", () => ({ recordStaffAlert: vi.fn() }));
vi.mock("@/lib/staff-checklist-data", () => ({ closeChecklistRuns: vi.fn() }));
vi.mock("@/lib/staff-advances-data", () => ({ getAdvance: vi.fn(), getAdvanceRoom: vi.fn() }));
vi.mock("@/lib/staff-leave-data", () => ({
  LEAVE_COLUMNS: "id,staff_id,leave_type,start_date,end_date,days,reason,status,requested_via,decided_at,decision_note,created_at",
  hasOverlappingLeave: vi.fn()
}));

import { sendStaffPush } from "@/lib/staff-push";
import {
  OWN_REQUEST_ERROR,
  announceStaffDecision,
  decideAdvanceRequest,
  decideClockRequest,
  decideLeaveRequest,
  type Decider
} from "@/lib/staff-decisions";
import { getAdvance, getAdvanceRoom } from "@/lib/staff-advances-data";
import { hasOverlappingLeave } from "@/lib/staff-leave-data";
import { recordStaffAlert } from "@/lib/staff-team-alerts-data";
import { getSupabaseAdmin } from "@/lib/supabase";

const restaurantId = "23000000-0000-0000-0000-000000000001";
const requesterId = "63000000-0000-4000-8000-000000000001";
const partnerStaffId = "63000000-0000-4000-8000-000000000009";
const requestId = "83000000-0000-4000-8000-000000000001";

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
    for (const filter of ["eq", "neq", "is", "in", "gte", "lte", "lt", "or", "order", "limit"]) {
      builder[filter] = (column: string, value: unknown) => {
        call.filters.push([`${filter}:${column}`, value]);
        return builder;
      };
    }
    builder.select = () => builder;
    builder.single = () => Promise.resolve(result());
    builder.maybeSingle = () => Promise.resolve(result());
    builder.then = (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
      Promise.resolve(result()).then(resolve, reject);
    return builder;
  });
  return { admin: { from }, calls };
}

const restaurant = { name: "Chai Xpress", phone_country_code: "971", country_code: "AE", time_zone: "Asia/Dubai" } as Decider["restaurant"];
const fromStaffPage: Decider = { restaurantId, userId: "user-partner", via: "staff_page", staffId: partnerStaffId, restaurant };
const fromDashboard: Decider = { restaurantId, userId: "user-owner", via: "dashboard", restaurant };

const pendingLeave = {
  id: requestId,
  staff_id: requesterId,
  leave_type: "annual",
  start_date: "2026-12-20",
  end_date: "2026-12-21",
  days: 2,
  reason: null,
  status: "pending",
  requested_via: "staff_link",
  decided_at: null,
  decision_note: null,
  created_at: "2026-12-13T08:00:00Z"
};
const member = { id: requesterId, full_name: "Ali Khan", phone: "971500000001", status: "active", joining_date: "2025-01-01", leaving_date: null };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(hasOverlappingLeave).mockResolvedValue(false);
});

describe("decideLeaveRequest", () => {
  it("records who decided and where, scoped to the restaurant", async () => {
    const { admin, calls } = fakeAdmin({
      "staff_leave_requests.select": { data: pendingLeave },
      "staff_leave_requests.update": { data: [{ id: requestId }] },
      "staff_members.select": { data: member }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    const result = await decideLeaveRequest(fromStaffPage, { requestId, decision: "approve", note: null, daysRaw: "" });
    expect(result).toMatchObject({ success: "Approved 2 days for Ali Khan.", approved: true, days: 2 });
    const update = calls.find((call) => call.table === "staff_leave_requests" && call.op === "update") as Call;
    expect(update.args[0]).toMatchObject({ status: "approved", decided_by_user_id: "user-partner", decided_via: "staff_page" });
    expect(update.filters).toEqual(expect.arrayContaining([["eq:restaurant_id", restaurantId], ["eq:status", "pending"]]));
    expect(calls.some((call) => call.table === "staff_roster_entries" && call.op === "delete")).toBe(true);
  });

  it("never lets someone decide their own request from their staff page", async () => {
    const { admin, calls } = fakeAdmin({
      "staff_leave_requests.select": { data: { ...pendingLeave, staff_id: partnerStaffId } },
      "staff_members.select": { data: member }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    const result = await decideLeaveRequest(fromStaffPage, { requestId, decision: "approve", note: null, daysRaw: "" });
    expect(result).toEqual({ error: OWN_REQUEST_ERROR });
    expect(calls.some((call) => call.op === "update")).toBe(false);
  });

  it("says when another manager decided first", async () => {
    const { admin } = fakeAdmin({
      "staff_leave_requests.select": { data: pendingLeave },
      "staff_leave_requests.update": { data: [] },
      "staff_members.select": { data: member }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    const result = await decideLeaveRequest(fromDashboard, { requestId, decision: "reject", note: "Busy", daysRaw: "" });
    expect(result).toEqual({ error: "This request has already been decided." });
  });
});

describe("decideClockRequest", () => {
  const pendingClock = {
    id: requestId,
    staff_id: requesterId,
    intent: "in",
    requested_at: "2026-12-13T05:05:00Z",
    session_id: null,
    latitude: null,
    longitude: null,
    accuracy_m: null,
    distance_m: 240,
    location_status: "outside",
    note: null,
    status: "pending"
  };

  it("blocks the requester's own request", async () => {
    const { admin, calls } = fakeAdmin({ "staff_clock_requests.select": { data: { ...pendingClock, staff_id: partnerStaffId } } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    expect(await decideClockRequest(fromStaffPage, { requestId, decision: "approve" })).toEqual({ error: OWN_REQUEST_ERROR });
    expect(calls.some((call) => call.op === "update")).toBe(false);
  });

  it("rejects with decided_via recorded", async () => {
    const { admin, calls } = fakeAdmin({
      "staff_clock_requests.select": { data: pendingClock },
      "staff_clock_requests.update": { data: [{ id: requestId }] }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    const result = await decideClockRequest(fromStaffPage, { requestId, decision: "reject" });
    expect(result).toMatchObject({ success: "Rejected.", approved: false });
    const update = calls.find((call) => call.op === "update") as Call;
    expect(update.args[0]).toMatchObject({ status: "rejected", decided_by_user_id: "user-partner", decided_via: "staff_page" });
  });

  it("approves a clock-in by creating the shift at the time asked", async () => {
    const { admin, calls } = fakeAdmin({
      "staff_clock_requests.select": { data: pendingClock },
      "staff_clock_requests.update": { data: [{ id: requestId }] },
      "staff_attendance_sessions.select": { data: [] },
      "staff_attendance_sessions.insert": { data: { id: "session-1" } }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    const result = await decideClockRequest(fromStaffPage, { requestId, decision: "approve" });
    expect(result).toMatchObject({ success: "Approved: clocked in.", approved: true });
    const insert = calls.find((call) => call.table === "staff_attendance_sessions" && call.op === "insert") as Call;
    expect(insert.args[0]).toMatchObject({ restaurant_id: restaurantId, staff_id: requesterId, clock_in_at: pendingClock.requested_at });
    const correction = calls.find((call) => call.table === "staff_attendance_corrections") as Call;
    expect(correction.args[0]).toMatchObject({ corrected_by_user_id: "user-partner" });
  });
});

describe("announceStaffDecision", () => {
  it("rings the requester and tells the other managers who decided", async () => {
    const { admin } = fakeAdmin({ "staff_members.select": { data: { full_name: "Sara" } } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    await announceStaffDecision({
      decider: fromStaffPage,
      deciderFallbackName: "an owner",
      kind: "leave_decided",
      approved: true,
      subjectStaffId: requesterId,
      subjectName: "Ali Khan",
      what: "leave (2 days)"
    });
    expect(vi.mocked(sendStaffPush).mock.calls[0][0]).toMatchObject({
      restaurantId,
      staffId: requesterId,
      payload: { title: "✅ Your leave (2 days) was approved" }
    });
    expect(vi.mocked(recordStaffAlert).mock.calls[0][1]).toMatchObject({
      restaurantId,
      kind: "leave_decided",
      audience: "managers",
      subjectStaffId: requesterId,
      title: "✅ Ali Khan's leave (2 days) approved by Sara"
    });
  });

  it("never throws", async () => {
    vi.mocked(sendStaffPush).mockRejectedValue(new Error("push down"));
    vi.mocked(recordStaffAlert).mockRejectedValue(new Error("db down"));
    const { admin } = fakeAdmin();
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    await expect(
      announceStaffDecision({
        decider: fromDashboard,
        deciderFallbackName: "a manager",
        kind: "clock_request_decided",
        approved: false,
        subjectStaffId: requesterId,
        subjectName: "Ali Khan",
        what: "clock-in request"
      })
    ).resolves.toBeUndefined();
  });
});

describe("decideAdvanceRequest", () => {
  const advance = { id: requestId, staff_id: requesterId, status: "requested", requested_fils: 50000 };
  const room = { salaryKnown: true, availableFils: 30000, limitPercent: 50 };

  beforeEach(() => {
    vi.mocked(getAdvance).mockResolvedValue(advance as never);
    vi.mocked(getAdvanceRoom).mockResolvedValue(room as never);
  });

  it("approves within the limit and records who decided and where", async () => {
    const { admin, calls } = fakeAdmin({
      "staff_salary_advances.update": { data: [{ id: requestId }] },
      "staff_members.select": { data: member }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    const result = await decideAdvanceRequest(fromStaffPage, {
      advanceId: requestId,
      decision: "approve",
      note: null,
      amountRaw: "300",
      overLimit: false
    });
    expect(result).toMatchObject({ approved: true, member: { id: requesterId } });
    const update = calls.find((call) => call.table === "staff_salary_advances" && call.op === "update") as Call;
    expect(update.args[0]).toMatchObject({
      status: "approved",
      amount_fils: 30000,
      decided_by_user_id: "user-partner",
      decided_via: "staff_page"
    });
    expect(update.filters).toEqual(expect.arrayContaining([["eq:restaurant_id", restaurantId], ["eq:status", "requested"]]));
  });

  it("stops above the limit unless the owner ticks it", async () => {
    const { admin, calls } = fakeAdmin({ "staff_members.select": { data: member } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    const input = { advanceId: requestId, decision: "approve" as const, note: null, amountRaw: "", overLimit: false };
    const result = await decideAdvanceRequest(fromStaffPage, input);
    expect("error" in result && result.error).toMatch(/limit allows/);
    expect(calls.some((call) => call.op === "update")).toBe(false);
  });

  it("never lets an owner decide their own advance from their staff page", async () => {
    vi.mocked(getAdvance).mockResolvedValue({ ...advance, staff_id: partnerStaffId } as never);
    const { admin, calls } = fakeAdmin();
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    const result = await decideAdvanceRequest(fromStaffPage, {
      advanceId: requestId,
      decision: "approve",
      note: null,
      amountRaw: "",
      overLimit: true
    });
    expect(result).toEqual({ error: OWN_REQUEST_ERROR });
    expect(calls.some((call) => call.op === "update")).toBe(false);
  });
});
