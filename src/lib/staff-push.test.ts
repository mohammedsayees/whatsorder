import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const sendNotification = vi.fn();
vi.mock("web-push", () => ({ default: { setVapidDetails: vi.fn(), sendNotification: (...args: unknown[]) => sendNotification(...args) } }));

import { sendStaffPush, shiftReminderPushPayload } from "./staff-push";

const restaurantId = "23000000-0000-0000-0000-000000000001";
const staffId = "63000000-0000-4000-8000-000000000001";

function fakeAdmin(rows: unknown[]) {
  const updates: Array<{ values: unknown; filters: unknown[][] }> = [];
  const from = () => {
    let update: { values: unknown; filters: unknown[][] } | null = null;
    const filters: unknown[][] = [];
    const builder: Record<string, unknown> = {
      select: () => builder,
      update: (values: unknown) => {
        update = { values, filters };
        updates.push(update);
        return builder;
      },
      eq: (...args: unknown[]) => {
        filters.push(args);
        return builder;
      },
      is: () => builder,
      limit: () => Promise.resolve({ data: rows, error: null }),
      then: (resolve: (value: unknown) => unknown) => Promise.resolve({ data: null, error: null }).then(resolve)
    };
    return builder;
  };
  return { admin: { from }, updates };
}

const row = (id: string, endpoint: string) => ({
  id,
  restaurant_id: restaurantId,
  staff_id: staffId,
  endpoint,
  p256dh: "p256dh-key-0123456789",
  auth: "auth-secret-123",
  failure_count: 0
});

describe("staff push", () => {
  beforeEach(() => {
    vi.stubEnv("WEB_PUSH_PUBLIC_KEY", "public");
    vi.stubEnv("WEB_PUSH_PRIVATE_KEY", "private");
    sendNotification.mockReset();
  });
  afterEach(() => vi.unstubAllEnvs());

  it("builds a short shift payload with no staff link or name", () => {
    const payload = shiftReminderPushPayload({
      restaurantName: "Chai Xpress",
      shiftStart: "5:00 pm",
      minutesUntil: 15,
      shiftStartIso: "2026-12-07T13:00:00.000Z"
    });
    expect(payload).toEqual({
      title: "⏰ Shift at 5:00 pm",
      body: "Your shift at Chai Xpress starts in 15 min. Tap to open your staff page and clock in.",
      tag: "shift-2026-12-07T13:00:00.000Z"
    });
  });

  it("sends to allowed endpoints and disables expired subscriptions", async () => {
    const { admin, updates } = fakeAdmin([
      row("ok", "https://fcm.googleapis.com/fcm/send/a"),
      row("gone", "https://web.push.apple.com/b"),
      row("bad-host", "https://evil.example/c")
    ]);
    sendNotification.mockResolvedValueOnce({}).mockRejectedValueOnce(Object.assign(new Error("gone"), { statusCode: 410 }));

    const sent = await sendStaffPush({
      admin: admin as never,
      restaurantId,
      staffId,
      payload: { title: "t", body: "b", tag: "x" }
    });

    expect(sent).toBe(1);
    expect(sendNotification).toHaveBeenCalledTimes(2);
    expect(updates[0].values).toMatchObject({ failure_count: 0 });
    expect(updates[1].values).toMatchObject({ disabled_at: expect.any(String), failure_count: 1 });
    expect(updates[1].filters).toEqual([
      ["id", "gone"],
      ["restaurant_id", restaurantId]
    ]);
  });

  it("does nothing when push keys aren't configured", async () => {
    vi.stubEnv("WEB_PUSH_PRIVATE_KEY", "");
    const { admin } = fakeAdmin([row("ok", "https://fcm.googleapis.com/fcm/send/a")]);
    expect(await sendStaffPush({ admin: admin as never, restaurantId, staffId, payload: { title: "t", body: "b", tag: "x" } })).toBe(0);
    expect(sendNotification).not.toHaveBeenCalled();
  });
});
