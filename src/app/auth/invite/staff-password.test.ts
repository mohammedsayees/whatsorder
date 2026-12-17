import { expect, it, vi } from "vitest";
import { setRestaurantOwnerPasswordAction } from "./actions";

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => ({ value: "setup-proof" }), delete: vi.fn() })
}));
vi.mock("next/navigation", () => ({ redirect: (path: string) => { throw new Error(path); } }));
vi.mock("@/lib/super-admin-auth", () => ({ getAuthenticatedUser: async () => ({ id: "owner" }) }));
const restaurant = { jobs_only: false, staff_only: true };
vi.mock("@/lib/supabase", () => ({
  getSupabaseAdmin: () => ({
    auth: { admin: { updateUserById: async () => ({ error: null }) } },
    from: (table: string) => {
      const chain = {
        update: () => chain, select: () => chain, eq: () => chain, gt: () => chain,
        maybeSingle: async () => ({ data: table === "restaurants" ? restaurant : { restaurant_id: "cafe" } })
      };
      return chain;
    }
  })
}));

it.each([
  [true, false, "/admin/staff"],
  [false, true, "/admin/jobs/new?welcome=1"],
  [false, false, "/admin?welcome=1"]
] as const)("routes directly after setup with staff=%s and jobs=%s", async (staff, jobs, path) => {
  restaurant.staff_only = staff;
  restaurant.jobs_only = jobs;
  const form = new FormData();
  form.set("password", "test-setup-password");
  form.set("confirm_password", "test-setup-password");
  await expect(setRestaurantOwnerPasswordAction(form)).rejects.toThrow(new Error(path));
});
