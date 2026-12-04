import { beforeEach, describe, expect, it, vi } from "vitest";
import { submitStaffOrderAction, addItemsToOrderAction, collectPaymentAndCompleteAction, attachCreditCustomerAndChargeAction, changeOrderPaymentMethodAction, reduceItemsFromOrderAction } from "./actions";
import { getSupabaseAdmin } from "@/lib/supabase";
import { requireRestaurantAdmin } from "@/lib/super-admin-auth";
import { getMenu } from "@/lib/data";
import { scheduleOrderNotifications } from "@/lib/notification-jobs";
import type { StaffOrderPayload } from "@/lib/staff-order-payload";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ getSupabaseAdmin: vi.fn() }));
vi.mock("@/lib/super-admin-auth", () => ({ requireRestaurantAdmin: vi.fn() }));
vi.mock("@/lib/data", () => ({ getMenu: vi.fn(), getMenuOffers: vi.fn(), getMenuOptionCatalog: vi.fn() }));
vi.mock("@/lib/notification-jobs", () => ({ scheduleOrderNotifications: vi.fn() }));
vi.mock("@/lib/web-push", () => ({ sendOrderStatusPushNotification: vi.fn() }));
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }));
const rid = "23000000-0000-0000-0000-000000000001";
const oid = "43000000-0000-0000-0000-000000000001";
const payload = { restaurantId: rid, clientOrderId: oid, items: [] } as unknown as StaffOrderPayload;

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(requireRestaurantAdmin).mockResolvedValue({
    restaurantId: rid, userId: "actor", role: "staff", restaurant: { id: rid, country_code: "AE" }
  } as never);
});

describe("offline order replay", () => {
  it("recovers an add-on before checking a changed menu", async () => {
    const addition = { parent_order_id: oid, resulting_order_id: oid, mode: "amended", added_items: [{ name: "Old tea", price: 5, quantity: 1 }], added_subtotal: 5 };
    const query = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: addition, error: null }),
      single: vi.fn().mockResolvedValue({ data: { id: oid }, error: null }) };
    vi.mocked(getSupabaseAdmin).mockReturnValue({ from: vi.fn(() => query) } as never);
    const result = await addItemsToOrderAction(oid, { clientOrderId: oid, items: [] });
    expect(result.success).toBe("Items already added.");
    expect(result.order?.items).toEqual(addition.added_items);
    expect(getMenu).not.toHaveBeenCalled();
    expect(query.eq).toHaveBeenCalledWith("restaurant_id", rid);
  });
  it("returns the saved order after a lost response even when the menu is unavailable", async () => {
    const order = { id: oid, items: [{ name: "Discontinued tea" }] };
    const query = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: order, error: null }) };
    vi.mocked(getSupabaseAdmin).mockReturnValue({ from: vi.fn(() => query) } as never);
    vi.mocked(getMenu).mockRejectedValue(new Error("menu unavailable"));
    expect(await submitStaffOrderAction(payload)).toEqual({ success: "Order already synced.", order });
    expect(getMenu).not.toHaveBeenCalled();
    expect(query.eq.mock.calls).toEqual([["restaurant_id", rid], ["client_order_id", oid]]);
  });

  it("rejects a different tenant before looking up the replay", async () => {
    const from = vi.fn();
    vi.mocked(getSupabaseAdmin).mockReturnValue({ from } as never);
    expect((await submitStaffOrderAction({ ...payload, restaurantId: "other" })).error).toContain("different restaurant");
    expect(from).not.toHaveBeenCalled();
  });

  it("does not attempt a new insert when replay lookup fails", async () => {
    const query = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: null, error: { message: "offline" } }) };
    vi.mocked(getSupabaseAdmin).mockReturnValue({ from: vi.fn(() => query) } as never);
    expect((await submitStaffOrderAction(payload)).error).toContain("could not be checked");
    expect(getMenu).not.toHaveBeenCalled();
  });

  it("tenant-scopes the selected credit customer before reading the menu", async () => {
    const queries = new Map<string, { eq: ReturnType<typeof vi.fn> }>();
    const from = vi.fn((table: string) => {
      const query = {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null })
      };
      queries.set(table, query);
      return query;
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue({ from } as never);

    const result = await submitStaffOrderAction({
      ...payload,
      customerId: "59000000-0000-0000-0000-000000000001"
    });

    expect(result.error).toContain("no longer available");
    expect(queries.get("customers")?.eq).toHaveBeenCalledWith(
      "restaurant_id",
      rid
    );
    expect(queries.get("customer_credit_accounts")?.eq).toHaveBeenCalledWith(
      "restaurant_id",
      rid
    );
    expect(getMenu).not.toHaveBeenCalled();
  });
});

describe("transactional payment actions", () => {
  function setup(data: unknown, error: unknown = null) {
    const rpc = vi.fn().mockResolvedValue({ data, error });
    const from = vi.fn(() => { throw new Error("Unexpected nontransactional write"); });
    vi.mocked(getSupabaseAdmin).mockReturnValue({ rpc, from } as never);
    const form = new FormData();
    form.set("order_id", oid);
    form.set("payment_method", "Cash on Delivery");
    return { rpc, from, form };
  }

  it("collects and completes with one RPC", async () => {
    const { rpc, from, form } = setup({ order_id: oid, changed: true });
    await collectPaymentAndCompleteAction(form);
    expect(rpc).toHaveBeenCalledWith("record_order_payment_async", {
      target_restaurant_id: rid, target_order_id: oid, requested_payment_method: "Cash on Delivery",
      complete_order: true, event_actor_user_id: "actor"
    });
    expect(from).not.toHaveBeenCalled();
    expect(scheduleOrderNotifications).toHaveBeenCalledOnce();
  });

  it("does not send another notification for a completed retry", async () => {
    const { form } = setup({ order_id: oid, changed: false });
    await collectPaymentAndCompleteAction(form);
    expect(scheduleOrderNotifications).not.toHaveBeenCalled();
  });

  it("does not notify when the payment transaction fails", async () => {
    const { form } = setup(null, { message: "audit insert failed" });
    await expect(collectPaymentAndCompleteAction(form)).rejects.toThrow("could not be saved");
    expect(scheduleOrderNotifications).not.toHaveBeenCalled();
  });

  it("delegates corrections and audit to the transaction", async () => {
    const { rpc, from, form } = setup({ order_id: oid, changed: true });
    expect((await changeOrderPaymentMethodAction({}, form)).success).toContain("Cash");
    expect(rpc.mock.calls[0][1].complete_order).toBe(false);
    expect(from).not.toHaveBeenCalled();
  });
});

describe("order item reductions", () => {
  it("delegates a tenant-scoped, idempotent reduction to the database", async () => {
    const originalItems = [{ item_id: "tea", name: "Tea", price: 5, quantity: 2 }];
    const removedItems = [{ ...originalItems[0], quantity: 1 }];
    const order = { id: oid, items: [{ ...originalItems[0], quantity: 1 }], total: 5 };
    const rpc = vi.fn().mockResolvedValue({
      data: { order, removed_items: removedItems, reason: "Customer changed mind" },
      error: null
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue({ rpc } as never);

    const result = await reduceItemsFromOrderAction(oid, {
      clientOrderId: "93000000-0000-0000-0000-000000000001",
      expectedItems: originalItems,
      reductions: [{ lineIndex: 0, quantity: 1 }],
      reason: "Customer changed mind"
    });

    expect(result).toMatchObject({ order, removedItems, success: expect.stringContaining("removed") });
    expect(rpc).toHaveBeenCalledWith("reduce_restaurant_order_items", {
      event_actor_role: "staff",
      event_actor_user_id: "actor",
      expected_items: originalItems,
      reduction_client_order_id: "93000000-0000-0000-0000-000000000001",
      reduction_reason: "Customer changed mind",
      requested_reductions: [{ line_index: 0, quantity: 1 }],
      target_order_id: oid,
      target_restaurant_id: rid
    });
  });

  it("does not call the database for an empty reduction", async () => {
    const rpc = vi.fn();
    vi.mocked(getSupabaseAdmin).mockReturnValue({ rpc } as never);

    const result = await reduceItemsFromOrderAction(oid, {
      clientOrderId: "93000000-0000-0000-0000-000000000001",
      expectedItems: [{ item_id: "tea", name: "Tea", price: 5, quantity: 1 }],
      reductions: [],
      reason: "Customer changed mind"
    });

    expect(result.error).toContain("Choose at least one");
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("attach credit customer after the KOT", () => {
  const cid = "59000000-0000-0000-0000-000000000001";
  const open = { id: oid, status: "Preparing", payment_method: null, customer_id: null, customer_name: "Walk-in", customer_phone: "" };

  function setup(opts: { order?: unknown; account?: unknown; rpc?: unknown } = {}) {
    const updates: unknown[] = [];
    const eqs: Array<[string, unknown]> = [];
    const results: Record<string, unknown> = {
      orders: "order" in opts ? opts.order : open,
      customers: { id: cid, name: "Acme Co", phone: "+971500000000" },
      customer_credit_accounts: "account" in opts ? opts.account : { is_enabled: true }
    };
    const from = vi.fn((table: string) => {
      const q: Record<string, unknown> = {};
      q.select = vi.fn(() => q);
      q.eq = vi.fn((column: string, value: unknown) => { eqs.push([column, value]); return q; });
      q.is = vi.fn(() => Promise.resolve({ error: null }));
      q.update = vi.fn((values: unknown) => { updates.push(values); return q; });
      q.maybeSingle = vi.fn(() => Promise.resolve({ data: results[table], error: null }));
      return q;
    });
    const rpc = vi.fn().mockResolvedValue("rpc" in opts ? opts.rpc : { data: { order_id: oid, changed: true }, error: null });
    vi.mocked(getSupabaseAdmin).mockReturnValue({ from, rpc } as never);
    return { from, rpc, updates, eqs };
  }

  it("attaches the customer then charges through the locked RPC, scoped to the tenant", async () => {
    const { rpc, updates, eqs } = setup();
    const result = await attachCreditCustomerAndChargeAction(oid, cid);
    expect(result.success).toContain("Acme Co");
    expect(updates[0]).toEqual({ customer_id: cid, customer_name: "Acme Co", customer_phone: "+971500000000" });
    expect(rpc).toHaveBeenCalledWith("record_customer_credit_order", { target_restaurant_id: rid, target_order_id: oid, event_actor_user_id: "actor" });
    expect(eqs.filter(([column]) => column === "restaurant_id").every(([, value]) => value === rid)).toBe(true);
    expect(scheduleOrderNotifications).toHaveBeenCalledOnce();
  });

  it("refuses an order that already has a payment method", async () => {
    const { rpc, updates } = setup({ order: { ...open, payment_method: "Cash on Delivery" } });
    expect((await attachCreditCustomerAndChargeAction(oid, cid)).error).toContain("already recorded");
    expect(updates).toHaveLength(0);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("refuses a customer without an enabled credit account", async () => {
    const { rpc, updates } = setup({ account: { is_enabled: false } });
    expect((await attachCreditCustomerAndChargeAction(oid, cid)).error).toContain("not enabled");
    expect(updates).toHaveLength(0);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("restores the previous customer when the credit limit refuses the charge", async () => {
    const { updates } = setup({ rpc: { data: null, error: { message: "Customer credit limit exceeded" } } });
    const result = await attachCreditCustomerAndChargeAction(oid, cid);
    expect(result.error).toContain("credit limit");
    expect(updates[1]).toEqual({ customer_id: null, customer_name: "Walk-in", customer_phone: "" });
    expect(scheduleOrderNotifications).not.toHaveBeenCalled();
  });
});
