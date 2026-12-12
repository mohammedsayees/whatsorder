import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/customer/order-status/route";
import { getOrderPushAuthorization } from "@/lib/push-auth";
import { getSupabaseAdmin } from "@/lib/supabase";

vi.mock("@/lib/push-auth", () => ({ getOrderPushAuthorization: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ getSupabaseAdmin: vi.fn() }));
vi.mock("@/lib/rider-location-data", () => ({ getCustomerRiderView: async () => null }));

const orderId = "43000000-0000-0000-0000-000000000001";
const restaurantId = "restaurant";
const request = (suffix = "") => GET(new NextRequest(
  `https://example.com/api/customer/order-status?restaurantId=${restaurantId}&orderId=${orderId}${suffix}`
));
const query = {
  select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(),
  limit: vi.fn(), maybeSingle: vi.fn()
};
const from = vi.fn(() => query);

describe("private status polls", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getOrderPushAuthorization).mockResolvedValue({ restaurantId, orderId });
    vi.mocked(getSupabaseAdmin).mockReturnValue({ from } as never);
    query.limit.mockResolvedValue({ data: [], error: null });
  });

  it.each(["", "&payment"])("denies another restaurant before querying %s", async suffix => {
    vi.mocked(getOrderPushAuthorization).mockResolvedValue({ restaurantId: "other", orderId });
    const response = await request(suffix);
    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(from).not.toHaveBeenCalled();
  });

  it("projects progress and arrival with just two tenant-scoped reads", async () => {
    query.maybeSingle.mockResolvedValue({ data: {
      status: "Accepted", customer_arrival_note: "Bay 2", total: 90, items: ["secret"]
    } });
    const response = await request();
    const snapshot = await response.json();
    expect(snapshot.customer_arrival_note).toBe("Bay 2");
    expect(snapshot).not.toHaveProperty("items");
    expect(snapshot).not.toHaveProperty("total");
    expect(from.mock.calls).toEqual([["orders"], ["order_status_events"]]);
    expect(query.select.mock.calls).toEqual([
      ["status,created_at,fulfilment_type,customer_arrived_at,customer_arrival_note"],
      ["to_status,created_at"]
    ]);
    expect(query.eq.mock.calls).toEqual([
      ["restaurant_id", restaurantId], ["id", orderId],
      ["restaurant_id", restaurantId], ["order_id", orderId]
    ]);
  });

  it("keeps tracking on older schemas without arrival columns", async () => {
    query.maybeSingle.mockResolvedValueOnce({ error: { code: "42703" } })
      .mockResolvedValueOnce({ data: { status: "Preparing" } });
    expect(await (await request()).json()).toMatchObject({ status: "Preparing", customer_arrived_at: null });
    expect(query.select).toHaveBeenLastCalledWith("status,created_at,fulfilment_type");
  });

  it.each([["pending", 202], ["paid", 200], ["failed", 200], [null, 404]] as const)(
    "checks only the payment field for %s", async (status, code) => {
      query.maybeSingle.mockResolvedValue({ data: { online_payment_status: status } });
      const response = await request("&payment");
      expect(response.status).toBe(code);
      expect(await response.text()).toBe("");
      expect(query.select.mock.calls).toEqual([["online_payment_status"]]);
      expect(query.eq.mock.calls).toEqual([["restaurant_id", restaurantId], ["id", orderId]]);
    });
});
