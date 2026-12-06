import { beforeEach, describe, expect, it, vi } from "vitest";

import { getSupabaseAdmin } from "@/lib/supabase";
import { resolveStaffForDevice } from "@/lib/staff-portal-data";
import { hasOverlappingLeave } from "@/lib/staff-leave-data";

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
vi.mock("@/lib/staff-leave-data", () => ({ hasOverlappingLeave: vi.fn() }));

import { cancelLeaveRequestAction, requestLeaveAction } from "./leave-actions";

const restaurantId = "23000000-0000-0000-0000-000000000001";
const staffId = "63000000-0000-4000-8000-000000000001";
const requestId = "93000000-0000-4000-8000-000000000001";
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

const today = new Date().toISOString().slice(0, 10);
const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(resolveStaffForDevice).mockResolvedValue({ restaurantId, staffId, fullName: "Ali Khan" });
  vi.mocked(hasOverlappingLeave).mockResolvedValue(false);
});

function withMember() {
  const fake = fakeAdmin({
    "staff_members.select": { data: { joining_date: "2024-01-01", leaving_date: null } },
    "restaurants.select": { data: { country_code: "AE", time_zone: "Asia/Dubai" } }
  });
  vi.mocked(getSupabaseAdmin).mockReturnValue(fake.admin as never);
  return fake;
}

describe("requestLeaveAction", () => {
  it("creates a pending request for the staff member on this phone", async () => {
    const { calls } = withMember();
    const start = inDays(10);
    const end = inDays(12);

    const result = await requestLeaveAction({}, form({ leave_type: "annual", start_date: start, end_date: end, reason: "Trip" }));

    expect(result.success).toContain("3 days");
    expect(calls.find((call) => call.op === "insert")?.args[0]).toEqual({
      restaurant_id: restaurantId,
      staff_id: staffId,
      leave_type: "annual",
      start_date: start,
      end_date: end,
      days: 3,
      reason: "Trip",
      status: "pending",
      requested_via: "staff_link"
    });
  });

  it("refuses when the link isn't locked to this phone", async () => {
    const { calls } = withMember();
    vi.mocked(resolveStaffForDevice).mockResolvedValue(null);
    const result = await requestLeaveAction({}, form({ leave_type: "annual", start_date: today }));
    expect(result.error).toContain("isn't active on this phone");
    expect(calls).toHaveLength(0);
  });

  it("refuses overlapping and long-backdated requests", async () => {
    const { calls } = withMember();
    vi.mocked(hasOverlappingLeave).mockResolvedValue(true);
    expect((await requestLeaveAction({}, form({ leave_type: "sick", start_date: today }))).error).toContain("already have leave");
    vi.mocked(hasOverlappingLeave).mockResolvedValue(false);
    expect((await requestLeaveAction({}, form({ leave_type: "sick", start_date: inDays(-45) }))).error).toContain("30 days back");
    expect(calls.some((call) => call.op === "insert")).toBe(false);
  });
});

describe("cancelLeaveRequestAction", () => {
  it("cancels only this person's pending request", async () => {
    const { admin, calls } = fakeAdmin();
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);

    await cancelLeaveRequestAction(form({ request_id: requestId }));

    const update = calls.find((call) => call.op === "update");
    expect(update?.args[0]).toEqual({ status: "cancelled" });
    expect(update?.filters).toEqual([
      ["id", requestId],
      ["restaurant_id", restaurantId],
      ["staff_id", staffId],
      ["status", "pending"]
    ]);
  });
});
