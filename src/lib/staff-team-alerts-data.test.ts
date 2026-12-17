import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase", () => ({ getSupabaseAdmin: vi.fn() }));
vi.mock("@/lib/staff-push", () => ({ sendStaffPush: vi.fn() }));

import { sendStaffPush } from "@/lib/staff-push";
import {
  deleteOldStaffAlerts,
  getTeamAlertReceivers,
  getTeamAlertsView,
  getTeamLoginOptions,
  pushTeamAlert,
  recordStaffAlert,
  staffAlertDedupeHash
} from "@/lib/staff-team-alerts-data";
import { getSupabaseAdmin } from "@/lib/supabase";

const restaurantId = "23000000-0000-0000-0000-000000000001";
const owner = "63000000-0000-4000-8000-000000000001";
const manager = "63000000-0000-4000-8000-000000000002";
const worker = "63000000-0000-4000-8000-000000000003";

type Call = { table: string; op: string; args: unknown[]; filters: [string, string, unknown][] };

/** Chainable Supabase stand-in: results by "table.op", every call recorded. */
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
    for (const filter of ["eq", "neq", "not", "in", "gte", "lt", "is"]) {
      builder[filter] = (column: string, ...rest: unknown[]) => {
        call.filters.push([filter, column, rest.length === 1 ? rest[0] : rest]);
        return builder;
      };
    }
    builder.select = () => builder;
    builder.order = () => builder;
    builder.limit = () => builder;
    builder.single = () => Promise.resolve(result());
    builder.maybeSingle = () => Promise.resolve(result());
    builder.then = (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
      Promise.resolve(result()).then(resolve, reject);
    return builder;
  });
  return { admin: { from }, calls };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(sendStaffPush).mockResolvedValue(1);
});

describe("getTeamAlertReceivers", () => {
  it("returns linked staff whose live dashboard role is owner or manager, scoped to the restaurant", async () => {
    const { admin, calls } = fakeAdmin({
      "staff_members.select": {
        data: [
          { id: owner, user_id: "u-owner" },
          { id: manager, user_id: "u-manager" },
          { id: worker, user_id: "u-gone" }
        ]
      },
      "restaurant_users.select": {
        data: [
          { user_id: "u-owner", role: "manager" },
          { user_id: "u-owner", role: "owner" },
          { user_id: "u-manager", role: "manager" }
        ]
      }
    });
    const receivers = await getTeamAlertReceivers(admin as never, restaurantId);
    expect(receivers).toEqual([
      { staffId: owner, userId: "u-owner", role: "owner" },
      { staffId: manager, userId: "u-manager", role: "manager" }
    ]);
    for (const call of calls) expect(call.filters).toContainEqual(["eq", "restaurant_id", restaurantId]);
    const membership = calls.find((call) => call.table === "restaurant_users") as Call;
    expect(membership.filters).toContainEqual(["not", "accepted_at", ["is", null]]);
    expect(membership.filters).toContainEqual(["in", "role", ["restaurant_admin", "owner", "manager"]]);
    const staff = calls.find((call) => call.table === "staff_members") as Call;
    expect(staff.filters).toContainEqual(["neq", "status", "left"]);
  });

  it("is empty without linked staff (no membership lookup)", async () => {
    const { admin, calls } = fakeAdmin({ "staff_members.select": { data: [] } });
    expect(await getTeamAlertReceivers(admin as never, restaurantId)).toEqual([]);
    expect(calls.map((call) => call.table)).toEqual(["staff_members"]);
  });
});

describe("recordStaffAlert", () => {
  const input = {
    restaurantId,
    kind: "no_show" as const,
    audience: "managers" as const,
    subjectStaffId: null,
    title: "🚫 2 people haven't clocked in",
    body: "full message",
    whatsappStatus: "pending" as const
  };

  it("inserts a new alert", async () => {
    const { admin, calls } = fakeAdmin({ "staff_alerts.insert": { data: { id: "a1" } } });
    expect(await recordStaffAlert(admin as never, input)).toEqual({ id: "a1", isNew: true });
    expect(calls[0].args[0]).toMatchObject({ restaurant_id: restaurantId, kind: "no_show", dedupe_key: null });
  });

  it("stores the dedupe key hashed and returns the existing row on a retry", async () => {
    const { admin, calls } = fakeAdmin({
      "staff_alerts.upsert": { data: [] },
      "staff_alerts.select": { data: { id: "a1" } }
    });
    const result = await recordStaffAlert(admin as never, { ...input, dedupeKey: "no_show:2026-12-13:x,y" });
    expect(result).toEqual({ id: "a1", isNew: false });
    const hash = staffAlertDedupeHash("no_show:2026-12-13:x,y");
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(calls[0].args[0]).toMatchObject({ dedupe_key: hash });
    expect(calls[0].args[1]).toEqual({ onConflict: "restaurant_id,dedupe_key", ignoreDuplicates: true });
    expect(calls[1].filters).toContainEqual(["eq", "restaurant_id", restaurantId]);
  });
});

describe("pushTeamAlert", () => {
  const receivers = [
    { staffId: owner, userId: "u-owner", role: "owner" },
    { staffId: manager, userId: "u-manager", role: "manager" }
  ];
  const base = {
    restaurantId,
    restaurantName: "Chai Xpress",
    alertId: "a1",
    subjectStaffId: null,
    title: "🌴 Ali asks for 2 days leave",
    receivers
  };

  it("pushes to every receiver with a detail-free lock-screen body", async () => {
    const { admin } = fakeAdmin();
    expect(await pushTeamAlert(admin as never, { ...base, kind: "leave_request", audience: "managers" })).toBe(2);
    expect(vi.mocked(sendStaffPush).mock.calls[0][0]).toMatchObject({
      restaurantId,
      staffId: owner,
      payload: { title: base.title, body: "Chai Xpress · Tap to open your staff page.", tag: "team-a1" }
    });
  });

  it("sends advance alerts to owners only", async () => {
    const { admin } = fakeAdmin();
    await pushTeamAlert(admin as never, { ...base, kind: "advance_request", audience: "owners" });
    expect(vi.mocked(sendStaffPush).mock.calls.map((call) => call[0].staffId)).toEqual([owner]);
  });

  it("never pushes someone their own alert, nor routine kinds", async () => {
    const { admin } = fakeAdmin();
    await pushTeamAlert(admin as never, { ...base, kind: "late", audience: "managers", subjectStaffId: owner });
    expect(vi.mocked(sendStaffPush).mock.calls.map((call) => call[0].staffId)).toEqual([manager]);
    vi.mocked(sendStaffPush).mockClear();
    expect(await pushTeamAlert(admin as never, { ...base, kind: "punch", audience: "managers" })).toBe(0);
    expect(sendStaffPush).not.toHaveBeenCalled();
  });
});

describe("getTeamAlertsView", () => {
  const alerts = [
    { id: "a3", kind: "late", audience: "managers", subject_staff_id: worker, title: "t3", body: "b", whatsapp_status: "sent", created_at: "2026-12-13T10:00:00+00:00" },
    { id: "a2", kind: "late", audience: "managers", subject_staff_id: manager, title: "t2", body: "b", whatsapp_status: "failed", created_at: "2026-12-13T09:00:00+00:00" },
    { id: "a1", kind: "leave_request", audience: "managers", subject_staff_id: worker, title: "t1", body: "b", whatsapp_status: "sent", created_at: "2026-12-12T09:00:00+00:00" }
  ];

  it("is null for staff without a linked owner/manager login", async () => {
    const { admin } = fakeAdmin({ "staff_members.select": { data: { user_id: null, status: "active" } } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    expect(await getTeamAlertsView(restaurantId, worker)).toBeNull();
  });

  it("is null when the linked login is no longer an owner or manager", async () => {
    const { admin } = fakeAdmin({
      "staff_members.select": { data: { user_id: "u-x", status: "active" } },
      "restaurant_users.select": { data: [{ role: "staff" }] }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    expect(await getTeamAlertsView(restaurantId, manager)).toBeNull();
  });

  it("lists the last 48 hours of alerts without the viewer's own, counting unread since last seen", async () => {
    const { admin, calls } = fakeAdmin({
      "staff_members.select": { data: { user_id: "u-manager", status: "active" } },
      "restaurant_users.select": { data: [{ role: "manager" }] },
      "staff_alerts.select": { data: alerts },
      "staff_alert_reads.select": { data: { last_seen_at: "2026-12-13T08:00:00+00:00" } }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    const view = await getTeamAlertsView(restaurantId, manager, new Date("2026-12-13T12:00:00Z"));
    expect(view?.role).toBe("manager");
    expect(view?.alerts.map((alert) => alert.id)).toEqual(["a3", "a1"]);
    expect(view?.unread).toBe(1);
    const query = calls.find((call) => call.table === "staff_alerts") as Call;
    // Managers never get owner-only (salary) alerts.
    expect(query.filters).toContainEqual(["in", "audience", ["managers"]]);
    expect(query.filters).toContainEqual(["eq", "restaurant_id", restaurantId]);
    expect(query.filters).toContainEqual(["gte", "created_at", "2026-12-11T12:00:00.000Z"]);
  });

  it("includes owner-only alerts for owners", async () => {
    const { admin, calls } = fakeAdmin({
      "staff_members.select": { data: { user_id: "u-owner", status: "active" } },
      "restaurant_users.select": { data: [{ role: "owner" }] },
      "staff_alerts.select": { data: [] },
      "staff_alert_reads.select": { data: null }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    await getTeamAlertsView(restaurantId, owner);
    const query = calls.find((call) => call.table === "staff_alerts") as Call;
    expect(query.filters).toContainEqual(["in", "audience", ["managers", "owners"]]);
  });
});

describe("getTeamLoginOptions", () => {
  it("lists accepted owner/manager logins once each, with their strongest role", async () => {
    const { admin, calls } = fakeAdmin({
      "restaurant_users.select": {
        data: [
          { user_id: "u2", email: "sara@example.com", phone_e164: null, role: "manager" },
          { user_id: "u1", email: null, phone_e164: "+971500000001", role: "owner" },
          { user_id: "u2", email: "sara@example.com", phone_e164: null, role: "owner" }
        ]
      }
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    expect(await getTeamLoginOptions(restaurantId)).toEqual([
      { userId: "u1", label: "+971500000001", role: "owner" },
      { userId: "u2", label: "sara@example.com", role: "owner" }
    ]);
    expect(calls[0].filters).toContainEqual(["eq", "restaurant_id", restaurantId]);
  });
});

describe("deleteOldStaffAlerts", () => {
  it("deletes alerts older than 48 hours and reports how many", async () => {
    const { admin, calls } = fakeAdmin({ "staff_alerts.delete": { data: null, error: null, count: 12 } as never });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    expect(await deleteOldStaffAlerts(new Date("2026-12-17T03:00:00Z"))).toBe(12);
    const call = calls.find((c) => c.table === "staff_alerts") as Call;
    expect(call.op).toBe("delete");
    expect(call.filters).toEqual([["lt", "created_at", "2026-12-15T03:00:00.000Z"]]);
  });

  it("throws when the delete fails, so the cron logs it", async () => {
    const { admin } = fakeAdmin({ "staff_alerts.delete": { error: { message: "boom" } } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    await expect(deleteOldStaffAlerts()).rejects.toThrow("could not be deleted");
  });
});
