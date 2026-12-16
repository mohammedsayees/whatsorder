import { beforeEach, describe, expect, it, vi } from "vitest";

import { getSupabaseAdmin } from "@/lib/supabase";
import { requireRestaurantRole } from "@/lib/super-admin-auth";
import { sendRiderWhatsApp } from "@/lib/rider-whatsapp";
import { getRosterEntries, getRosterStaff } from "@/lib/staff-roster-data";
import { getApprovedLeave } from "@/lib/staff-leave-data";
import { getLateRules } from "@/lib/staff-attendance-data";
import { sendRestaurantWhatsAppText } from "@/lib/whatsapp-integration";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ getSupabaseAdmin: vi.fn() }));
vi.mock("@/lib/super-admin-auth", () => ({ requireRestaurantRole: vi.fn() }));
vi.mock("@/lib/rider-whatsapp", () => ({ sendRiderWhatsApp: vi.fn() }));
vi.mock("@/lib/staff-leave-data", () => ({ getApprovedLeave: vi.fn(async () => []) }));
vi.mock("@/lib/staff-attendance-data", () => ({ getLateRules: vi.fn() }));
vi.mock("@/lib/whatsapp-integration", () => ({ sendRestaurantWhatsAppText: vi.fn() }));
vi.mock("@/lib/staff-roster-data", () => ({
  ROSTER_ENTRY_COLUMNS: "*",
  getRosterEntries: vi.fn(),
  getRosterStaff: vi.fn()
}));

import {
  addRosterShiftAction,
  copyPreviousWeekAction,
  fillDaysOffAction,
  publishRosterWeekAction,
  saveShiftRemindersAction
} from "./actions";
import type { RosterEntry } from "@/lib/staff-roster";

const restaurantId = "23000000-0000-0000-0000-000000000001";
const ali = "63000000-0000-4000-8000-000000000001";
const bina = "63000000-0000-4000-8000-000000000002";
const templateId = "73000000-0000-4000-8000-000000000001";

type Call = { table: string; op: string; args: unknown[]; filters: [string, unknown][] };

function fakeAdmin(results: Record<string, { data?: unknown; error?: unknown }> = {}) {
  const calls: Call[] = [];
  const from = vi.fn((table: string) => {
    const call: Call = { table, op: "select", args: [], filters: [] };
    calls.push(call);
    const result = () => results[`${table}.${call.op}`] ?? { data: null, error: null };
    const builder: Record<string, unknown> = {};
    for (const op of ["insert", "update", "upsert", "delete"]) {
      builder[op] = (...args: unknown[]) => {
        call.op = op;
        call.args = args;
        return builder;
      };
    }
    for (const passthrough of ["select", "order", "limit", "lte", "gte", "in", "or"]) {
      builder[passthrough] = () => builder;
    }
    builder.eq = (column: string, value: unknown) => {
      call.filters.push([column, value]);
      return builder;
    };
    builder.maybeSingle = () => Promise.resolve(result());
    builder.single = () => Promise.resolve(result());
    builder.then = (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
      Promise.resolve(result()).then(resolve, reject);
    return builder;
  });
  return { admin: { from }, calls };
}

const entry = (overrides: Partial<RosterEntry>): RosterEntry => ({
  id: "e1",
  staff_id: ali,
  work_date: "2026-12-07",
  entry_kind: "shift",
  start_time: "07:00:00",
  end_time: "15:00:00",
  break_minutes: 0,
  template_id: null,
  note: null,
  ...overrides
});

const member = (id: string, name: string, extra: Record<string, unknown> = {}) => ({
  id,
  full_name: name,
  job_title: null,
  phone: id === ali ? "971501111111" : "971502222222",
  status: "active",
  joining_date: "2025-01-01",
  leaving_date: null,
  weekly_day_off: null,
  ...extra
});

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getApprovedLeave).mockResolvedValue([]);
  vi.mocked(requireRestaurantRole).mockResolvedValue({
    restaurantId,
    userId: "user-1",
    role: "manager",
    restaurant: { id: restaurantId, name: "Chai Xpress", phone_country_code: "971" }
  } as never);
});

describe("addRosterShiftAction", () => {
  const aliRow = { data: member(ali, "Ali Khan") };

  it("adds a template shift for the session's restaurant and flags the published week", async () => {
    const { admin, calls } = fakeAdmin({
      "staff_shift_templates.select": {
        data: { id: templateId, name: "Morning", start_time: "07:00:00", end_time: "15:00:00", break_minutes: 30 }
      },
      "staff_members.select": aliRow,
      "staff_roster_entries.select": { data: [entry({ start_time: "17:00:00", end_time: "22:00:00" })] }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);

    const result = await addRosterShiftAction(
      {},
      form({ staff_id: ali, work_date: "2026-12-09", template_id: templateId, restaurant_id: "other" })
    );

    expect(result.success).toBe("Shift added.");
    const insert = calls.find((call) => call.table === "staff_roster_entries" && call.op === "insert");
    expect(insert?.args[0]).toMatchObject({
      restaurant_id: restaurantId,
      staff_id: ali,
      work_date: "2026-12-09",
      entry_kind: "shift",
      start_time: "07:00",
      end_time: "15:00",
      break_minutes: 30,
      template_id: templateId
    });
    const flagged = calls.find((call) => call.table === "staff_roster_weeks" && call.op === "update");
    expect(flagged?.args[0]).toEqual({ changed_since_publish: true });
    expect(flagged?.filters).toEqual([
      ["restaurant_id", restaurantId],
      ["week_start", "2026-12-07"]
    ]);
  });

  it("rejects overlapping shifts, days off and dates outside employment", async () => {
    const custom = { staff_id: ali, work_date: "2026-12-09", template_id: "custom", start_time: "10:00", end_time: "18:00" };

    vi.mocked(getSupabaseAdmin).mockReturnValue(
      fakeAdmin({ "staff_members.select": aliRow, "staff_roster_entries.select": { data: [entry({})] } }).admin as never
    );
    expect((await addRosterShiftAction({}, form(custom))).error).toContain("overlaps");

    vi.mocked(getSupabaseAdmin).mockReturnValue(
      fakeAdmin({
        "staff_members.select": aliRow,
        "staff_roster_entries.select": {
          data: [entry({ entry_kind: "day_off", start_time: null, end_time: null })]
        }
      }).admin as never
    );
    expect((await addRosterShiftAction({}, form(custom))).error).toContain("day off");

    const { admin, calls } = fakeAdmin({
      "staff_members.select": { data: member(ali, "Ali Khan", { joining_date: "2026-12-10" }) }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    expect((await addRosterShiftAction({}, form(custom))).error).toContain("not employed");
    expect(calls.some((call) => call.op === "insert")).toBe(false);
  });
});

describe("leave on the roster", () => {
  it("blocks shifts on approved leave days", async () => {
    const { admin, calls } = fakeAdmin({ "staff_members.select": { data: member(ali, "Ali Khan") } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    vi.mocked(getApprovedLeave).mockResolvedValue([
      {
        id: "l1",
        staff_id: ali,
        leave_type: "annual",
        start_date: "2026-12-08",
        end_date: "2026-12-10",
        days: 3,
        reason: null,
        status: "approved",
        requested_via: "staff_link",
        decided_at: "2026-12-01T00:00:00Z",
        decision_note: null,
        created_at: "2026-12-01T00:00:00Z"
      }
    ]);

    const result = await addRosterShiftAction(
      {},
      form({ staff_id: ali, work_date: "2026-12-09", template_id: "custom", start_time: "07:00", end_time: "15:00" })
    );

    expect(result.error).toContain("annual leave");
    expect(calls.some((call) => call.op === "insert")).toBe(false);
  });
});

describe("copyPreviousWeekAction", () => {
  it("copies last week only for people with nothing scheduled, a week later", async () => {
    const { admin, calls } = fakeAdmin();
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    vi.mocked(getRosterStaff).mockResolvedValue([member(ali, "Ali"), member(bina, "Bina")] as never);
    vi.mocked(getRosterEntries)
      .mockResolvedValueOnce([
        entry({ staff_id: ali, work_date: "2026-11-30" }),
        entry({ staff_id: bina, work_date: "2026-12-01" })
      ])
      .mockResolvedValueOnce([entry({ staff_id: bina, work_date: "2026-12-08" })]);

    const result = await copyPreviousWeekAction({}, form({ week_start: "2026-12-07" }));

    expect(result.success).toContain("1 person");
    const insert = calls.find((call) => call.op === "insert");
    expect(insert?.args[0]).toEqual([
      expect.objectContaining({ restaurant_id: restaurantId, staff_id: ali, work_date: "2026-12-07" })
    ]);
  });

  it("refuses a date that isn't a Monday", async () => {
    vi.mocked(getSupabaseAdmin).mockReturnValue(fakeAdmin().admin as never);
    expect((await copyPreviousWeekAction({}, form({ week_start: "2026-12-08" }))).error).toBeDefined();
  });
});

describe("fillDaysOffAction", () => {
  it("adds usual days off on empty days only", async () => {
    const { admin, calls } = fakeAdmin();
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    vi.mocked(getRosterStaff).mockResolvedValue([
      member(ali, "Ali", { weekly_day_off: 5 }),
      member(bina, "Bina", { weekly_day_off: 2 })
    ] as never);
    vi.mocked(getRosterEntries).mockResolvedValue([entry({ staff_id: bina, work_date: "2026-12-08" })]);

    const result = await fillDaysOffAction({}, form({ week_start: "2026-12-07" }));

    expect(result.success).toBe("Added 1 day off.");
    expect(calls.find((call) => call.op === "insert")?.args[0]).toEqual([
      expect.objectContaining({ staff_id: ali, work_date: "2026-12-11", entry_kind: "day_off" })
    ]);
  });
});

describe("publishRosterWeekAction", () => {
  it("publishes, sends each scheduled person their week and falls back to manual links", async () => {
    const { admin, calls } = fakeAdmin();
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    vi.mocked(getRosterStaff).mockResolvedValue([
      member(ali, "Ali Khan"),
      member(bina, "Bina Roy"),
      member("63000000-0000-4000-8000-000000000003", "Chen Li")
    ] as never);
    vi.mocked(getRosterEntries).mockResolvedValue([
      entry({ staff_id: ali }),
      entry({ staff_id: bina, work_date: "2026-12-08" })
    ]);
    vi.mocked(sendRiderWhatsApp)
      .mockResolvedValueOnce({ delivered: true, reason: "accepted", messageId: "m1" })
      .mockResolvedValueOnce({ delivered: false, reason: "no_open_service_window", messageId: null });

    const result = await publishRosterWeekAction({}, form({ week_start: "2026-12-07" }));

    const upsert = calls.find((call) => call.table === "staff_roster_weeks" && call.op === "upsert");
    expect(upsert?.args[0]).toMatchObject({
      restaurant_id: restaurantId,
      week_start: "2026-12-07",
      changed_since_publish: false
    });
    expect(sendRiderWhatsApp).toHaveBeenCalledTimes(2);
    const first = vi.mocked(sendRiderWhatsApp).mock.calls[0][0];
    expect(first.message).toContain("Hi Ali, your duty roster at Chai Xpress for 7–13 Dec:");
    expect(first.message).toContain("Mon 7 Dec: 7am–3pm");
    expect(result.success).toContain("Sent on WhatsApp to 1 person");
    expect(result.manual).toEqual([
      { name: "Bina Roy", whatsAppUrl: expect.stringContaining("phone=971502222222") }
    ]);
  });

  const groupRules = { alertPhones: [], alertGroupJid: "120363000000000001@g.us", alertGroupName: "Chai team" };

  function scheduledWeek() {
    const { admin } = fakeAdmin();
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    vi.mocked(getRosterStaff).mockResolvedValue([member(ali, "Ali Khan"), member(bina, "Bina Roy")] as never);
    vi.mocked(getRosterEntries).mockResolvedValue([
      entry({ staff_id: ali }),
      entry({ staff_id: bina, work_date: "2026-12-08" })
    ]);
    vi.mocked(sendRiderWhatsApp).mockResolvedValue({ delivered: true, reason: "accepted", messageId: "m" });
  }

  it("posts the whole week to the staff alert group when ticked", async () => {
    scheduledWeek();
    vi.mocked(getLateRules).mockResolvedValue(groupRules as never);
    vi.mocked(sendRestaurantWhatsAppText).mockResolvedValue("web:1");

    const result = await publishRosterWeekAction({}, form({ week_start: "2026-12-07", send_to_group: "1" }));

    expect(getLateRules).toHaveBeenCalledWith(restaurantId);
    expect(sendRestaurantWhatsAppText).toHaveBeenCalledTimes(1);
    const [tenant, to, body] = vi.mocked(sendRestaurantWhatsAppText).mock.calls[0];
    expect(tenant).toBe(restaurantId);
    expect(to).toBe(groupRules.alertGroupJid);
    expect(body).toContain("Duty roster at Chai Xpress for 7–13 Dec:");
    expect(body).toContain("*Mon 7 Dec*\nAli Khan: 7am–3pm");
    expect(body).toContain("*Tue 8 Dec*\nBina Roy: 7am–3pm");
    expect(body).not.toContain("971");
    expect(result.success).toContain("Posted to the “Chai team” group.");
  });

  it("does not post to the group when unticked", async () => {
    scheduledWeek();
    vi.mocked(getLateRules).mockResolvedValue(groupRules as never);

    const result = await publishRosterWeekAction({}, form({ week_start: "2026-12-07" }));

    expect(getLateRules).not.toHaveBeenCalled();
    expect(sendRestaurantWhatsAppText).not.toHaveBeenCalled();
    expect(result.success).not.toContain("group");
  });

  it("still publishes when the group post fails", async () => {
    scheduledWeek();
    vi.mocked(getLateRules).mockResolvedValue(groupRules as never);
    vi.mocked(sendRestaurantWhatsAppText).mockResolvedValue(null);

    const result = await publishRosterWeekAction({}, form({ week_start: "2026-12-07", send_to_group: "1" }));

    expect(result.error).toBeUndefined();
    expect(result.success).toContain("Published.");
    expect(result.success).toContain("Couldn't post to the “Chai team” group.");
  });

  it("refuses to publish an empty week", async () => {
    const { admin, calls } = fakeAdmin();
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    vi.mocked(getRosterStaff).mockResolvedValue([member(ali, "Ali")] as never);
    vi.mocked(getRosterEntries).mockResolvedValue([]);

    const result = await publishRosterWeekAction({}, form({ week_start: "2026-12-07" }));

    expect(result.error).toContain("Add some shifts");
    expect(calls.some((call) => call.op === "upsert")).toBe(false);
    expect(sendRiderWhatsApp).not.toHaveBeenCalled();
  });
});

describe("saveShiftRemindersAction", () => {
  it("lets managers save reminders for their own restaurant", async () => {
    const { admin, calls } = fakeAdmin();
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);

    const result = await saveShiftRemindersAction(
      {},
      form({ shift_reminders_enabled: "on", shift_reminder_minutes: "20" })
    );

    expect(requireRestaurantRole).toHaveBeenCalledWith(["restaurant_admin", "owner", "manager"], { area: "staff" });
    const upsert = calls.find((call) => call.table === "staff_attendance_settings" && call.op === "upsert");
    expect(upsert?.args[0]).toMatchObject({
      restaurant_id: restaurantId,
      shift_reminders_enabled: true,
      shift_reminder_minutes: 20
    });
    expect(upsert?.args[1]).toEqual({ onConflict: "restaurant_id" });
    expect(result.success).toContain("20 minutes before each shift");
  });

  it("rejects minutes out of range without saving", async () => {
    const { admin, calls } = fakeAdmin();
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);

    const result = await saveShiftRemindersAction({}, form({ shift_reminder_minutes: "1" }));

    expect(result.error).toContain("5 to 240");
    expect(calls.some((call) => call.op === "upsert")).toBe(false);
  });
});
