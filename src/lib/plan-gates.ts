import { staffEnabled } from "@/lib/staff-product";
// Plan entitlement gates for the staff/admin path (pricing v2). Never used on
// the customer ordering path: customer ordering is never gated by billing.

import "server-only";

import { redirect } from "next/navigation";

import { tenantHasFeature, type PlanFeatureFlag } from "@/lib/billing";
import { requireRestaurantAdmin } from "@/lib/super-admin-auth";
import { getTenantAccess } from "@/lib/billing-data";

export const GATED_FEATURE_LABELS: Partial<Record<PlanFeatureFlag, string>> = {
  campaigns: "Marketing & campaigns",
  chat_inbox: "WhatsApp chat inbox & AI replies",
  finance: "Finance & costing",
  pos: "Counter orders, shifts, customers and team"
};

/** The cheapest plan that includes a feature: the POS is in Starter, the rest in Growth. */
export function featureUpgradePlanName(flag: PlanFeatureFlag): "Starter" | "Growth" {
  return flag === "pos" ? "Starter" : "Growth";
}

export function upgradeHref(flag: PlanFeatureFlag): string {
  return `/admin/upgrade?feature=${flag}`;
}

/** Whether the tenant's plan includes a feature. Throws if access can't be read. */
export async function planAllows(restaurantId: string, flag: PlanFeatureFlag): Promise<boolean> {
  return tenantHasFeature(await getTenantAccess(restaurantId), flag);
}

/** For background work (AI replies): fails closed — no paid work if unsure. */
export async function planAllowsOrFalse(
  restaurantId: string,
  flag: PlanFeatureFlag
): Promise<boolean> {
  try {
    return await planAllows(restaurantId, flag);
  } catch {
    return false;
  }
}

/** Page/action guard: redirects to the upgrade page when the plan lacks it. */
export async function requirePlanFeature(restaurantId: string, flag: PlanFeatureFlag): Promise<void> {
  if (!(await planAllows(restaurantId, flag))) {
    redirect(upgradeHref(flag));
  }
}

export function planUpgradeMessage(flag: PlanFeatureFlag): string {
  const label = GATED_FEATURE_LABELS[flag] ?? "This feature";
  return `${label} is included in the ${featureUpgradePlanName(flag)} plan. Upgrade to use it.`;
}

/**
 * Layout guard for the in-store POS sections (counter orders, shifts, business
 * days, customers, Team · Jobs). A plan without the POS (Eats Listing) lands on
 * the upgrade page. Jobs-only employer accounts and un-enrolled tenants pass.
 */
export async function requirePosSection(): Promise<void> {
  const session = await requireRestaurantAdmin({ allowJobsOnly: true });
  if (session.restaurant.jobs_only === true) {
    return;
  }
  await requirePlanFeature(session.restaurantId, "pos");
}

/**
 * Server-action check for the POS. Fails OPEN: the POS is core on every paid
 * plan, so a billing read error must never stop a counter order or a shift.
 */
export async function posAllowed(restaurantId: string): Promise<boolean> {
  try {
    return await planAllows(restaurantId, "pos");
  } catch {
    return true;
  }
}

export async function staffChecksAllowed(restaurantId: string, staffOnly: boolean) {
  const access = await getTenantAccess(restaurantId);
  return (!staffOnly || access.plan_code === "staff") && staffEnabled(access);
}

export const POS_UPGRADE_MESSAGE = "Counter orders, shifts, customers and team are in the Starter plan. Upgrade to use them.";
