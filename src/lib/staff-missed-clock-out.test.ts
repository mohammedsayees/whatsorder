import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_LATE_RULES, type LateRules } from "@/lib/staff-late";

vi.mock("server-only", () => ({}));

let rules: LateRules;
let openSessions: unknown[];
const sendAlert = vi.fn(async (..._args: unknown[]) => ({ sent: 1, failed: 0, recorded: true }));
const hasTargets = vi.fn(async (..._args: unknown[]) => true);
const staffRows = [
  { id: "firoz", full_name: "Firoz", status: "active" },
  { id: "gone", full_name: "Gone", status: "left" }
];

vi.mock("@/lib/staff-attendance-data", () => ({
  getLateRules: async () => rules,
  getOpenSessions: async () => openSessions
}));
vi.mock("@/lib/staff-alerts", () => ({
  sendStaffAlert: (...args: unknown[]) => sendAlert(...args),
  staffAlertHasTargets: (...args: unknown[]) => hasTargets(...args)
}));
vi.mock("@/lib/staff-roster-data", () => ({
  getRosterEntries: async () => [
    { staff_id: "firoz", work_date: "2026-12-13", entry_kind: "shift", start_time: "16:00:00", end_time: "04:00:00" }
  ]
}));
vi.mock("@/lib/supabase", () => ({
  getSupabaseAdmin: () => ({
    from: (table: string) => {
      const builder: Record<string, unknown> = {};
      for (const name of ["select", "eq", "in"]) builder[name] = () => builder;
      builder.maybeSingle = () =>
        Promise.resolve({ data: { name: "Chai Xpress", country_code: "AE", time_zone: "Asia/Dubai" }, error: null });
      builder.then = (resolve: (value: unknown) => unknown) =>
        Promise.resolve({ data: table === "staff_members" ? staffRows : [], error: null }).then(resolve);
      return builder;
    }
  })
}));

import { runMissedClockOutCheck } from "./staff-missed-clock-out";

const restaurantId = "23000000-0000-0000-0000-000000000001";
const session = (id: string, staffId: string) => ({
  id,
  staff_id: staffId,
  work_date: "2026-12-13",
  clock_in_at: "2026-12-13T12:05:00.000Z",
  clock_out_at: null
});
// 5:30 am Dubai, 14 Dec: Firoz's 4pm–4am shift ended 90 minutes ago.
const now = "2026-12-14T01:30:00.000Z";

describe("runMissedClockOutCheck", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rules = { ...DEFAULT_LATE_RULES, noShowEnabled: true, alertGroupJid: "120363000000000000@g.us" };
    openSessions = [session("s1", "firoz"), session("s2", "gone")];
  });

  it("reminds the group once per session, skipping people who have left", async () => {
    expect(await runMissedClockOutCheck(restaurantId, now)).toEqual({ alerted: 1 });
    expect(sendAlert).toHaveBeenCalledTimes(1);
    const input = sendAlert.mock.calls[0][0] as { message: string; team: Record<string, unknown> };
    expect(input.message).toContain("Firoz hasn't clocked out (in at 4:05");
    expect(input.message).toContain("shift ended 4:00");
    expect(input.team).toMatchObject({
      kind: "punch",
      subjectStaffId: "firoz",
      dedupeKey: "missed_clock_out_auto:s1",
      onlyOnce: true
    });
  });

  it("doesn't count a reminder that was already sent", async () => {
    sendAlert.mockResolvedValueOnce({ sent: 0, failed: 0, recorded: false });
    expect(await runMissedClockOutCheck(restaurantId, now)).toEqual({ alerted: 0 });
  });

  it("is off with no-show alerts, and quiet before the shift ends", async () => {
    rules = { ...rules, noShowEnabled: false };
    expect(await runMissedClockOutCheck(restaurantId, now)).toEqual({ alerted: 0, skipped: "disabled" });
    rules = { ...rules, noShowEnabled: true };
    expect(await runMissedClockOutCheck(restaurantId, "2026-12-13T20:00:00.000Z")).toEqual({ alerted: 0 });
    expect(sendAlert).not.toHaveBeenCalled();
  });
});
