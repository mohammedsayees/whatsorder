import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_LATE_RULES, type LateRules } from "@/lib/staff-late";

vi.mock("server-only", () => ({}));

let rules: LateRules;
const sendAlert = vi.fn(async (..._args: unknown[]) => ({ sent: 1, failed: 0, recorded: false }));
let tables: Record<string, { data: unknown; error: null }>;
const ops: Array<{ table: string; op: string; args: unknown[] }> = [];

vi.mock("@/lib/staff-attendance-data", () => ({ getLateRules: async () => rules }));
vi.mock("@/lib/staff-alerts", () => ({
  sendStaffAlert: (...args: unknown[]) => sendAlert(...args),
  staffAlertHasTargets: vi.fn(
    async (_restaurantId: string, rules: { alertPhones: string[]; alertGroupJid: string | null }) =>
      Boolean(rules.alertGroupJid) || rules.alertPhones.length > 0
  )
}));
vi.mock("@/lib/staff-leave-data", () => ({
  getApprovedLeave: async () => [{ staff_id: "on-leave" }]
}));
vi.mock("@/lib/staff-roster-data", () => ({
  getRosterEntries: async () =>
    ["ali", "sara", "on-leave", "left"].map((staff_id) => ({
      staff_id,
      work_date: "2026-12-07",
      entry_kind: "shift",
      start_time: "17:00:00",
      end_time: "23:00:00"
    }))
}));
vi.mock("@/lib/supabase", () => ({
  getSupabaseAdmin: () => ({
    from: (table: string) => {
      let op = "select";
      const builder: Record<string, unknown> = {};
      for (const name of ["upsert", "delete"]) {
        builder[name] = (...args: unknown[]) => {
          op = name;
          ops.push({ table, op: name, args });
          return builder;
        };
      }
      for (const name of ["select", "eq", "in", "or", "limit"]) builder[name] = () => builder;
      builder.maybeSingle = () => Promise.resolve(tables[`${table}.${op}`] ?? { data: null, error: null });
      builder.then = (resolve: (value: unknown) => unknown) =>
        Promise.resolve(tables[`${table}.${op}`] ?? { data: [], error: null }).then(resolve);
      return builder;
    }
  })
}));

import { runNoShowCheck } from "./staff-no-show";

const restaurantId = "23000000-0000-0000-0000-000000000001";
// 5:20 pm Dubai.
const now = "2026-12-07T13:20:00.000Z";

describe("runNoShowCheck", () => {
  beforeEach(() => {
    rules = { ...DEFAULT_LATE_RULES, alertGroupJid: "120363012345678901@g.us", alertGroupName: "Staff" };
    sendAlert.mockClear();
    sendAlert.mockResolvedValue({ sent: 1, failed: 0, recorded: false });
    ops.length = 0;
    tables = {
      "restaurants.select": { data: { name: "Chai Xpress", country_code: "AE", time_zone: "Asia/Dubai" }, error: null },
      "staff_members.select": {
        data: [
          { id: "ali", full_name: "Ali", status: "active", joining_date: "2026-01-01", leaving_date: null },
          { id: "sara", full_name: "Sara", status: "active", joining_date: "2026-01-01", leaving_date: null },
          { id: "on-leave", full_name: "Omar", status: "active", joining_date: "2026-01-01", leaving_date: null },
          { id: "left", full_name: "Old", status: "left", joining_date: "2026-01-01", leaving_date: "2026-11-01" }
        ],
        error: null
      },
      "staff_attendance_sessions.select": { data: [{ staff_id: "sara" }], error: null },
      "staff_no_show_alerts.select": { data: [], error: null },
      "staff_no_show_alerts.upsert": { data: [{ staff_id: "ali" }], error: null }
    };
  });

  it("claims and alerts only rostered, employed staff with no clock-in and no leave", async () => {
    expect(await runNoShowCheck(restaurantId, now)).toEqual({ alerted: 1 });
    const claim = ops.find((entry) => entry.op === "upsert");
    expect(claim?.args[0]).toEqual([
      { restaurant_id: restaurantId, staff_id: "ali", work_date: "2026-12-07", shift_start: "2026-12-07T13:00:00.000Z" }
    ]);
    expect(claim?.args[1]).toEqual({ onConflict: "restaurant_id,staff_id,work_date", ignoreDuplicates: true });
    const sent = sendAlert.mock.calls[0][0] as { restaurantId: string; message: string };
    expect(sent.restaurantId).toBe(restaurantId);
    expect(sent.message).toContain("Ali hasn't clocked in");
    expect(sent.message).toContain("20 min ago");
  });

  it("does nothing without alert targets or when turned off", async () => {
    rules = { ...DEFAULT_LATE_RULES };
    expect(await runNoShowCheck(restaurantId, now)).toEqual({ alerted: 0, skipped: "no_targets" });
    rules = { ...DEFAULT_LATE_RULES, alertPhones: ["971501234567"], noShowEnabled: false };
    expect(await runNoShowCheck(restaurantId, now)).toEqual({ alerted: 0, skipped: "disabled" });
    expect(sendAlert).not.toHaveBeenCalled();
  });

  it("never re-sends someone another check already claimed", async () => {
    tables["staff_no_show_alerts.upsert"] = { data: [], error: null };
    expect(await runNoShowCheck(restaurantId, now)).toEqual({ alerted: 0 });
    expect(sendAlert).not.toHaveBeenCalled();
  });

  it("releases the claim when every send fails so the next check retries", async () => {
    sendAlert.mockResolvedValue({ sent: 0, failed: 1, recorded: false });
    expect(await runNoShowCheck(restaurantId, now)).toEqual({ alerted: 0, skipped: "send_failed" });
    expect(ops.some((entry) => entry.table === "staff_no_show_alerts" && entry.op === "delete")).toBe(true);
  });
});
