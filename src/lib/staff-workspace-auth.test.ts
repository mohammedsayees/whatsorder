import { beforeEach, expect, it, vi } from "vitest";
import { requireRestaurantAdmin, requireRestaurantRole } from "@/lib/super-admin-auth";
import { getTenantAccess } from "@/lib/billing-data";

let role = "owner";
let expires = "";
let enrolled = true;
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => ({ value: "session" }) }) }));
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error(url); } }));
vi.mock("@/lib/supabase", () => ({
  getSupabase: () => ({ auth: { getClaims: async () => ({ data: { claims: { sub: "user" } } }) } }),
  getSupabaseAdmin: () => ({
    rpc: async (name: string) => {
      if (name === "get_restaurant_admin_session_snapshot") return { data: {
        membership_count: 1, membership: { restaurant_id: "cafe", role },
        restaurant: { id: "cafe", staff_only: true, status: "onboarding", is_active: false }
      } };
      if (name !== "get_tenant_access_snapshot") throw new Error(name);
      return { data: enrolled ? {
        subscription: { status: "trialing", trial_ends_at: expires, feature_overrides: { pos: true, finance: true } },
        plan: { code: "staff", max_staff: 25, monthly_ai_image_limit: 0 }
      } : null };
    }
  })
}));

beforeEach(() => {
  expires = new Date(Date.now() + 3600000).toISOString();
  role = "owner";
  enrolled = true;
});

it("opens only Staff tools during trial and ignores Growth features and overrides", async () => {
  await expect(requireRestaurantAdmin()).rejects.toThrow("/admin/staff");
  await expect(requireRestaurantAdmin({ area: "staff" })).resolves.toMatchObject({ restaurantId: "cafe" });
  expect((await getTenantAccess("cafe")).plan_features).toMatchObject({ pos: false, finance: false });
});

it("blocks expired and missing trials but keeps owner billing accessible", async () => {
  expires = new Date(0).toISOString();
  await expect(requireRestaurantAdmin({ area: "staff" })).rejects.toThrow("/admin/billing");
  await expect(requireRestaurantAdmin({ area: "connection" })).rejects.toThrow("/admin/billing");
  await expect(requireRestaurantRole(["owner"], { area: "billing" })).resolves.toMatchObject({ role: "owner" });
  enrolled = false;
  await expect(requireRestaurantAdmin({ area: "staff" })).rejects.toThrow("/admin/billing");
});

it("keeps managers out of owner controls and handles expiry without a billing redirect", async () => {
  role = "manager";
  await expect(requireRestaurantRole(["owner"], { area: "connection" })).rejects.toThrow("/admin?error=");
  expires = new Date(0).toISOString();
  await expect(requireRestaurantAdmin({ area: "staff" })).rejects.toThrow("/admin/staff-unavailable");
});
