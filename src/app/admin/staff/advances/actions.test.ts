import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getSupabaseAdmin } from "@/lib/supabase";
import { requireRestaurantRole } from "@/lib/super-admin-auth";
import { sendRiderWhatsApp } from "@/lib/rider-whatsapp";
import { getAdvance, getAdvanceRoom, getAdvances, getRepayments } from "@/lib/staff-advances-data";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ getSupabaseAdmin: vi.fn() }));
vi.mock("@/lib/super-admin-auth", () => ({ requireRestaurantRole: vi.fn() }));
vi.mock("@/lib/rider-whatsapp", () => ({ sendRiderWhatsApp: vi.fn() }));
vi.mock("@/lib/staff-advances-data", () => ({
  getAdvance: vi.fn(),
  getAdvanceRoom: vi.fn(),
  getAdvances: vi.fn(),
  getRepayments: vi.fn()
}));

import {
  decideAdvanceAction,
  markAdvanceGivenAction,
  recordAdvanceAction,
  recordRepaymentAction,
  saveAdvanceLimitAction
} from "./actions";

const restaurantId = "23000000-0000-0000-0000-000000000001";
const staffId = "63000000-0000-4000-8000-000000000001";
const advanceId = "93000000-0000-4000-8000-000000000001";
const shiftId = "73000000-0000-4000-8000-000000000001";

type Call = { table: string; op: string; args: unknown[]; filters: [string, unknown][] };

function fakeAdmin(
  results: Record<string, { data?: unknown; error?: unknown }> = {},
  rpcResult: { data?: unknown; error?: unknown } = { data: null, error: null }
) {
  const calls: Call[] = [];
  const from = vi.fn((table: string) => {
    const call: Call = { table, op: "select", args: [], filters: [] };
    calls.push(call);
    const result = () => results[`${table}.${call.op}`] ?? { data: null, error: null };
    const builder: Record<string, unknown> = {};
    for (const op of ["insert", "update", "delete", "upsert"]) {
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
    builder.single = () => Promise.resolve(result());
    builder.maybeSingle = () => Promise.resolve(result());
    builder.then = (resolve: (value: unknown) => unknown) => Promise.resolve(result()).then(resolve);
    return builder;
  });
  const rpc = vi.fn(async () => rpcResult);
  return { admin: { from, rpc }, calls, rpc };
}

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

const member = { id: staffId, full_name: "Ali Khan", phone: "+971501234567", status: "active" };
const request = {
  id: advanceId,
  staff_id: staffId,
  requested_fils: 50000,
  amount_fils: null,
  reason: "Rent",
  status: "requested",
  requested_via: "staff_link",
  decided_at: null,
  decision_note: null,
  payment_method: null,
  paid_on: null,
  shift_paid_out_id: null,
  created_at: "2026-12-06T08:00:00Z"
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-07T08:00:00Z"));
  vi.mocked(requireRestaurantRole).mockResolvedValue({
    restaurantId,
    userId: "user-1",
    role: "owner",
    restaurant: { id: restaurantId, name: "Café", country_code: "AE", time_zone: "Asia/Dubai", currency_code: "AED", phone_country_code: "971" }
  } as never);
});

afterEach(() => vi.useRealTimers());

describe("decideAdvanceAction", () => {
  it("is owner-only, approves a changed amount and tells the person", async () => {
    const { admin, calls } = fakeAdmin({
      "staff_members.select": { data: member },
      "staff_salary_advances.update": { data: [{ id: advanceId }] }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    vi.mocked(getAdvance).mockResolvedValue(request as never);
    vi.mocked(sendRiderWhatsApp).mockResolvedValue({ delivered: true, reason: "accepted", messageId: "m" });

    const result = await decideAdvanceAction({}, form({ advance_id: advanceId, decision: "approve", amount: "300" }));
    expect(requireRestaurantRole).toHaveBeenCalledWith(["restaurant_admin", "owner"], { area: "staff" });
    expect(result.success).toContain("Approved");
    const update = calls.find((call) => call.op === "update");
    expect(update?.args[0]).toMatchObject({ status: "approved", amount_fils: 30000, decided_by_user_id: "user-1" });
    expect(update?.filters).toEqual(expect.arrayContaining([["status", "requested"], ["restaurant_id", restaurantId]]));
    expect(vi.mocked(sendRiderWhatsApp).mock.calls[0][0].message).toContain("approved");
  });

  it("refuses requests already decided", async () => {
    const { admin } = fakeAdmin();
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    vi.mocked(getAdvance).mockResolvedValue({ ...request, status: "approved", amount_fils: 50000 } as never);
    expect((await decideAdvanceAction({}, form({ advance_id: advanceId, decision: "reject" }))).error).toContain("already");
  });
});

describe("advance limit", () => {
  const room = { limitPercent: 50, limitFils: 150000, availableFils: 20000, salaryKnown: true };

  it("blocks approving or recording above the limit unless the owner ticks it", async () => {
    const { admin, calls } = fakeAdmin({
      "staff_members.select": { data: member },
      "staff_salary_advances.update": { data: [{ id: advanceId }] }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    vi.mocked(getAdvance).mockResolvedValue(request as never);
    vi.mocked(getAdvanceRoom).mockResolvedValue(room);

    const blocked = await decideAdvanceAction({}, form({ advance_id: advanceId, decision: "approve", amount: "500" }));
    expect(blocked.error).toContain("Above the limit");
    expect(calls.some((call) => call.op === "update")).toBe(false);
    const recorded = await recordAdvanceAction(
      {},
      form({ staff_id: staffId, amount: "500", payment_method: "bank_transfer", paid_on: "2026-12-05" })
    );
    expect(recorded.error).toContain("Above the limit");
    expect(calls.some((call) => call.op === "insert")).toBe(false);

    const allowed = await decideAdvanceAction({}, form({ advance_id: advanceId, decision: "approve", amount: "500", over_limit: "on" }));
    expect(allowed.success).toContain("Approved");
    // Within the limit needs no tick; rejecting never checks it.
    expect((await decideAdvanceAction({}, form({ advance_id: advanceId, decision: "approve", amount: "200" }))).error).toBeUndefined();
  });

  it("saves the limit, or no limit, for this restaurant only", async () => {
    const { admin, calls } = fakeAdmin();
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    expect((await saveAdvanceLimitAction({}, form({ limit_percent: "3" }))).error).toContain("5%");
    expect((await saveAdvanceLimitAction({}, form({ limit_percent: "40" }))).success).toBeTruthy();
    expect(calls.at(-1)?.table).toBe("staff_attendance_settings");
    expect(calls.at(-1)?.args[0]).toMatchObject({ restaurant_id: restaurantId, advance_limit_percent: 40 });
    await saveAdvanceLimitAction({}, form({ limit_percent: "" }));
    expect(calls.at(-1)?.args[0]).toMatchObject({ advance_limit_percent: null });
    expect(requireRestaurantRole).toHaveBeenCalledWith(["restaurant_admin", "owner"], { area: "staff" });
  });
});

describe("paying out", () => {
  it("pays cash from the till on the open shift in one database call", async () => {
    const { admin, rpc } = fakeAdmin({ "restaurant_shifts.select": { data: { id: shiftId } } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    const result = await markAdvanceGivenAction(
      {},
      form({ advance_id: advanceId, payment_method: "cash_till", paid_on: "2026-12-07" })
    );
    expect(result.success).toContain("paid-out");
    expect(rpc).toHaveBeenCalledWith("pay_staff_salary_advance", {
      target_restaurant_id: restaurantId,
      target_advance_id: advanceId,
      requested_method: "cash_till",
      requested_paid_on: "2026-12-07",
      target_shift_id: shiftId,
      event_actor_user_id: "user-1"
    });
  });

  it("needs an open shift (and today's date) for cash from the till", async () => {
    const { admin, rpc } = fakeAdmin();
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    expect(
      (await markAdvanceGivenAction({}, form({ advance_id: advanceId, payment_method: "cash_till", paid_on: "2026-12-07" }))).error
    ).toContain("No shift is open");
    expect(
      (await markAdvanceGivenAction({}, form({ advance_id: advanceId, payment_method: "cash_till", paid_on: "2026-12-01" }))).error
    ).toContain("today");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("removes a recorded advance when paying it fails", async () => {
    const { admin, calls } = fakeAdmin(
      { "staff_members.select": { data: member }, "staff_salary_advances.insert": { data: { id: advanceId } } },
      { error: { message: "boom" } }
    );
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    const result = await recordAdvanceAction(
      {},
      form({ staff_id: staffId, amount: "200", payment_method: "bank_transfer", paid_on: "2026-12-05" })
    );
    expect(result.error).toBeTruthy();
    expect(calls.find((call) => call.op === "insert")?.args[0]).toMatchObject({ status: "approved", amount_fils: 20000, requested_via: "owner" });
    expect(calls.find((call) => call.op === "delete")?.filters).toEqual(expect.arrayContaining([["id", advanceId], ["status", "approved"]]));
  });
});

describe("recordRepaymentAction", () => {
  it("records cash repayments up to what is owed", async () => {
    const { admin, calls } = fakeAdmin({ "staff_members.select": { data: member } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    vi.mocked(getAdvances).mockResolvedValue([{ ...request, status: "paid", amount_fils: 50000, paid_on: "2026-12-01" }] as never);
    vi.mocked(getRepayments).mockResolvedValue([{ staff_id: staffId, amount_fils: 20000 }] as never);

    expect(
      (await recordRepaymentAction({}, form({ staff_id: staffId, source: "cash", amount: "400", note: "Counter" }))).error
    ).toContain("owes");
    expect(
      (await recordRepaymentAction({}, form({ staff_id: staffId, source: "write_off", amount: "100", note: "" }))).error
    ).toContain("reason");
    const ok = await recordRepaymentAction({}, form({ staff_id: staffId, source: "cash", amount: "300", note: "Counter" }));
    expect(ok.success).toContain("paid back");
    expect(calls.find((call) => call.op === "insert")?.args[0]).toMatchObject({
      restaurant_id: restaurantId,
      staff_id: staffId,
      amount_fils: 30000,
      source: "cash",
      note: "Counter"
    });
  });
});
