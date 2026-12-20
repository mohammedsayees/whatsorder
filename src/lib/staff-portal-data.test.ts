import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getSupabaseAdmin } from "@/lib/supabase";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase", () => ({ getSupabaseAdmin: vi.fn() }));

import {
  bindStaffPortalDevice,
  getStaffPortalView,
  hashStaffDeviceSecret,
  newStaffDeviceSecret,
  newStaffPortalToken
} from "@/lib/staff-portal-data";

const sha = (value: string) => createHash("sha256").update(value).digest("hex");
const restaurantId = "23000000-0000-0000-0000-000000000001";
const staffId = "63000000-0000-4000-8000-000000000001";

type Tables = {
  link: { staff_id: string; restaurant_id: string; device_hash: string | null; last_seen_at: string | null } | null;
  staff: { id: string; full_name: string; status: string; job_title?: string | null } | null;
  bindRows?: unknown[];
};

function fakeAdmin(tables: Tables) {
  const updates: { table: string; values: unknown; filters: [string, unknown][] }[] = [];
  const from = vi.fn((table: string) => {
    let op = "select";
    const filters: [string, unknown][] = [];
    let values: unknown;
    const result = () => {
      if (table === "enabled_staff_links" && op === "select") return { data: tables.link, error: null };
      if (table === "staff_portal_links" && op === "update") {
        return { data: tables.bindRows ?? [{ staff_id: staffId }], error: null };
      }
      if (table === "staff_members") return { data: tables.staff, error: null };
      if (table === "restaurants") return { data: { id: restaurantId, name: "Chai Xpress" }, error: null };
      return { data: [], error: null };
    };
    const builder: Record<string, unknown> = {
      select: () => builder,
      update: (next: unknown) => {
        op = "update";
        values = next;
        updates.push({ table, values, filters });
        return builder;
      },
      eq: (column: string, value: unknown) => {
        filters.push([column, value]);
        return builder;
      },
      is: (column: string, value: unknown) => {
        filters.push([column, value]);
        return builder;
      },
      neq: (column: string, value: unknown) => {
        filters.push([column, value]);
        return builder;
      },
      order: () => builder,
      limit: () => builder,
      maybeSingle: () => Promise.resolve(result()),
      then: (resolve: (value: unknown) => unknown) => Promise.resolve(result()).then(resolve)
    };
    return builder;
  });
  return { admin: { from }, updates };
}

const token = newStaffPortalToken().token;
const active = { id: staffId, full_name: "Ali Khan", status: "active", job_title: "Barista" };

beforeEach(() => vi.resetAllMocks());

describe("staff link secrets", () => {
  it("creates URL-safe tokens and stores only hashes", () => {
    const link = newStaffPortalToken();
    expect(link.url).toMatch(/\/staff\/[A-Za-z0-9_-]{32}$/);
    expect(link.hash).toBe(sha(link.token));
    const device = newStaffDeviceSecret();
    expect(hashStaffDeviceSecret(device.secret)).toBe(device.hash);
    expect(hashStaffDeviceSecret("short")).toBeNull();
    expect(hashStaffDeviceSecret(undefined)).toBeNull();
  });
});

describe("bindStaffPortalDevice", () => {
  it("locks an unbound link to this phone, only while still unbound", async () => {
    const { admin, updates } = fakeAdmin({
      link: { staff_id: staffId, restaurant_id: restaurantId, device_hash: null, last_seen_at: null },
      staff: active
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    const device = newStaffDeviceSecret();

    expect(await bindStaffPortalDevice(token, device.hash)).toBe("bound");
    expect(updates[0].values).toMatchObject({ device_hash: device.hash });
    expect(updates[0].filters).toEqual(expect.arrayContaining([["token_hash", sha(token)], ["device_hash", null]]));
  });

  it("loses the race when another phone bound first", async () => {
    const { admin } = fakeAdmin({
      link: { staff_id: staffId, restaurant_id: restaurantId, device_hash: null, last_seen_at: null },
      staff: active,
      bindRows: []
    });
    vi.mocked(getSupabaseAdmin).mockReturnValue(admin as never);
    expect(await bindStaffPortalDevice(token, newStaffDeviceSecret().hash)).toBe("other_device");
  });

  it("refuses another phone and staff who have left", async () => {
    const device = newStaffDeviceSecret();
    const bound = { staff_id: staffId, restaurant_id: restaurantId, device_hash: device.hash, last_seen_at: null };
    vi.mocked(getSupabaseAdmin).mockReturnValue(fakeAdmin({ link: bound, staff: active }).admin as never);
    expect(await bindStaffPortalDevice(token, newStaffDeviceSecret().hash)).toBe("other_device");
    expect(await bindStaffPortalDevice(token, device.hash)).toBe("already_this_device");

    const unbound = { ...bound, device_hash: null };
    vi.mocked(getSupabaseAdmin).mockReturnValue(
      fakeAdmin({ link: unbound, staff: { ...active, status: "left" } }).admin as never
    );
    expect(await bindStaffPortalDevice(token, device.hash)).toBe("not_found");
  });

  it("rejects malformed tokens without a lookup", async () => {
    expect(await bindStaffPortalDevice("../etc", "x")).toBe("not_found");
    expect(getSupabaseAdmin).not.toHaveBeenCalled();
  });
});

describe("getStaffPortalView", () => {
  it("shows only a first name to a phone the link is not locked to", async () => {
    const device = newStaffDeviceSecret();
    vi.mocked(getSupabaseAdmin).mockReturnValue(
      fakeAdmin({
        link: { staff_id: staffId, restaurant_id: restaurantId, device_hash: device.hash, last_seen_at: null },
        staff: active
      }).admin as never
    );

    const other = await getStaffPortalView(token, newStaffDeviceSecret().secret);
    expect(other).toMatchObject({
      access: "other_device",
      staff: { full_name: "Ali", job_title: null },
      documents: [],
      submissions: []
    });

    const mine = await getStaffPortalView(token, device.secret);
    expect(mine).toMatchObject({ access: "this_device", staff: { full_name: "Ali Khan" } });
  });

  it("hides the page from staff who have left", async () => {
    vi.mocked(getSupabaseAdmin).mockReturnValue(
      fakeAdmin({
        link: { staff_id: staffId, restaurant_id: restaurantId, device_hash: null, last_seen_at: null },
        staff: { ...active, status: "left" }
      }).admin as never
    );
    expect(await getStaffPortalView(token, null)).toBeNull();
  });
});
