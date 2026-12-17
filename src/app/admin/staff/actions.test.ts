import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getSupabaseAdmin } from "@/lib/supabase";
import { requireRestaurantRole } from "@/lib/super-admin-auth";
import { sendRiderWhatsApp } from "@/lib/rider-whatsapp";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  })
}));
vi.mock("@/lib/supabase", () => ({ getSupabaseAdmin: vi.fn() }));
vi.mock("@/lib/super-admin-auth", () => ({ requireRestaurantRole: vi.fn() }));
vi.mock("@/lib/rider-whatsapp", () => ({ sendRiderWhatsApp: vi.fn() }));
vi.mock("@/lib/staff-team-alerts-data", () => ({ isTeamLogin: vi.fn() }));
vi.mock("@/lib/staff-page-pin", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/staff-page-pin")>()),
  setStaffPagePin: vi.fn(),
  clearStaffPagePin: vi.fn()
}));

import { clearStaffPagePin, setStaffPagePin } from "@/lib/staff-page-pin";
import { isTeamLogin } from "@/lib/staff-team-alerts-data";
import {
  createStaffMemberAction,
  linkStaffDashboardLoginAction,
  saveStaffCompensationAction,
  saveStaffPagePinAction,
  sendStaffLinkAction,
  setStaffOnPayrollAction,
  updateStaffMemberAction
} from "./actions";

const restaurantId = "23000000-0000-0000-0000-000000000001";
const staffId = "63000000-0000-4000-8000-000000000001";

type Call = { table: string; op: string; args: unknown[]; filters: [string, unknown][] };

/** A chainable Supabase stand-in that records every call. */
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
    builder.select = () => builder;
    builder.eq = (column: string, value: unknown) => {
      call.filters.push([column, value]);
      return builder;
    };
    builder.is = builder.eq;
    builder.neq = builder.eq;
    builder.single = () => Promise.resolve(result());
    builder.maybeSingle = () => Promise.resolve(result());
    builder.then = (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
      Promise.resolve(result()).then(resolve, reject);
    return builder;
  });
  return { admin: { from }, calls };
}

function session(role: string) {
  return {
    restaurantId,
    userId: "user-1",
    role,
    restaurant: {
      id: restaurantId,
      name: "Chai Xpress",
      country_code: "AE",
      currency_code: "AED",
      phone_country_code: "971"
    }
  };
}

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

const profile = {
  full_name: "Ali Khan",
  phone: "050 123 4567",
  job_title: "Barista",
  employment_type: "full_time",
  joining_date: "2025-03-10",
  probation_end_date: "",
  notes: ""
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(requireRestaurantRole).mockResolvedValue(session("manager") as never);
});

describe("createStaffMemberAction", () => {
  it("inserts into the session's restaurant with a normalized phone", async () => {
    const { admin, calls } = fakeAdmin({ "staff_members.insert": { data: { id: staffId } } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);

    await expect(createStaffMemberAction({}, form({ ...profile, restaurant_id: "someone-else" }))).rejects.toThrow(
      `REDIRECT:/admin/staff/${staffId}?added=1`
    );

    const insert = calls.find((call) => call.op === "insert");
    expect(insert?.args[0]).toMatchObject({
      restaurant_id: restaurantId,
      phone: "971501234567",
      full_name: "Ali Khan",
      status: "active",
      created_by_user_id: "user-1"
    });
    expect(requireRestaurantRole).toHaveBeenCalledWith(["restaurant_admin", "owner", "manager"], { area: "staff" });
  });

  it("explains a duplicate WhatsApp number", async () => {
    const { admin } = fakeAdmin({ "staff_members.insert": { error: { code: "23505" } } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    const result = await createStaffMemberAction({}, form(profile));
    expect(result.error).toContain("already exists");
  });
});

describe("updateStaffMemberAction", () => {
  it("turns off the staff link when someone leaves", async () => {
    const { admin, calls } = fakeAdmin({ "staff_members.update": { data: [{ id: staffId }] } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);

    const result = await updateStaffMemberAction(
      {},
      form({ ...profile, staff_id: staffId, status: "left", leaving_date: "2026-11-30" })
    );

    expect(result.success).toBe("Saved.");
    const update = calls.find((call) => call.table === "staff_members" && call.op === "update");
    expect(update?.filters).toEqual(expect.arrayContaining([["id", staffId], ["restaurant_id", restaurantId]]));
    const revoke = calls.find((call) => call.table === "staff_portal_links" && call.op === "delete");
    expect(revoke?.filters).toEqual(expect.arrayContaining([["staff_id", staffId], ["restaurant_id", restaurantId]]));
  });
});

describe("saveStaffCompensationAction", () => {
  it("is restricted to owners", async () => {
    const { admin } = fakeAdmin({ "staff_members.select": { data: { id: staffId } } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    vi.mocked(requireRestaurantRole).mockResolvedValue(session("owner") as never);

    await saveStaffCompensationAction({}, form({ staff_id: staffId, pay_basis: "monthly", basic_amount: "2000" }));

    expect(requireRestaurantRole).toHaveBeenCalledWith(["restaurant_admin", "owner"], { area: "staff" });
  });

  it("saves tenant-scoped amounts and a normalized IBAN", async () => {
    const { admin, calls } = fakeAdmin({ "staff_members.select": { data: { id: staffId } } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    vi.mocked(requireRestaurantRole).mockResolvedValue(session("owner") as never);

    const result = await saveStaffCompensationAction(
      {},
      form({
        staff_id: staffId,
        pay_basis: "monthly",
        basic_amount: "2,000",
        housing_allowance: "500.50",
        transport_allowance: "",
        other_allowance: "",
        iban: "ae07 0331 2345 6789 0123 456"
      })
    );

    expect(result.success).toBe("Salary saved.");
    const upsert = calls.find((call) => call.table === "staff_compensation" && call.op === "upsert");
    expect(upsert?.args[0]).toMatchObject({
      staff_id: staffId,
      restaurant_id: restaurantId,
      basic_amount: 2000,
      housing_allowance: 500.5,
      transport_allowance: 0,
      iban: "AE070331234567890123456"
    });
  });

  it("rejects bad amounts without writing", async () => {
    const { admin, calls } = fakeAdmin();
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    vi.mocked(requireRestaurantRole).mockResolvedValue(session("owner") as never);

    const result = await saveStaffCompensationAction({}, form({ staff_id: staffId, pay_basis: "monthly", basic_amount: "-5" }));

    expect(result.error).toBeDefined();
    expect(calls).toHaveLength(0);
  });
});

describe("setStaffOnPayrollAction", () => {
  it("is owner-only and takes someone off payroll for this restaurant only", async () => {
    const { admin, calls } = fakeAdmin({ "staff_members.update": { data: [{ id: staffId }] } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    vi.mocked(requireRestaurantRole).mockResolvedValue(session("owner") as never);

    const result = await setStaffOnPayrollAction({}, form({ staff_id: staffId, on_payroll: "off" }));

    expect(requireRestaurantRole).toHaveBeenCalledWith(["restaurant_admin", "owner"], { area: "staff" });
    expect(result.success).toMatch(/Not on payroll/);
    const update = calls.find((call) => call.table === "staff_members" && call.op === "update");
    expect(update?.args[0]).toEqual({ on_payroll: false });
    expect(update?.filters).toEqual(expect.arrayContaining([["id", staffId], ["restaurant_id", restaurantId]]));
  });

  it("puts someone back on payroll when ticked", async () => {
    const { admin, calls } = fakeAdmin({ "staff_members.update": { data: [{ id: staffId }] } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    vi.mocked(requireRestaurantRole).mockResolvedValue(session("owner") as never);

    await setStaffOnPayrollAction({}, form({ staff_id: staffId, on_payroll: "on" }));

    const update = calls.find((call) => call.table === "staff_members" && call.op === "update");
    expect(update?.args[0]).toEqual({ on_payroll: true });
  });

  it("reports a staff member from another restaurant as not found", async () => {
    const { admin } = fakeAdmin({ "staff_members.update": { data: [] } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    vi.mocked(requireRestaurantRole).mockResolvedValue(session("owner") as never);

    const result = await setStaffOnPayrollAction({}, form({ staff_id: staffId, on_payroll: "off" }));

    expect(result.error).toBe("Staff member not found.");
  });
});

describe("sendStaffLinkAction", () => {
  const member = { id: staffId, full_name: "Ali Khan", phone: "971501234567", status: "active" };

  it("stores only the link's hash, resets the phone lock and sends the link", async () => {
    const { admin, calls } = fakeAdmin({ "staff_members.select": { data: member } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    vi.mocked(sendRiderWhatsApp).mockResolvedValue({ delivered: true, reason: "accepted", messageId: "m1" });

    const result = await sendStaffLinkAction({}, form({ staff_id: staffId }));

    expect(result.success).toContain("Ali Khan");
    const sent = vi.mocked(sendRiderWhatsApp).mock.calls[0][0];
    const token = sent.message.match(/\/staff\/([A-Za-z0-9_-]+)/)?.[1];
    expect(token).toBeDefined();
    const upsert = calls.find((call) => call.table === "staff_portal_links" && call.op === "upsert");
    expect(upsert?.args[0]).toMatchObject({
      staff_id: staffId,
      restaurant_id: restaurantId,
      token_hash: createHash("sha256").update(token as string).digest("hex"),
      device_hash: null
    });
    expect(JSON.stringify(upsert?.args)).not.toContain(token as string);
  });

  it("hands the link to the manager when WhatsApp cannot send", async () => {
    const { admin } = fakeAdmin({ "staff_members.select": { data: member } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    vi.mocked(sendRiderWhatsApp).mockResolvedValue({
      delivered: false,
      reason: "no_open_service_window",
      messageId: null
    });

    const result = await sendStaffLinkAction({}, form({ staff_id: staffId }));

    expect(result.error).toContain("24 hours");
    expect(result.manualUrl).toMatch(/\/staff\/[A-Za-z0-9_-]{30,}$/);
    expect(result.manualWhatsAppUrl).toContain("phone=971501234567");
  });

  it("refuses staff who have left", async () => {
    const { admin, calls } = fakeAdmin({ "staff_members.select": { data: { ...member, status: "left" } } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);

    const result = await sendStaffLinkAction({}, form({ staff_id: staffId }));

    expect(result.error).toContain("left");
    expect(calls.some((call) => call.table === "staff_portal_links")).toBe(false);
    expect(sendRiderWhatsApp).not.toHaveBeenCalled();
  });
});

describe("linkStaffDashboardLoginAction", () => {
  const userId = "73000000-0000-4000-8000-000000000001";

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireRestaurantRole).mockResolvedValue(session("owner") as never);
    vi.mocked(isTeamLogin).mockResolvedValue(true);
  });

  it("is owner-only", async () => {
    const { admin } = fakeAdmin({ "staff_members.update": { data: [{ id: staffId }] } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    await linkStaffDashboardLoginAction({}, form({ staff_id: staffId, user_id: userId }));
    expect(requireRestaurantRole).toHaveBeenCalledWith(["restaurant_admin", "owner"], { area: "staff" });
  });

  it("links an owner/manager login of this restaurant, scoped to the restaurant", async () => {
    const { admin, calls } = fakeAdmin({ "staff_members.update": { data: [{ id: staffId }] } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    const result = await linkStaffDashboardLoginAction({}, form({ staff_id: staffId, user_id: userId }));
    expect(result.success).toMatch(/^Linked/);
    expect(isTeamLogin).toHaveBeenCalledWith(restaurantId, userId);
    expect(calls[0].args[0]).toEqual({ user_id: userId });
    expect(calls[0].filters).toEqual(
      expect.arrayContaining([
        ["id", staffId],
        ["restaurant_id", restaurantId]
      ])
    );
  });

  it("refuses a login that isn't an owner or manager here", async () => {
    vi.mocked(isTeamLogin).mockResolvedValue(false);
    const { admin, calls } = fakeAdmin();
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    const result = await linkStaffDashboardLoginAction({}, form({ staff_id: staffId, user_id: userId }));
    expect(result.error).toMatch(/owner or manager/);
    expect(calls).toHaveLength(0);
  });

  it("unlinks with an empty login", async () => {
    const { admin, calls } = fakeAdmin({ "staff_members.update": { data: [{ id: staffId }] } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    const result = await linkStaffDashboardLoginAction({}, form({ staff_id: staffId, user_id: "" }));
    expect(result.success).toMatch(/^Unlinked/);
    expect(isTeamLogin).not.toHaveBeenCalled();
    expect(calls[0].args[0]).toEqual({ user_id: null });
  });

  it("explains a login already linked to someone else", async () => {
    const { admin } = fakeAdmin({ "staff_members.update": { error: { code: "23505" } } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    const result = await linkStaffDashboardLoginAction({}, form({ staff_id: staffId, user_id: userId }));
    expect(result.error).toBe("That login is already linked to another staff member.");
  });
});

describe("saveStaffPagePinAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireRestaurantRole).mockResolvedValue(session("owner") as never);
  });

  it("is owner-only and sets the PIN on the signed-in owner's own staff profile", async () => {
    const { admin, calls } = fakeAdmin({ "staff_members.select": { data: { id: staffId } } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    const result = await saveStaffPagePinAction({}, form({ pin: "2580", pin_confirm: "2580" }));
    expect(result).toEqual({ success: "PIN saved." });
    expect(requireRestaurantRole).toHaveBeenCalledWith(["restaurant_admin", "owner"], { area: "staff" });
    expect(calls[0].filters).toEqual(expect.arrayContaining([["restaurant_id", restaurantId]]));
    expect(calls[0].filters.some(([column]) => column === "user_id")).toBe(true);
    expect(setStaffPagePin).toHaveBeenCalledWith(restaurantId, staffId, "2580");
  });

  it("refuses weak or mismatched PINs before touching anything", async () => {
    const { admin, calls } = fakeAdmin();
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    expect((await saveStaffPagePinAction({}, form({ pin: "1234", pin_confirm: "1234" }))).error).toBeTruthy();
    expect((await saveStaffPagePinAction({}, form({ pin: "2580", pin_confirm: "2581" }))).error).toMatch(/don't match/);
    expect(calls).toHaveLength(0);
    expect(setStaffPagePin).not.toHaveBeenCalled();
  });

  it("needs the login linked to a staff profile", async () => {
    const { admin } = fakeAdmin({ "staff_members.select": { data: null } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    const result = await saveStaffPagePinAction({}, form({ pin: "2580", pin_confirm: "2580" }));
    expect(result.error).toMatch(/Link your own dashboard login/);
    expect(setStaffPagePin).not.toHaveBeenCalled();
  });

  it("removes the PIN", async () => {
    const { admin } = fakeAdmin({ "staff_members.select": { data: { id: staffId } } });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    const result = await saveStaffPagePinAction({}, form({ remove: "1" }));
    expect(result.success).toMatch(/^PIN removed/);
    expect(clearStaffPagePin).toHaveBeenCalledWith(restaurantId, staffId);
  });
});
