import { describe, expect, it } from "vitest";
import { groupBillLines, renderOrderTickets } from "@/lib/order-print";
import type { Order } from "@/lib/types";

const karak = { item_id: "karak", name: "Karak", price: 1, quantity: 2 };
const restaurant = { name: "Chai Xpress", whatsapp_number: "971500000000", address: null, locale: "en-AE", currency: "AED", time_zone: "Asia/Dubai" } as never;

function orderWith(items: Order["items"]): Order {
  return {
    id: "50000000-0000-4000-8000-000000000001",
    created_at: "2026-12-12T10:00:00.000Z",
    status: "Preparing",
    fulfilment_type: "takeaway",
    customer_name: "",
    customer_phone: "",
    items,
    subtotal: 3,
    total: 3,
    delivery_fee: 0,
    loyalty_discount: 0,
    payment_method: null,
    notes: null
  } as unknown as Order;
}

describe("groupBillLines", () => {
  it("merges an added line into the identical original line", () => {
    expect(groupBillLines([karak, { ...karak, quantity: 1 }])).toEqual([{ ...karak, quantity: 3 }]);
  });

  it("keeps lines apart when options, offer or unit price differ", () => {
    const large = { ...karak, price: 2, options: [{ option_id: "large", name: "Large", price_delta: 1 }] };
    const offer = { ...karak, offer_id: "promo" };
    const repriced = { ...karak, price: 1.5, quantity: 1 };
    expect(groupBillLines([karak, large, offer, repriced])).toHaveLength(4);
  });

  it("keeps first-seen order and does not mutate the input", () => {
    const tea = { item_id: "tea", name: "Tea", price: 1, quantity: 1 };
    const input = [karak, tea, { ...karak, quantity: 1 }];
    expect(groupBillLines(input).map((line) => [line.name, line.quantity])).toEqual([["Karak", 3], ["Tea", 1]]);
    expect(input[0].quantity).toBe(2);
  });
});

describe("printed bill grouping", () => {
  const order = orderWith([karak, { ...karak, quantity: 1 }]);

  it("prints one 3× Karak line on the receipt", () => {
    const html = renderOrderTickets({ order, restaurant, kinds: ["receipt"], reprint: { kot: false, receipt: false } });
    expect(html).toContain("3×");
    expect(html.match(/Karak/g)).toHaveLength(1);
  });

  it("leaves the kitchen copy as punched", () => {
    const html = renderOrderTickets({ order, restaurant, kinds: ["kot"], reprint: { kot: false, receipt: false } });
    expect(html).toContain("2×");
    expect(html).toContain("1×");
  });
});
