import { beforeEach, describe, expect, it, vi } from "vitest";

import { getLateRules, getOpenSession } from "@/lib/staff-attendance-data";
import { setChecklistTick, takeChecklistCover } from "@/lib/staff-checklist-data";
import { sendStaffAlert } from "@/lib/staff-alerts";
import { resolveStaffForDevice } from "@/lib/staff-portal-data";

const afterTasks: Array<() => Promise<void>> = [];

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({ get: () => ({ value: "device-secret" }) }))
}));
vi.mock("@/lib/staff-portal-data", () => ({
  STAFF_DEVICE_COOKIE: "wo_staff_device",
  STAFF_TOKEN_PATTERN: /^[A-Za-z0-9_-]{30,64}$/,
  resolveStaffForDevice: vi.fn()
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/server", () => ({ after: (task: () => Promise<void>) => afterTasks.push(task) }));
vi.mock("@/lib/staff-attendance-data", () => ({ getOpenSession: vi.fn(), getLateRules: vi.fn() }));
vi.mock("@/lib/staff-checklist-data", () => ({ setChecklistTick: vi.fn(), takeChecklistCover: vi.fn() }));
vi.mock("@/lib/staff-alerts", () => ({
  sendStaffAlert: vi.fn(),
  staffAlertHasTargets: vi.fn(
    async (_restaurantId: string, rules: { alertPhones: string[]; alertGroupJid: string | null }) =>
      Boolean(rules.alertGroupJid) || rules.alertPhones.length > 0
  )
}));
vi.mock("@/lib/supabase", () => ({
  getSupabaseAdmin: () => ({
    from: () => {
      const builder = {
        select: () => builder,
        eq: () => builder,
        maybeSingle: () => Promise.resolve({ data: { name: "Chai Xpress" }, error: null })
      };
      return builder;
    }
  })
}));

import { takeChecklistAction, tickChecklistItemAction } from "./checklist-actions";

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
  afterTasks.length = 0;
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

describe("takeChecklistAction", () => {
  const take = (values: Record<string, string> = {}) => {
    const data = new FormData();
    for (const [key, value] of Object.entries({ token, checklist_id: checklistId, ...values })) data.set(key, value);
    return data;
  };

  it("takes the list for the link's own shift and tells the group if it had been told", async () => {
    vi.mocked(takeChecklistCover).mockResolvedValue({
      ok: true,
      checklistName: "Opening",
      absentNote: "Sara: on leave",
      groupWasTold: true
    });
    vi.mocked(getLateRules).mockResolvedValue({ alertPhones: ["971500000000"], alertGroupJid: "group@g.us" } as never);
    expect(await takeChecklistAction(take({ staff_id: "someone-else" }))).toEqual({ ok: true });
    expect(takeChecklistCover).toHaveBeenCalledWith({ restaurantId, staffId, workDate: "2026-12-07", checklistId });
    expect(afterTasks).toHaveLength(1);
    await afterTasks[0]();
    expect(sendStaffAlert).toHaveBeenCalledWith({
      restaurantId,
      rules: { alertPhones: [], alertGroupJid: "group@g.us" },
      message: "✅ Chai Xpress: Ali Khan is doing Opening today (Sara: on leave).",
      team: {
        kind: "checklist_covered",
        title: "✅ Ali Khan took over Opening",
        subjectStaffId: expect.any(String),
        restaurantName: "Chai Xpress"
      }
    });
  });

  it("posts nothing when the group wasn't told, and says who already took it", async () => {
    vi.mocked(takeChecklistCover).mockResolvedValueOnce({
      ok: true,
      checklistName: "Opening",
      absentNote: "Sara: on leave",
      groupWasTold: false
    });
    expect(await takeChecklistAction(take())).toEqual({ ok: true });
    expect(afterTasks).toHaveLength(0);

    vi.mocked(takeChecklistCover).mockResolvedValueOnce({ ok: false, reason: "taken", takenByName: "Omar" });
    expect((await takeChecklistAction(take())).error).toBe("Omar is already doing this list today.");
    vi.mocked(takeChecklistCover).mockResolvedValueOnce({ ok: false, reason: "not_available" });
    expect((await takeChecklistAction(take())).error).toContain("Refresh");
  });

  it("refuses bad input, other phones and people not clocked in", async () => {
    expect((await takeChecklistAction(take({ checklist_id: "x" }))).error).toBeDefined();
    vi.mocked(resolveStaffForDevice).mockResolvedValueOnce(null);
    expect((await takeChecklistAction(take())).error).toContain("isn't active on this phone");
    vi.mocked(getOpenSession).mockResolvedValueOnce(null);
    expect((await takeChecklistAction(take())).error).toContain("not clocked in");
    expect(takeChecklistCover).not.toHaveBeenCalled();
  });
});
