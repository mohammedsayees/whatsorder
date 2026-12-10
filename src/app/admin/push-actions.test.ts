import { beforeEach, describe, expect, it, vi } from "vitest";

import { getSupabaseAdmin } from "@/lib/supabase";
import { getRestaurantAdminSession } from "@/lib/super-admin-auth";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase", () => ({ getSupabaseAdmin: vi.fn() }));
vi.mock("@/lib/dashboard-push", () => ({ dashboardPushPublicKey: () => "public-key" }));
vi.mock("@/lib/super-admin-auth", () => ({ getRestaurantAdminSession: vi.fn() }));

import { removeDashboardPushSubscriptionAction, saveDashboardPushSubscriptionAction } from "./push-actions";

const restaurantId = "23000000-0000-0000-0000-000000000001";
const userId = "73000000-0000-4000-8000-000000000001";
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

function session(overrides: Record<string, unknown> = {}) {
  return {
    userId,
    email: "owner@example.com",
    role: "owner",
    restaurantId,
    restaurant: { id: restaurantId, jobs_only: false },
    owner: {},
    ...overrides
  } as unknown as Awaited<ReturnType<typeof getRestaurantAdminSession>>;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getRestaurantAdminSession).mockResolvedValue(session());
});

describe("saveDashboardPushSubscriptionAction", () => {
  it("saves the subscription for the signed-in user and their current restaurant", async () => {
    const { admin, calls } = fakeAdmin();
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);

    expect(await saveDashboardPushSubscriptionAction(subscription)).toEqual({ ok: true });
    const upsert = calls.find((call) => call.op === "upsert");
    expect(upsert?.table).toBe("dashboard_push_subscriptions");
    expect(upsert?.args[0]).toMatchObject({
      restaurant_id: restaurantId,
      user_id: userId,
      endpoint: subscription.endpoint,
      disabled_at: null
    });
    expect(upsert?.args[1]).toEqual({ onConflict: "restaurant_id,user_id,endpoint" });
  });

  it("refuses when nobody is signed in", async () => {
    vi.mocked(getRestaurantAdminSession).mockResolvedValue(null);
    const { admin, calls } = fakeAdmin();
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    expect(await saveDashboardPushSubscriptionAction(subscription)).toEqual({ ok: false, error: "Please sign in again." });
    expect(calls).toHaveLength(0);
  });

  it("refuses push endpoints that aren't a real push service", async () => {
    const { admin, calls } = fakeAdmin();
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    const result = await saveDashboardPushSubscriptionAction({ ...subscription, endpoint: "https://attacker.example/hook" });
    expect(result.ok).toBe(false);
    expect(calls).toHaveLength(0);
  });

  it("refuses jobs-only accounts, which get no orders", async () => {
    vi.mocked(getRestaurantAdminSession).mockResolvedValue(session({ restaurant: { id: restaurantId, jobs_only: true } }));
    const { admin, calls } = fakeAdmin();
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    expect((await saveDashboardPushSubscriptionAction(subscription)).ok).toBe(false);
    expect(calls).toHaveLength(0);
  });

  it("disables all but the newest five subscriptions of this user", async () => {
    const rows = Array.from({ length: 7 }, (_, index) => ({ id: `sub-${index}` }));
    const { admin, calls } = fakeAdmin(rows);
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    await saveDashboardPushSubscriptionAction(subscription);
    const update = calls.find((call) => call.op === "update");
    expect(update?.filters).toEqual(
      expect.arrayContaining([
        ["eq", "restaurant_id", restaurantId],
        ["eq", "user_id", userId],
        ["in", "id", ["sub-5", "sub-6"]]
      ])
    );
  });
});

describe("removeDashboardPushSubscriptionAction", () => {
  it("only turns off this user's subscription in this restaurant", async () => {
    const { admin, calls } = fakeAdmin();
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    expect(await removeDashboardPushSubscriptionAction(subscription.endpoint)).toEqual({ ok: true });
    expect(calls[0].op).toBe("update");
    expect(calls[0].filters).toEqual([
      ["eq", "restaurant_id", restaurantId],
      ["eq", "user_id", userId],
      ["eq", "endpoint", subscription.endpoint]
    ]);
  });
});
