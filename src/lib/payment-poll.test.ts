import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { pollPayment } from "./payment-poll";

const get = vi.fn();
const refresh = vi.fn();
const page = Object.assign(new EventTarget(), { visibilityState: "visible" });

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("document", page);
  vi.stubGlobal("fetch", get.mockReset().mockResolvedValue({ status: 202 }));
  refresh.mockClear();
  page.visibilityState = "visible";
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("backs off and refreshes once after the webhook lands", async () => {
  get.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ status: 200 });
  const stop = pollPayment("/payment", refresh);
  await vi.advanceTimersByTimeAsync(8999);
  expect(get).toHaveBeenCalledTimes(1);
  expect(refresh).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(120000);
  expect(get).toHaveBeenCalledTimes(2);
  expect(refresh).toHaveBeenCalledTimes(1);
  stop();
});

it("reconciles once at the deadline when still pending", async () => {
  const stop = pollPayment("/payment", refresh);
  await vi.advanceTimersByTimeAsync(119999);
  expect(refresh).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(refresh).toHaveBeenCalledTimes(1);
  expect(get).toHaveBeenCalledTimes(9);
  stop();
});

it("pauses in the background and cleans up on unmount", async () => {
  page.visibilityState = "hidden";
  const stop = pollPayment("/payment", refresh);
  await vi.advanceTimersByTimeAsync(9000);
  expect(get).not.toHaveBeenCalled();
  page.visibilityState = "visible";
  page.dispatchEvent(new Event("visibilitychange"));
  expect(get).toHaveBeenCalledTimes(1);
  stop();
  await vi.advanceTimersByTimeAsync(150000);
  expect(refresh).not.toHaveBeenCalled();
  expect(get).toHaveBeenCalledTimes(1);
});
