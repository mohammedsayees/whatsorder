import { beforeEach, describe, expect, it, vi } from "vitest";

import { getSupabaseAdmin } from "@/lib/supabase";
import { resolveStaffForDevice } from "@/lib/staff-portal-data";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({ get: () => ({ value: "device-secret" }) }))
}));
vi.mock("@/lib/supabase", () => ({ getSupabaseAdmin: vi.fn() }));
vi.mock("@/lib/staff-push", () => ({ staffPushPublicKey: () => "public-key" }));
vi.mock("@/lib/staff-portal-data", () => ({
  STAFF_DEVICE_COOKIE: "wo_staff_device",
  STAFF_TOKEN_PATTERN: /^[A-Za-z0-9_-]{30,64}$/,
  resolveStaffForDevice: vi.fn()
}));

import { removeStaffPushSubscriptionAction, saveStaffPushSubscriptionAction } from "./push-actions";

const restaurantId = "23000000-0000-0000-0000-000000000001";
const staffId = "63000000-0000-4000-8000-000000000001";
const token = "A".repeat(32);
const subscription = {
  endpoint: "https://fcm.googleapis.com/fcm/send/abc123",
  keys: { auth: "auth-secret-123", p256dh: "p256dh-key-0123456789" }
};

type Call = { table: string; op: string; args: unknown[]; filters: unknown[][] };

function fakeAdmin(selectRows: unknown[] = []) {
  const calls: Call[] = [];
  const from = vi.fn((table: string) => {
    const call: Call = { table, op: "select", args: [], filters: [] };
    calls.push(call);
    const builder: Record<string, unknown> = {};
    for (const op of ["upsert", "update"]) {
      builder[op] = (...args: unknown[]) => {
        call.op = op;
        call.args = args;
        return builder;
      };
    }
    for (const name of ["select", "order"]) builder[name] = () => builder;
    for (const name of ["eq", "in", "is"]) {
      builder[name] = (...args: unknown[]) => {
        call.filters.push([name, ...args]);
        return builder;
      };
    }
    builder.then = (resolve: (value: unknown) => unknown) =>
      Promise.resolve({ data: call.op === "select" ? selectRows : null, error: null }).then(resolve);
    return builder;
  });
  return { admin: { from }, calls };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(resolveStaffForDevice).mockResolvedValue({ restaurantId, staffId, fullName: "Ali Khan" });
});

describe("saveStaffPushSubscriptionAction", () => {
  it("saves the subscription for the staff member behind the link and phone", async () => {
    const { admin, calls } = fakeAdmin();
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);

    expect(await saveStaffPushSubscriptionAction(token, subscription)).toEqual({ ok: true });
    expect(resolveStaffForDevice).toHaveBeenCalledWith(token, "device-secret");
    const upsert = calls.find((call) => call.op === "upsert");
    expect(upsert?.table).toBe("staff_push_subscriptions");
    expect(upsert?.args[0]).toMatchObject({
      restaurant_id: restaurantId,
      staff_id: staffId,
      endpoint: subscription.endpoint,
      disabled_at: null
    });
    expect(upsert?.args[1]).toEqual({ onConflict: "restaurant_id,staff_id,endpoint" });
  });

  it("refuses when the link isn't active on this phone", async () => {
    const { admin, calls } = fakeAdmin();
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    vi.mocked(resolveStaffForDevice).mockResolvedValue(null);

    const result = await saveStaffPushSubscriptionAction(token, subscription);
    expect(result.ok).toBe(false);
    expect(calls).toHaveLength(0);
  });

  it("rejects push endpoints outside the browser push services", async () => {
    const { admin, calls } = fakeAdmin();
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);

    const result = await saveStaffPushSubscriptionAction(token, { ...subscription, endpoint: "https://evil.example/x" });
    expect(result.ok).toBe(false);
    expect(resolveStaffForDevice).not.toHaveBeenCalled();
    expect(calls).toHaveLength(0);
  });

  it("keeps only the newest five subscriptions per person", async () => {
    const rows = Array.from({ length: 7 }, (_, index) => ({ id: `s${index}` }));
    const { admin, calls } = fakeAdmin(rows);
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);

    await saveStaffPushSubscriptionAction(token, subscription);
    const prune = calls.find((call) => call.op === "update");
    expect(prune?.filters).toEqual(
      expect.arrayContaining([
        ["eq", "restaurant_id", restaurantId],
        ["eq", "staff_id", staffId],
        ["in", "id", ["s5", "s6"]]
      ])
    );
  });
});

describe("removeStaffPushSubscriptionAction", () => {
  it("disables only this person's subscription", async () => {
    const { admin, calls } = fakeAdmin();
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);

    expect(await removeStaffPushSubscriptionAction(token, subscription.endpoint)).toEqual({ ok: true });
    const update = calls.find((call) => call.op === "update");
    expect(update?.args[0]).toMatchObject({ disabled_at: expect.any(String) });
    expect(update?.filters).toEqual([
      ["eq", "restaurant_id", restaurantId],
      ["eq", "staff_id", staffId],
      ["eq", "endpoint", subscription.endpoint]
    ]);
  });
});
