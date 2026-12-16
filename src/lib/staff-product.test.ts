import { expect, it } from "vitest";
import { NO_SUBSCRIPTION_ACCESS } from "@/lib/billing";
import { staffEnabled, staffWorkspacePath } from "@/lib/staff-product";

it("restricts navigation to the team and owner controls", () => {
  expect(staffWorkspacePath("/admin/staff/attendance", false)).toBe(true);
  for (const path of ["/admin/billing", "/admin/integrations/whatsapp"]) {
    expect(staffWorkspacePath(path, true)).toBe(true);
    expect(staffWorkspacePath(path, false)).toBe(false);
  }
  for (const path of ["/admin/orders", "/admin/staff-other", "/admin/finance"]) {
    expect(staffWorkspacePath(path, true)).toBe(false);
  }
});

it("preserves legacy access while enforcing Staff subscription status and listing limits", () => {
  const staff = { ...NO_SUBSCRIPTION_ACCESS, plan_code: "staff",
    plan_features: { ...NO_SUBSCRIPTION_ACCESS.plan_features, pos: false } };
  expect(staffEnabled(NO_SUBSCRIPTION_ACCESS)).toBe(true);
  expect(staffEnabled({ ...staff, plan_code: "listing" })).toBe(false);
  expect(staffEnabled({ ...staff, status: "trialing" })).toBe(true);
  expect(staffEnabled({ ...staff, status: "active" })).toBe(true);
  expect(staffEnabled({ ...staff, status: "suspended" })).toBe(false);
  expect(staffEnabled({ ...staff, status: "cancelled" })).toBe(false);
});
