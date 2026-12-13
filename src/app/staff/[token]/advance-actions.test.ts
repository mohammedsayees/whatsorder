import { beforeEach, describe, expect, it, vi } from "vitest";

import { getSupabaseAdmin } from "@/lib/supabase";
import { resolveStaffForDevice } from "@/lib/staff-portal-data";
import { sendStaffAlert } from "@/lib/staff-alerts";
import { getLateRules } from "@/lib/staff-attendance-data";
import { DEFAULT_LATE_RULES } from "@/lib/staff-late";
import { getAdvanceRoom } from "@/lib/staff-advances-data";

const afterTasks: Array<() => Promise<void>> = [];
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/server", () => ({ after: (task: () => Promise<void>) => afterTasks.push(task) }));
vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({ get: () => ({ value: "device-secret" }) }))
}));
vi.mock("@/lib/supabase", () => ({ getSupabaseAdmin: vi.fn() }));
vi.mock("@/lib/public-app-url", () => ({ publicAppUrl: () => "https://app.example" }));
vi.mock("@/lib/staff-alerts", () => ({
  sendStaffAlert: vi.fn(),
  staffAlertHasTargets: vi.fn(
    async (_restaurantId: string, rules: { alertPhones: string[]; alertGroupJid: string | null }) =>
      Boolean(rules.alertGroupJid) || rules.alertPhones.length > 0
  )
}));
vi.mock("@/lib/staff-attendance-data", () => ({ getLateRules: vi.fn() }));
vi.mock("@/lib/staff-advances-data", () => ({ getAdvanceRoom: vi.fn() }));
vi.mock("@/lib/staff-portal-data", () => ({
  STAFF_DEVICE_COOKIE: "wo_staff_device",
  STAFF_TOKEN_PATTERN: /^[A-Za-z0-9_-]{30,64}$/,
  resolveStaffForDevice: vi.fn()
}));

import { cancelAdvanceRequestAction, requestAdvanceAction } from "./advance-actions";

const restaurantId = "23000000-0000-0000-0000-000000000001";
const staffId = "63000000-0000-4000-8000-000000000001";
const advanceId = "93000000-0000-4000-8000-000000000001";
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

beforeEach(() => {
  vi.resetAllMocks();
  afterTasks.length = 0;
  vi.mocked(resolveStaffForDevice).mockResolvedValue({ restaurantId, staffId, fullName: "Ali Khan" });
});

describe("requestAdvanceAction", () => {
  it("saves a waiting request for this person and alerts managers without the amount", async () => {
    const { admin, calls } = fakeAdmin({ "restaurants.select": { data: { name: "Café", phone_country_code: "971" } } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    vi.mocked(getLateRules).mockResolvedValue({
      ...DEFAULT_LATE_RULES,
      alertPhones: ["971501234567"],
      alertGroupJid: "120363000000000000@g.us"
    });

    const result = await requestAdvanceAction({}, form({ amount: "500", reason: "Rent" }));
    expect(result.success).toContain("Request sent");
    expect(calls.find((call) => call.op === "insert")?.args[0]).toEqual({
      restaurant_id: restaurantId,
      staff_id: staffId,
      requested_fils: 50000,
      reason: "Rent",
      status: "requested",
      requested_via: "staff_link"
    });

    await Promise.all(afterTasks.map((task) => task()));
    const alert = vi.mocked(sendStaffAlert).mock.calls[0][0];
    expect(alert.rules).toEqual({ alertPhones: ["971501234567"], alertGroupJid: null });
    expect(alert.message).toContain("Ali Khan asked for a salary advance");
    expect(alert.message).not.toContain("500");
    expect(alert.message).toMatch(/ https:\/\/app\.example\/admin\/staff\/advances$/);
  });

  it("rejects bad input, unknown phones and a second waiting request", async () => {
    const { admin } = fakeAdmin({ "staff_salary_advances.insert": { error: { code: "23505" } } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    expect((await requestAdvanceAction({}, form({ amount: "0", reason: "x" }))).error).toContain("amount");
    expect((await requestAdvanceAction({}, form({ amount: "50", reason: "" }))).error).toContain("reason");
    expect((await requestAdvanceAction({}, form({ amount: "50", reason: "Rent" }))).error).toContain("already have a request");
    vi.mocked(resolveStaffForDevice).mockResolvedValue(null);
    expect((await requestAdvanceAction({}, form({ amount: "50", reason: "Rent" }))).error).toContain("isn't active");
  });
});

describe("advance limit", () => {
  const room = { limitPercent: 50, limitFils: 150000, availableFils: 100000, salaryKnown: true };

  it("refuses more than the room left under the owner's limit", async () => {
    const { admin, calls } = fakeAdmin({ "restaurants.select": { data: { name: "Café", currency_code: "AED" } } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    vi.mocked(getAdvanceRoom).mockResolvedValue(room);
    const result = await requestAdvanceAction({}, form({ amount: "1000.01", reason: "Rent" }));
    expect(result.error).toContain("up to");
    expect(result.error).toContain("50%");
    expect(calls.some((call) => call.op === "insert")).toBe(false);
  });

  it("allows up to the room, and refuses when the limit is used or no salary is set", async () => {
    const { admin, calls } = fakeAdmin({ "restaurants.select": { data: { name: "Café", currency_code: "AED" } } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    vi.mocked(getAdvanceRoom).mockResolvedValue(room);
    expect((await requestAdvanceAction({}, form({ amount: "1000", reason: "Rent" }))).success).toBeTruthy();
    expect(calls.filter((call) => call.op === "insert")).toHaveLength(1);

    vi.mocked(getAdvanceRoom).mockResolvedValue({ ...room, availableFils: 0 });
    expect((await requestAdvanceAction({}, form({ amount: "1", reason: "Rent" }))).error).toContain("reached the advance limit");
    vi.mocked(getAdvanceRoom).mockResolvedValue({ ...room, limitFils: 0, availableFils: 0, salaryKnown: false });
    expect((await requestAdvanceAction({}, form({ amount: "1", reason: "Rent" }))).error).toContain("salary isn't set up");
  });
});

describe("cancelAdvanceRequestAction", () => {
  it("only cancels this person's waiting request", async () => {
    const { admin, calls } = fakeAdmin();
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    await cancelAdvanceRequestAction(form({ advance_id: advanceId }));
    const update = calls.find((call) => call.op === "update");
    expect(update?.args[0]).toEqual({ status: "cancelled" });
    expect(update?.filters).toEqual(
      expect.arrayContaining([
        ["restaurant_id", restaurantId],
        ["staff_id", staffId],
        ["status", "requested"]
      ])
    );
  });
});
