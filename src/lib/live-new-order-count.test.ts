import { describe, expect, it, vi } from "vitest";

import {
  getLiveNewOrderCount,
  publishNewOrderCount,
  subscribeNewOrderCount
} from "@/lib/live-new-order-count";

describe("live new-order count", () => {
  it("starts unknown, then tells subscribers about real changes only", () => {
    expect(getLiveNewOrderCount()).toBeNull();
    const listener = vi.fn();
    const unsubscribe = subscribeNewOrderCount(listener);

    publishNewOrderCount(1);
    publishNewOrderCount(1);
    expect(getLiveNewOrderCount()).toBe(1);
    expect(listener).toHaveBeenCalledTimes(1);

    unsubscribe();
    publishNewOrderCount(0);
    expect(getLiveNewOrderCount()).toBe(0);
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
