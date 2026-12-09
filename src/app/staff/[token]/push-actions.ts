"use server";

import { cookies } from "next/headers";
import { isAllowedPushEndpoint } from "@/lib/push-endpoints";
import { STAFF_DEVICE_COOKIE, STAFF_TOKEN_PATTERN, resolveStaffForDevice } from "@/lib/staff-portal-data";
import { staffPushPublicKey } from "@/lib/staff-push";
import { getSupabaseAdmin } from "@/lib/supabase";

// Shift alert (Web Push) subscriptions from the private staff link. Only the
// phone the link is locked to can turn alerts on or off for that person.

export type StaffPushResult = { ok: true } | { ok: false; error: string };

const MAX_SUBSCRIPTIONS_PER_STAFF = 5;

async function resolve(token: unknown) {
  if (typeof token !== "string" || !STAFF_TOKEN_PATTERN.test(token)) return null;
  const jar = await cookies();
  return resolveStaffForDevice(token, jar.get(STAFF_DEVICE_COOKIE)?.value);
}

function text(value: unknown, min: number, max: number): value is string {
  return typeof value === "string" && value.length >= min && value.length <= max;
}

export async function saveStaffPushSubscriptionAction(
  token: string,
  subscription: { endpoint?: unknown; keys?: { auth?: unknown; p256dh?: unknown } }
): Promise<StaffPushResult> {
  if (!staffPushPublicKey()) return { ok: false, error: "Alerts aren't available yet." };
  const endpoint = subscription?.endpoint;
  const auth = subscription?.keys?.auth;
  const p256dh = subscription?.keys?.p256dh;
  if (!text(endpoint, 12, 4096) || !isAllowedPushEndpoint(endpoint) || !text(auth, 8, 256) || !text(p256dh, 16, 512)) {
    return { ok: false, error: "This browser's alert settings weren't accepted." };
  }

  let staff: Awaited<ReturnType<typeof resolve>>;
  try {
    staff = await resolve(token);
  } catch {
    return { ok: false, error: "Something went wrong. Please try again." };
  }
  if (!staff) return { ok: false, error: "This link isn't active on this phone. Ask your manager." };
  const admin = getSupabaseAdmin();
  if (!admin) return { ok: false, error: "Something went wrong. Please try again." };

  const now = new Date().toISOString();
  const { error } = await admin.from("staff_push_subscriptions").upsert(
    {
      restaurant_id: staff.restaurantId,
      staff_id: staff.staffId,
      endpoint,
      auth,
      p256dh,
      disabled_at: null,
      failure_count: 0,
      updated_at: now
    },
    { onConflict: "restaurant_id,staff_id,endpoint" }
  );
  if (error) return { ok: false, error: "Alerts could not be turned on. Please try again." };

  // Keep only the newest few (old browsers and reinstalls pile up otherwise).
  const { data: rows } = await admin
    .from("staff_push_subscriptions")
    .select("id")
    .eq("restaurant_id", staff.restaurantId)
    .eq("staff_id", staff.staffId)
    .is("disabled_at", null)
    .order("updated_at", { ascending: false });
  const stale = (rows ?? []).slice(MAX_SUBSCRIPTIONS_PER_STAFF).map((row) => row.id as string);
  if (stale.length) {
    await admin
      .from("staff_push_subscriptions")
      .update({ disabled_at: now, updated_at: now })
      .eq("restaurant_id", staff.restaurantId)
      .eq("staff_id", staff.staffId)
      .in("id", stale);
  }
  return { ok: true };
}

export async function removeStaffPushSubscriptionAction(token: string, endpoint: string): Promise<StaffPushResult> {
  if (!text(endpoint, 12, 4096)) return { ok: false, error: "Nothing to turn off." };
  let staff: Awaited<ReturnType<typeof resolve>>;
  try {
    staff = await resolve(token);
  } catch {
    return { ok: false, error: "Something went wrong. Please try again." };
  }
  if (!staff) return { ok: false, error: "This link isn't active on this phone. Ask your manager." };
  const admin = getSupabaseAdmin();
  if (!admin) return { ok: false, error: "Something went wrong. Please try again." };
  const now = new Date().toISOString();
  const { error } = await admin
    .from("staff_push_subscriptions")
    .update({ disabled_at: now, updated_at: now })
    .eq("restaurant_id", staff.restaurantId)
    .eq("staff_id", staff.staffId)
    .eq("endpoint", endpoint);
  if (error) return { ok: false, error: "Alerts could not be turned off. Please try again." };
  return { ok: true };
}
