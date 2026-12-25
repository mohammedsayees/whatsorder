import "server-only";

import { PRODUCTION_APP_URL } from "@/lib/public-app-url";
import webPush from "web-push";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isAllowedPushEndpoint } from "@/lib/push-endpoints";

// Staff Web Push (shift reminders). Separate from customer order push: its
// own table (staff_push_subscriptions) and its own service worker
// (/staff-sw.js, scoped to /staff/). Best effort: never throws.

export type StaffPushPayload = {
  title: string;
  body: string;
  tag: string;
};

type StaffPushRow = {
  id: string;
  restaurant_id: string;
  staff_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  failure_count: number;
};

/** The VAPID public key for the staff page, or null when push isn't set up. */
export function staffPushPublicKey(): string | null {
  const publicKey = process.env.WEB_PUSH_PUBLIC_KEY ?? process.env.NEXT_PUBLIC_WEB_PUSH_PUBLIC_KEY;
  return publicKey && process.env.WEB_PUSH_PRIVATE_KEY ? publicKey : null;
}

function configure(): boolean {
  const publicKey = staffPushPublicKey();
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

export function shiftReminderPushPayload(input: {
  restaurantName: string;
  shiftStart: string;
  minutesUntil: number;
  shiftStartIso: string;
}): StaffPushPayload {
  const until = input.minutesUntil <= 1 ? "in a minute" : `in ${input.minutesUntil} min`;
  return {
    title: `⏰ Shift at ${input.shiftStart}`,
    body: `Your shift at ${input.restaurantName} starts ${until}. Tap to open your staff page and clock in.`,
    tag: `shift-${input.shiftStartIso}`
  };
}

/**
 * Push to every active subscription of these staff members. Returns how many
 * pushes each person's devices accepted. Expired subscriptions (404/410) are
 * disabled.
 */
export async function sendStaffPush(input: {
  admin: SupabaseClient;
  restaurantId: string;
  staffId: string;
  payload: StaffPushPayload;
  /** How long the push service keeps trying. Default 30 minutes (shift reminders). */
  ttlSeconds?: number;
}): Promise<number> {
  try {
    if (!configure()) return 0;
    const { data, error } = await input.admin
      .from("staff_push_subscriptions")
      .select("id,restaurant_id,staff_id,endpoint,p256dh,auth,failure_count")
      .eq("restaurant_id", input.restaurantId)
      .eq("staff_id", input.staffId)
      .is("disabled_at", null)
      .limit(10);
    if (error) return 0;

    let accepted = 0;
    for (const row of (data ?? []) as StaffPushRow[]) {
      if (!isAllowedPushEndpoint(row.endpoint)) continue;
      const now = new Date().toISOString();
      try {
        await webPush.sendNotification(
          { endpoint: row.endpoint, keys: { auth: row.auth, p256dh: row.p256dh } },
          JSON.stringify(input.payload),
          // A shift reminder is useless once the shift has started.
          { TTL: input.ttlSeconds ?? 30 * 60, urgency: "high", timeout: 10000 }
        );
        accepted += 1;
        await input.admin
          .from("staff_push_subscriptions")
          .update({ failure_count: 0, last_success_at: now, updated_at: now })
          .eq("id", row.id)
          .eq("restaurant_id", input.restaurantId);
      } catch (sendError) {
        const code = statusCode(sendError);
        await input.admin
          .from("staff_push_subscriptions")
          .update({
            disabled_at: code === 404 || code === 410 ? now : null,
            failure_count: row.failure_count + 1,
            updated_at: now
          })
          .eq("id", row.id)
          .eq("restaurant_id", input.restaurantId);
      }
    }
    return accepted;
  } catch {
    return 0;
  }
}

/** Staff IDs (of those given) with at least one active push subscription. */
export async function staffWithPush(admin: SupabaseClient, restaurantId: string, staffIds: string[]): Promise<Set<string>> {
  if (staffIds.length === 0 || !staffPushPublicKey()) return new Set();
  const { data, error } = await admin
    .from("staff_push_subscriptions")
    .select("staff_id")
    .eq("restaurant_id", restaurantId)
    .in("staff_id", staffIds)
    .is("disabled_at", null);
  if (error) return new Set();
  return new Set((data ?? []).map((row) => row.staff_id as string));
}
