import "server-only";

import { PRODUCTION_APP_URL } from "@/lib/public-app-url";
import webPush from "web-push";
import type { SupabaseClient } from "@supabase/supabase-js";
import { formatCurrency } from "@/lib/currency";
import { orderReference } from "@/lib/order-notifications";
import { isAllowedPushEndpoint } from "@/lib/push-endpoints";
import type { FulfilmentType, RestaurantLocalization } from "@/lib/types";

// Dashboard Web Push ("new order" alerts on the owner's and staff's phones,
// even with the dashboard closed). Separate from customer order push and the
// staff page: its own table (dashboard_push_subscriptions) and its own service
// worker (/dashboard-sw.js, scoped to /admin). Best effort: never throws.

export type DashboardPushPayload = {
  title: string;
  body: string;
  tag: string;
  url: string;
};

type DashboardPushRow = {
  id: string;
  restaurant_id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  failure_count: number;
};

/** The VAPID public key for the dashboard, or null when push isn't set up. */
export function dashboardPushPublicKey(): string | null {
  const publicKey = process.env.WEB_PUSH_PUBLIC_KEY ?? process.env.NEXT_PUBLIC_WEB_PUSH_PUBLIC_KEY;
  return publicKey && process.env.WEB_PUSH_PRIVATE_KEY ? publicKey : null;
}

function configure(): boolean {
  const publicKey = dashboardPushPublicKey();
  const privateKey = process.env.WEB_PUSH_PRIVATE_KEY;
  if (!publicKey || !privateKey) return false;
  webPush.setVapidDetails(process.env.WEB_PUSH_SUBJECT ?? PRODUCTION_APP_URL, publicKey, privateKey);
  return true;
}

function statusCode(error: unknown): number | null {
  return typeof error === "object" && error !== null && "statusCode" in error && typeof error.statusCode === "number"
    ? error.statusCode
    : null;
}

const FULFILMENT_LABELS: Record<FulfilmentType, string> = {
  delivery: "Delivery",
  takeaway: "Takeaway",
  car_pickup: "Car pickup",
  dine_in: "Dine-in"
};

/**
 * What the phone shows for a new order. No customer name, phone or address:
 * it appears on a lock screen anyone near the counter can see.
 */
export function newOrderPushPayload(input: {
  orderId: string;
  restaurantName: string;
  fulfilmentType: FulfilmentType | string;
  total: number;
  localization?: Partial<RestaurantLocalization> | null;
}): DashboardPushPayload {
  const reference = orderReference(input.orderId);
  const fulfilment = FULFILMENT_LABELS[input.fulfilmentType as FulfilmentType] ?? "Order";
  return {
    title: `🛎️ New order #${reference}`,
    body: `${input.restaurantName} · ${fulfilment} · ${formatCurrency(input.total, input.localization)}. Tap to open orders.`,
    tag: `new-order-${input.orderId}`,
    url: `/admin/orders?highlight=${encodeURIComponent(input.orderId)}`
  };
}

/** User IDs (of those given) who are still accepted members of the restaurant. */
async function liveMembers(admin: SupabaseClient, restaurantId: string, userIds: string[]): Promise<Set<string> | null> {
  const { data, error } = await admin
    .from("restaurant_users")
    .select("user_id")
    .eq("restaurant_id", restaurantId)
    .in("user_id", userIds)
    .not("accepted_at", "is", null);
  if (error) return null;
  return new Set((data ?? []).map((row) => row.user_id as string));
}

/**
 * Push to every active dashboard subscription of this restaurant whose user is
 * still a member. Returns how many pushes the browsers' push services
 * accepted. Expired subscriptions (404/410) are disabled.
 */
export async function sendDashboardPush(input: {
  admin: SupabaseClient;
  restaurantId: string;
  payload: DashboardPushPayload;
  /** How long the push service keeps trying. Default 30 minutes. */
  ttlSeconds?: number;
}): Promise<number> {
  try {
    if (!configure()) return 0;
    const { data, error } = await input.admin
      .from("dashboard_push_subscriptions")
      .select("id,restaurant_id,user_id,endpoint,p256dh,auth,failure_count")
      .eq("restaurant_id", input.restaurantId)
      .is("disabled_at", null)
      .order("updated_at", { ascending: false })
      .limit(50);
    if (error) return 0;
    const rows = (data ?? []) as DashboardPushRow[];
    if (rows.length === 0) return 0;

    const members = await liveMembers(input.admin, input.restaurantId, [...new Set(rows.map((row) => row.user_id))]);
    if (!members) return 0;

    const results = await Promise.all(
      rows
        .filter((row) => members.has(row.user_id) && isAllowedPushEndpoint(row.endpoint))
        .map(async (row) => {
          const now = new Date().toISOString();
          try {
            await webPush.sendNotification(
              { endpoint: row.endpoint, keys: { auth: row.auth, p256dh: row.p256dh } },
              JSON.stringify(input.payload),
              { TTL: input.ttlSeconds ?? 30 * 60, urgency: "high", timeout: 10000 }
            );
            await input.admin
              .from("dashboard_push_subscriptions")
              .update({ failure_count: 0, last_success_at: now, updated_at: now })
              .eq("id", row.id)
              .eq("restaurant_id", input.restaurantId);
            return 1;
          } catch (sendError) {
            const code = statusCode(sendError);
            await input.admin
              .from("dashboard_push_subscriptions")
              .update({
                disabled_at: code === 404 || code === 410 ? now : null,
                failure_count: row.failure_count + 1,
                updated_at: now
              })
              .eq("id", row.id)
              .eq("restaurant_id", input.restaurantId);
            return 0;
          }
        })
    );
    return results.reduce<number>((sum, value) => sum + value, 0);
  } catch {
    return 0;
  }
}

/** New-order alert for the dashboard app. Runs after the checkout response. */
export async function sendNewOrderDashboardPush(input: {
  admin: SupabaseClient | null;
  restaurant: { id: string; name: string } & Partial<RestaurantLocalization>;
  orderId: string;
  fulfilmentType: string;
  total: number;
}): Promise<number> {
  if (!input.admin) return 0;
  return sendDashboardPush({
    admin: input.admin,
    restaurantId: input.restaurant.id,
    payload: newOrderPushPayload({
      orderId: input.orderId,
      restaurantName: input.restaurant.name,
      fulfilmentType: input.fulfilmentType,
      total: input.total,
      localization: input.restaurant
    })
  });
}
