import "server-only";

import { publicAppUrl } from "@/lib/public-app-url";
import { sendStaffAlert, staffAlertHasTargets } from "@/lib/staff-alerts";
import { getLateRules } from "@/lib/staff-attendance-data";
import { feedbackDigestMessage } from "@/lib/staff-feedback";
import { staffAlertNeedsRetry } from "@/lib/staff-team-alerts";
import { getSupabaseAdmin } from "@/lib/supabase";

// Morning summary (run by the notifications cron) of staff messages that get
// no instant alert: anonymous ones, where the timing of an alert could give
// the sender away, and owner-only ones, since managers may be on the alert
// numbers. Counts only, never message text. Each message is counted once.

type Pending = { id: string; restaurant_id: string; anonymous: boolean; owner_only: boolean };

export type FeedbackDigestResult = { restaurants: number; sent: number; skipped: number; failed: number };

export async function processStaffFeedbackDigest(): Promise<FeedbackDigestResult> {
  const admin = getSupabaseAdmin();
  if (!admin) throw new Error("Feedback digest is unavailable.");
  const { data, error } = await admin
    .from("staff_feedback")
    .select("id,restaurant_id,anonymous,owner_only")
    .is("digest_sent_at", null)
    .or("anonymous.eq.true,owner_only.eq.true")
    .limit(5000);
  if (error) throw new Error("Feedback digest could not load messages.");

  const byRestaurant = new Map<string, Pending[]>();
  for (const row of (data ?? []) as Pending[]) {
    byRestaurant.set(row.restaurant_id, [...(byRestaurant.get(row.restaurant_id) ?? []), row]);
  }

  const result: FeedbackDigestResult = { restaurants: byRestaurant.size, sent: 0, skipped: 0, failed: 0 };
  for (const [restaurantId, rows] of byRestaurant) {
    try {
      const rules = await getLateRules(restaurantId);
      // Owner-only messages are counted, so the staff page copy is for owners only.
      if (await staffAlertHasTargets(restaurantId, rules, "owners")) {
        const { data: restaurant } = await admin
          .from("restaurants")
          .select("name,phone_country_code")
          .eq("id", restaurantId)
          .maybeSingle();
        const loaded = restaurant as { name?: string; phone_country_code?: string | null } | null;
        const outcome = await sendStaffAlert({
          restaurantId,
          rules,
          phoneCountryCode: loaded?.phone_country_code,
          message: feedbackDigestMessage({
            restaurantName: loaded?.name ?? "Staff",
            total: rows.length,
            anonymous: rows.filter((row) => row.anonymous).length,
            ownerOnly: rows.filter((row) => row.owner_only).length,
            appUrl: publicAppUrl()
          }),
          team: {
            kind: "feedback_digest",
            title: `💬 ${rows.length} new staff message${rows.length === 1 ? "" : "s"} to read`,
            audience: "owners",
            restaurantName: loaded?.name,
            dedupeKey: `feedback_digest:${rows
              .map((row) => row.id)
              .sort()
              .join(",")}`
          }
        });
        // Nothing delivered: keep them for tomorrow's summary.
        if (staffAlertNeedsRetry(outcome)) {
          result.failed += 1;
          continue;
        }
        result.sent += 1;
      } else {
        // No alert numbers: the dashboard banner is the only signal.
        result.skipped += 1;
      }
      await admin
        .from("staff_feedback")
        .update({ digest_sent_at: new Date().toISOString() })
        .eq("restaurant_id", restaurantId)
        .in(
          "id",
          rows.map((row) => row.id)
        );
    } catch {
      result.failed += 1;
    }
  }
  return result;
}
