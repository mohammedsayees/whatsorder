import { describe, expect, it, vi } from "vitest";
import {
  MENU_AI_DAILY_CALL_LIMIT,
  MENU_AI_FEATURES,
  MENU_AI_LIMIT_MESSAGE,
  checkMenuAiDailyLimit,
  menuAiAllowed,
  uaeDayStartIso
} from "./menu-ai-limit";

function fakeAdmin(result: { count: number | null; error: { message: string } | null }) {
  const calls: Record<string, unknown[]> = {};
  const builder = {
    select: (...args: unknown[]) => ((calls.select = args), builder),
    eq: (...args: unknown[]) => ((calls.eq = args), builder),
    in: (...args: unknown[]) => ((calls.in = args), builder),
    gte: (...args: unknown[]) => ((calls.gte = args), Promise.resolve(result))
  };
  const from = vi.fn(() => builder);
  return { admin: { from } as never, from, calls };
}

describe("uaeDayStartIso", () => {
  it("is 20:00 UTC of the previous UTC day just after UAE midnight", () => {
    // 2026-12-04 00:30 in the UAE = 2026-12-03 20:30 UTC
    expect(uaeDayStartIso(Date.parse("2026-12-03T20:30:00Z"))).toBe("2026-12-03T20:00:00.000Z");
  });

  it("stays on the same UAE day late in the UTC afternoon", () => {
    expect(uaeDayStartIso(Date.parse("2026-12-04T19:59:00Z"))).toBe("2026-12-03T20:00:00.000Z");
  });
});

describe("menuAiAllowed", () => {
  it("allows below the limit and blocks at it", () => {
    expect(menuAiAllowed(0)).toBe(true);
    expect(menuAiAllowed(MENU_AI_DAILY_CALL_LIMIT - 1)).toBe(true);
    expect(menuAiAllowed(MENU_AI_DAILY_CALL_LIMIT)).toBe(false);
  });
});

describe("checkMenuAiDailyLimit", () => {
  const now = Date.parse("2026-12-04T10:00:00Z");

  it("counts only this restaurant's menu AI features since UAE midnight", async () => {
    const { admin, from, calls } = fakeAdmin({ count: 3, error: null });
    await expect(checkMenuAiDailyLimit(admin, "r1", now)).resolves.toEqual({ allowed: true });
    expect(from).toHaveBeenCalledWith("ai_usage_events");
    expect(calls.eq).toEqual(["restaurant_id", "r1"]);
    expect(calls.in).toEqual(["feature", [...MENU_AI_FEATURES]]);
    expect(calls.gte).toEqual(["created_at", "2026-12-03T20:00:00.000Z"]);
  });

  it("blocks once the daily limit is used", async () => {
    const { admin } = fakeAdmin({ count: MENU_AI_DAILY_CALL_LIMIT, error: null });
    await expect(checkMenuAiDailyLimit(admin, "r1", now)).resolves.toEqual({
      allowed: false,
      error: MENU_AI_LIMIT_MESSAGE
    });
  });

  it("fails closed when usage can't be read", async () => {
    const { admin } = fakeAdmin({ count: null, error: { message: "boom" } });
    const result = await checkMenuAiDailyLimit(admin, "r1", now);
    expect(result.allowed).toBe(false);
  });
});
