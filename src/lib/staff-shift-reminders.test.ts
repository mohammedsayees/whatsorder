import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ShiftReminderSettings } from "@/lib/staff-shift-reminder";

vi.mock("server-only", () => ({}));

let settings: ShiftReminderSettings;
const send = vi.fn(async (..._args: unknown[]): Promise<{ delivered: boolean; reason: string; messageId: string | null }> => ({
  delivered: true,
  reason: "accepted",
  messageId: "m"
}));
let tables: Record<string, { data: unknown; error: null }>;
const ops: Array<{ table: string; op: string; args: unknown[]; filters: unknown[][] }> = [];

let withPush = new Set<string>();
const push = vi.fn(async (..._args: unknown[]) => 1);
vi.mock("@/lib/staff-push", () => ({
  staffWithPush: async () => withPush,
  sendStaffPush: (...args: unknown[]) => push(...args),
  shiftReminderPushPayload: (input: { shiftStart: string }) => ({ title: `Shift at ${input.shiftStart}`, body: "b", tag: "t" })
}));
vi.mock("@/lib/staff-attendance-data", () => ({ getShiftReminderSettings: async () => settings }));
vi.mock("@/lib/rider-whatsapp", () => ({ sendRiderWhatsApp: (...args: unknown[]) => send(...args) }));
vi.mock("@/lib/staff-leave-data", () => ({
  getApprovedLeave: async () => [{ staff_id: "on-leave", start_date: "2026-12-07", end_date: "2026-12-07" }]
}));
vi.mock("@/lib/staff-roster-data", () => ({
  getRosterEntries: async () =>
    ["ali", "sara", "on-leave", "left", "no-phone"].map((staff_id) => ({
      staff_id,
      work_date: "2026-12-07",
      entry_kind: "shift",
      start_time: staff_id === "sara" ? "19:00:00" : "17:00:00",
      end_time: "23:00:00"
    }))
}));
vi.mock("@/lib/supabase", () => ({
  getSupabaseAdmin: () => ({
    from: (table: string) => {
      let op = "select";
      const record = { table, op, args: [] as unknown[], filters: [] as unknown[][] };
      const builder: Record<string, unknown> = {};
      for (const name of ["upsert", "delete"]) {
        builder[name] = (...args: unknown[]) => {
          op = name;
          record.op = name;
          record.args = args;
          ops.push(record);
          return builder;
        };
      }
      for (const name of ["select", "in", "limit"]) builder[name] = () => builder;
      builder.eq = (...args: unknown[]) => {
        record.filters.push(args);
        return builder;
      };
      builder.maybeSingle = () => Promise.resolve(tables[`${table}.${op}`] ?? { data: null, error: null });
      builder.then = (resolve: (value: unknown) => unknown) =>
        Promise.resolve(tables[`${table}.${op}`] ?? { data: [], error: null }).then(resolve);
      return builder;
    }
  })
}));

import { runShiftReminders } from "./staff-shift-reminders";

const restaurantId = "23000000-0000-0000-0000-000000000001";
// 4:50 pm Dubai, Monday 7 Dec.
const now = "2026-12-07T12:50:00.000Z";
const member = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  full_name: id === "ali" ? "Ali Khan" : id,
  phone: "971501111111",
  status: "active",
  joining_date: "2026-01-01",
  leaving_date: null,
  ...extra
});

describe("runShiftReminders", () => {
  beforeEach(() => {
    settings = { enabled: true, minutes: 15 };
    send.mockClear();
    push.mockClear();
    push.mockResolvedValue(1);
    withPush = new Set();
    send.mockResolvedValue({ delivered: true, reason: "accepted", messageId: "m" });
    ops.length = 0;
    tables = {
      "restaurants.select": {
        data: { name: "Chai Xpress", country_code: "AE", time_zone: "Asia/Dubai", phone_country_code: "971" },
        error: null
      },
      "staff_members.select": {
        data: [
          member("ali"),
          member("sara"),
          member("on-leave"),
          member("left", { status: "left" }),
          member("no-phone", { phone: null })
        ],
        error: null
      },
      "staff_roster_weeks.select": { data: [{ week_start: "2026-12-07" }], error: null },
      "staff_shift_reminders.upsert": {
        data: [{ staff_id: "ali", shift_start: "2026-12-07T13:00:00+00:00" }],
        error: null
      }
    };
  });

  it("claims and reminds only employed staff with a phone, not on leave, whose shift is due", async () => {
    expect(await runShiftReminders(restaurantId, now)).toEqual({ reminded: 1 });
    const claim = ops.find((entry) => entry.op === "upsert");
    expect(claim?.args[0]).toEqual([
      { restaurant_id: restaurantId, staff_id: "ali", shift_start: "2026-12-07T13:00:00.000Z" }
    ]);
    expect(claim?.args[1]).toEqual({ onConflict: "restaurant_id,staff_id,shift_start", ignoreDuplicates: true });
    expect(send).toHaveBeenCalledTimes(1);
    const sent = send.mock.calls[0][0] as { restaurantId: string; phone: string; message: string };
    expect(sent.restaurantId).toBe(restaurantId);
    expect(sent.phone).toBe("971501111111");
    expect(sent.message).toContain("Hi Ali, reminder: your shift at Chai Xpress starts at");
    expect(sent.message).toContain("(in 10 min)");
  });

  it("does nothing when off or when the week isn't published", async () => {
    settings = { enabled: false, minutes: 15 };
    expect(await runShiftReminders(restaurantId, now)).toEqual({ reminded: 0, skipped: "disabled" });
    settings = { enabled: true, minutes: 15 };
    tables["staff_roster_weeks.select"] = { data: [], error: null };
    expect(await runShiftReminders(restaurantId, now)).toEqual({ reminded: 0, skipped: "not_published" });
    expect(send).not.toHaveBeenCalled();
  });

  it("never re-sends a reminder another check already claimed", async () => {
    tables["staff_shift_reminders.upsert"] = { data: [], error: null };
    expect(await runShiftReminders(restaurantId, now)).toEqual({ reminded: 0 });
    expect(send).not.toHaveBeenCalled();
  });

  it("releases the claim when WhatsApp can't deliver so the next check retries", async () => {
    send.mockResolvedValue({ delivered: false, reason: "transport_failed", messageId: null });
    expect(await runShiftReminders(restaurantId, now)).toEqual({ reminded: 0 });
    const release = ops.find((entry) => entry.table === "staff_shift_reminders" && entry.op === "delete");
    expect(release?.filters).toEqual([
      ["restaurant_id", restaurantId],
      ["staff_id", "ali"],
      ["shift_start", "2026-12-07T13:00:00.000Z"]
    ]);
  });

  it("also pushes to the staff page, and push alone counts as delivered", async () => {
    withPush = new Set(["ali"]);
    send.mockResolvedValue({ delivered: false, reason: "transport_failed", messageId: null });
    expect(await runShiftReminders(restaurantId, now)).toEqual({ reminded: 1 });
    expect(push).toHaveBeenCalledTimes(1);
    expect(push.mock.calls[0][0]).toMatchObject({ restaurantId, staffId: "ali" });
    expect(ops.some((entry) => entry.table === "staff_shift_reminders" && entry.op === "delete")).toBe(false);
  });

  it("reminds people with no phone when they turned shift alerts on", async () => {
    withPush = new Set(["no-phone"]);
    tables["staff_shift_reminders.upsert"] = {
      data: [
        { staff_id: "ali", shift_start: "2026-12-07T13:00:00+00:00" },
        { staff_id: "no-phone", shift_start: "2026-12-07T13:00:00+00:00" }
      ],
      error: null
    };
    expect(await runShiftReminders(restaurantId, now)).toEqual({ reminded: 2 });
    const claim = ops.find((entry) => entry.op === "upsert");
    expect((claim?.args[0] as Array<{ staff_id: string }>).map((row) => row.staff_id).sort()).toEqual(["ali", "no-phone"]);
    expect(send).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledTimes(1);
    expect(push.mock.calls[0][0]).toMatchObject({ staffId: "no-phone" });
  });
});
