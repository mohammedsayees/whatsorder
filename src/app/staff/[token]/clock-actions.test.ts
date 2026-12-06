import { beforeEach, describe, expect, it, vi } from "vitest";

import { getSupabaseAdmin } from "@/lib/supabase";
import { resolveStaffForDevice } from "@/lib/staff-portal-data";
import { getCafeLocation, getOpenSession } from "@/lib/staff-attendance-data";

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
  getCafeLocation: vi.fn(),
  getOpenSession: vi.fn()
}));

import { clockAction } from "./clock-actions";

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
  vi.mocked(resolveStaffForDevice).mockResolvedValue({ restaurantId, staffId, fullName: "Ali Khan" });
  vi.mocked(getCafeLocation).mockResolvedValue({
    cafe: { latitude: 25.2, longitude: 55.27, radiusM: 100 },
    source: "custom",
    radiusM: 100,
    custom: { latitude: 25.2, longitude: 55.27 }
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
