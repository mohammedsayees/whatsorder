import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const sendNotification = vi.fn();
vi.mock("web-push", () => ({ default: { setVapidDetails: vi.fn(), sendNotification: (...args: unknown[]) => sendNotification(...args) } }));

import { newOrderPushPayload, sendDashboardPush } from "./dashboard-push";

const restaurantId = "23000000-0000-0000-0000-000000000001";
const memberId = "73000000-0000-4000-8000-000000000001";
const removedId = "73000000-0000-4000-8000-000000000002";
const orderId = "93000000-0000-4000-8000-00000000abcd";

type Update = { values: unknown; filters: unknown[][] };

function fakeAdmin(subscriptions: unknown[], members: string[]) {
  const updates: Update[] = [];
  const queried: Array<{ table: string; filters: unknown[][] }> = [];
  const from = (table: string) => {
    const filters: unknown[][] = [];
    queried.push({ table, filters });
    let isUpdate = false;
    const builder: Record<string, unknown> = {
      select: () => builder,
      order: () => builder,
      update: (values: unknown) => {
        isUpdate = true;
        updates.push({ values, filters });
        return builder;
      },
      eq: (...args: unknown[]) => {
        filters.push(["eq", ...args]);
        return builder;
      },
      in: (...args: unknown[]) => {
        filters.push(["in", ...args]);
        return builder;
      },
      is: () => builder,
      not: () => builder,
      limit: () => Promise.resolve({ data: subscriptions, error: null }),
      then: (resolve: (value: unknown) => unknown) =>
        Promise.resolve(
          !isUpdate && table === "restaurant_users"
            ? { data: members.map((user_id) => ({ user_id })), error: null }
            : { data: null, error: null }
        ).then(resolve)
    };
    return builder;
  };
  return { admin: { from }, updates, queried };
}

const row = (id: string, userId: string, endpoint: string) => ({
  id,
  restaurant_id: restaurantId,
  user_id: userId,
  endpoint,
  p256dh: "p256dh-key-0123456789",
  auth: "auth-secret-123",
  failure_count: 0
});

const payload = newOrderPushPayload({
  orderId,
  restaurantName: "Chai Spot",
  fulfilmentType: "delivery",
  total: 42.5
});

beforeEach(() => {
  process.env.WEB_PUSH_PUBLIC_KEY = "public-key";
  process.env.WEB_PUSH_PRIVATE_KEY = "private-key";
  sendNotification.mockReset();
});

afterEach(() => {
  delete process.env.WEB_PUSH_PUBLIC_KEY;
  delete process.env.WEB_PUSH_PRIVATE_KEY;
});

describe("newOrderPushPayload", () => {
  it("names the order, how it's served and the total, and opens it on the Orders page", () => {
    expect(payload.title).toBe("🛎️ New order #0000ABCD");
    expect(payload.body).toContain("Chai Spot · Delivery ·");
    expect(payload.body).toContain("42.50");
    expect(payload.tag).toBe(`new-order-${orderId}`);
    expect(payload.url).toBe(`/admin/orders?highlight=${orderId}`);
  });
});

describe("sendDashboardPush", () => {
  it("sends only to users who are still members of the restaurant", async () => {
    const { admin } = fakeAdmin(
      [
        row("sub-1", memberId, "https://fcm.googleapis.com/fcm/send/member"),
        row("sub-2", removedId, "https://fcm.googleapis.com/fcm/send/removed")
      ],
      [memberId]
    );
    sendNotification.mockResolvedValue({});
    const accepted = await sendDashboardPush({ admin: admin as never, restaurantId, payload });
    expect(accepted).toBe(1);
    expect(sendNotification).toHaveBeenCalledTimes(1);
    expect(sendNotification.mock.calls[0][0].endpoint).toContain("/member");
  });

  it("never contacts endpoints outside the push-service allowlist", async () => {
    const { admin } = fakeAdmin([row("sub-1", memberId, "https://attacker.example/hook")], [memberId]);
    expect(await sendDashboardPush({ admin: admin as never, restaurantId, payload })).toBe(0);
    expect(sendNotification).not.toHaveBeenCalled();
  });

  it("disables a subscription the push service says is gone", async () => {
    const { admin, updates } = fakeAdmin([row("sub-1", memberId, "https://fcm.googleapis.com/fcm/send/gone")], [memberId]);
    sendNotification.mockRejectedValue(Object.assign(new Error("gone"), { statusCode: 410 }));
    expect(await sendDashboardPush({ admin: admin as never, restaurantId, payload })).toBe(0);
    expect(updates).toHaveLength(1);
    expect(updates[0].values).toMatchObject({ failure_count: 1 });
    expect((updates[0].values as { disabled_at: string | null }).disabled_at).not.toBeNull();
    expect(updates[0].filters).toContainEqual(["eq", "restaurant_id", restaurantId]);
  });

  it("does nothing when push isn't configured", async () => {
    delete process.env.WEB_PUSH_PRIVATE_KEY;
    const { admin, queried } = fakeAdmin([row("sub-1", memberId, "https://fcm.googleapis.com/fcm/send/x")], [memberId]);
    expect(await sendDashboardPush({ admin: admin as never, restaurantId, payload })).toBe(0);
    expect(queried).toHaveLength(0);
  });
});
