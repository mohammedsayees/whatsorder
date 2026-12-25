import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { demoRestaurant } from "@/lib/demo-data";
import {
  OFFLINE_POS_CACHE,
  OFFLINE_POS_MARKER,
  OFFLINE_POS_PATH,
  offlineRestaurant,
  shellAssetPaths,
  usableSnapshot
} from "@/lib/offline-pos";
import { renderOrderTickets } from "@/lib/order-print";
import { staffPayloadToPrintableOrder, type StaffOrderPayload } from "@/lib/staff-order-payload";

describe("offline New order", () => {
  it("finds each script and stylesheet once, from tags and embedded data", () => {
    const html =
      '<link href="/_next/static/css/a1.css?dpl=x&amp;v=2"/><script src="/_next/static/chunks/app/pos-offline/page-1.js"></script>' +
      '<script>self.__next_f.push([1,"I[1,[\\"2\\",\\"static/chunks/2-ab.js\\",\\"static/chunks/app/pos-offline/page-1.js\\"]"])</script>';
    expect(shellAssetPaths(html)).toEqual([
      "/_next/static/css/a1.css?dpl=x&v=2",
      "/_next/static/chunks/app/pos-offline/page-1.js",
      "/_next/static/chunks/2-ab.js"
    ]);
  });

  it("never keeps owner details or internal notes on the device", () => {
    const saved = JSON.stringify(
      offlineRestaurant({
        ...demoRestaurant,
        owner_email: "owner@private.test",
        owner_phone: "971500009999",
        internal_notes: "private note",
        daily_summary_phone: "971500008888"
      })
    );
    expect(saved).not.toMatch(/private|971500009999|971500008888/);
    expect(saved).toContain(demoRestaurant.name);
  });

  it("opens a copy up to 7 days old, in the current format", () => {
    const now = Date.parse("2026-12-25T10:00:00Z");
    const at = (savedAt: string, version = 1) => ({ version, savedAt });
    expect(usableSnapshot(at("2026-12-19T10:00:00Z"), now)).not.toBeNull();
    expect(usableSnapshot(at("2026-12-17T10:00:00Z"), now)).toBeNull();
    expect(usableSnapshot(at("2026-12-25T09:00:00Z", 0), now)).toBeNull();
    expect(usableSnapshot(at("nonsense"), now)).toBeNull();
    expect(usableSnapshot(undefined, now)).toBeNull();
  });

  it("uses the same names in the worker and the page", () => {
    const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
    const worker = read("../../public/dashboard-sw.js");
    expect(worker).toContain(`"${OFFLINE_POS_CACHE}"`);
    expect(worker).toContain(`"${OFFLINE_POS_PATH}"`);
    expect(read("../app/pos-offline/page.tsx")).toContain(OFFLINE_POS_MARKER);
  });

  it("prints a provisional bill with the delivery fee, never as a tax invoice", () => {
    const payload = {
      clientOrderId: "43000000-0000-4000-8000-0000abcdef12",
      restaurantId: "r",
      punchedAt: new Date().toISOString(),
      action: "paid_cash",
      fulfilmentType: "delivery",
      items: [{ item_id: "tea", name: "Tea", price: 5, quantity: 2 }]
    } as unknown as StaffOrderPayload;
    const order = staffPayloadToPrintableOrder(payload, 3);
    expect(order.total).toBe(13);
    expect(staffPayloadToPrintableOrder({ ...payload, fulfilmentType: "takeaway" }, 3).total).toBe(10);
    const html = renderOrderTickets({
      order,
      restaurant: demoRestaurant,
      kinds: ["receipt"],
      reprint: { kot: false, receipt: false },
      provisional: true
    });
    expect(html).toContain("PROVISIONAL BILL");
    expect(html).toContain("not a tax invoice");
    expect(html).toContain("Order #ABCDEF12");
    expect(html).not.toContain("ORDER RECEIPT");
  });
});
