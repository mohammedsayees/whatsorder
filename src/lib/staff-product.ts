import type { TenantAccess } from "@/lib/billing";

export const STAFF_CAPACITY = 25;
export const STAFF_HOME = "/admin/staff";
export const STAFF_CONNECTION = "/admin/integrations/whatsapp";
export const STAFF_BILLING = "/admin/billing";

export function staffWorkspacePath(path: string, owner: boolean) {
  const within = (base: string) => path === base || path.startsWith(base + "/");
  return within(STAFF_HOME) || (owner && (path === STAFF_CONNECTION || within(STAFF_BILLING)));
}

export function staffEnabled(access: Pick<TenantAccess, "plan_code" | "status" | "plan_features">) {
  if (access.plan_code !== "staff") return !access.plan_code || access.plan_features.pos;
  return access.status === "active" || access.status === "past_due" || access.status === "trialing";
}
