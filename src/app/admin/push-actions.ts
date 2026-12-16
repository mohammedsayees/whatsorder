"use server";

import { dashboardPushPublicKey } from "@/lib/dashboard-push";
import { isAllowedPushEndpoint } from "@/lib/push-endpoints";
import { getRestaurantAdminSession } from "@/lib/super-admin-auth";
import { getSupabaseAdmin } from "@/lib/supabase";

// New-order alert (Web Push) subscriptions for the dashboard app. Bound to
// the signed-in user and the restaurant their session is acting on; the send
// re-checks that membership every time.

export type DashboardPushResult = { ok: true } | { ok: false; error: string };

const MAX_SUBSCRIPTIONS_PER_USER = 5;

function text(value: unknown, min: number, max: number): value is string {
  return typeof value === "string" && value.length >= min && value.length <= max;
}

async function sessionOrNull() {
  try {
    return await getRestaurantAdminSession();
  } catch {
    return null;
  }
}

export async function saveDashboardPushSubscriptionAction(subscription: {
  endpoint?: unknown;
  keys?: { auth?: unknown; p256dh?: unknown };
}): Promise<DashboardPushResult> {
  if (!dashboardPushPublicKey()) return { ok: false, error: "Alerts aren't available yet." };
  const endpoint = subscription?.endpoint;
  const auth = subscription?.keys?.auth;
  const p256dh = subscription?.keys?.p256dh;
  if (!text(endpoint, 12, 4096) || !isAllowedPushEndpoint(endpoint) || !text(auth, 8, 256) || !text(p256dh, 16, 512)) {
    return { ok: false, error: "This browser's alert settings weren't accepted." };
  }

  const session = await sessionOrNull();
  if (!session) return { ok: false, error: "Please sign in again." };
  if (session.restaurant.staff_only || session.restaurant.jobs_only === true) return { ok: false, error: "Order alerts aren't available on this plan." };
  const admin = getSupabaseAdmin();
  if (!admin) return { ok: false, error: "Something went wrong. Please try again." };

  const now = new Date().toISOString();
  const { error } = await admin.from("dashboard_push_subscriptions").upsert(
    {
      restaurant_id: session.restaurantId,
      user_id: session.userId,
      endpoint,
      auth,
      p256dh,
      disabled_at: null,
      failure_count: 0,
      updated_at: now
    },
    { onConflict: "restaurant_id,user_id,endpoint" }
  );
  if (error) return { ok: false, error: "Alerts could not be turned on. Please try again." };

  // Keep only the newest few (old browsers and reinstalls pile up otherwise).
  const { data: rows } = await admin
    .from("dashboard_push_subscriptions")
    .select("id")
    .eq("restaurant_id", session.restaurantId)
    .eq("user_id", session.userId)
    .is("disabled_at", null)
    .order("updated_at", { ascending: false });
  const stale = (rows ?? []).slice(MAX_SUBSCRIPTIONS_PER_USER).map((row) => row.id as string);
  if (stale.length) {
    await admin
      .from("dashboard_push_subscriptions")
      .update({ disabled_at: now, updated_at: now })
      .eq("restaurant_id", session.restaurantId)
      .eq("user_id", session.userId)
      .in("id", stale);
  }
  return { ok: true };
}

export async function removeDashboardPushSubscriptionAction(endpoint: string): Promise<DashboardPushResult> {
  if (!text(endpoint, 12, 4096)) return { ok: false, error: "Nothing to turn off." };
  const session = await sessionOrNull();
  if (!session) return { ok: false, error: "Please sign in again." };
  const admin = getSupabaseAdmin();
  if (!admin) return { ok: false, error: "Something went wrong. Please try again." };
  const now = new Date().toISOString();
  const { error } = await admin
    .from("dashboard_push_subscriptions")
    .update({ disabled_at: now, updated_at: now })
    .eq("restaurant_id", session.restaurantId)
    .eq("user_id", session.userId)
    .eq("endpoint", endpoint);
  if (error) return { ok: false, error: "Alerts could not be turned off. Please try again." };
  return { ok: true };
}
