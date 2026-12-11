import { beforeEach, describe, expect, it, vi } from "vitest";

import { getOpenSession } from "@/lib/staff-attendance-data";
import { setChecklistTick } from "@/lib/staff-checklist-data";
import { resolveStaffForDevice } from "@/lib/staff-portal-data";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({ get: () => ({ value: "device-secret" }) }))
}));
vi.mock("@/lib/staff-portal-data", () => ({
  STAFF_DEVICE_COOKIE: "wo_staff_device",
  STAFF_TOKEN_PATTERN: /^[A-Za-z0-9_-]{30,64}$/,
  resolveStaffForDevice: vi.fn()
}));
vi.mock("@/lib/staff-attendance-data", () => ({ getOpenSession: vi.fn() }));
vi.mock("@/lib/staff-checklist-data", () => ({ setChecklistTick: vi.fn() }));

import { tickChecklistItemAction } from "./checklist-actions";

const restaurantId = "23000000-0000-0000-0000-000000000001";
const staffId = "63000000-0000-4000-8000-000000000001";
const checklistId = "73000000-0000-4000-8000-000000000001";
const itemId = "83000000-0000-4000-8000-000000000001";
const token = "A".repeat(32);
const session = { id: "s1", staff_id: staffId, work_date: "2026-12-07" };

function form(values: Record<string, string> = {}) {
  const data = new FormData();
  for (const [key, value] of Object.entries({ token, checklist_id: checklistId, item_id: itemId, done: "true", ...values })) {
    data.set(key, value);
  }
  return data;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(resolveStaffForDevice).mockResolvedValue({ restaurantId, staffId, fullName: "Ali Khan" });
  vi.mocked(getOpenSession).mockResolvedValue(session as never);
  vi.mocked(setChecklistTick).mockResolvedValue(true);
});

describe("tickChecklistItemAction", () => {
  it("saves the tick for the link's own open session", async () => {
    expect(await tickChecklistItemAction(form({ staff_id: "someone-else" }))).toEqual({ ok: true });
    expect(resolveStaffForDevice).toHaveBeenCalledWith(token, "device-secret");
    expect(getOpenSession).toHaveBeenCalledWith(restaurantId, staffId);
    expect(setChecklistTick).toHaveBeenCalledWith({ restaurantId, staffId, session, checklistId, itemId, done: true });

    await tickChecklistItemAction(form({ done: "false" }));
    expect(vi.mocked(setChecklistTick).mock.calls[1][0].done).toBe(false);
  });

  it("refuses bad input, other phones and people not clocked in", async () => {
    expect((await tickChecklistItemAction(form({ item_id: "not-a-uuid" }))).error).toBeDefined();
    expect((await tickChecklistItemAction(form({ done: "yes" }))).error).toBeDefined();

    vi.mocked(resolveStaffForDevice).mockResolvedValueOnce(null);
    expect((await tickChecklistItemAction(form())).error).toContain("isn't active on this phone");

    vi.mocked(getOpenSession).mockResolvedValueOnce(null);
    expect((await tickChecklistItemAction(form())).error).toContain("not clocked in");
    expect(setChecklistTick).not.toHaveBeenCalled();
  });

  it("asks for a refresh when the duty isn't on today's list, and survives errors", async () => {
    vi.mocked(setChecklistTick).mockResolvedValueOnce(false);
    expect((await tickChecklistItemAction(form())).error).toContain("Refresh");
    vi.mocked(setChecklistTick).mockRejectedValueOnce(new Error("down"));
    expect((await tickChecklistItemAction(form())).error).toContain("Couldn't save");
  });
});
