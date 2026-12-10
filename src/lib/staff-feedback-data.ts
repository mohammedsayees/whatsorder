import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import {
  FEEDBACK_HISTORY_DAYS,
  type StaffFeedback
} from "@/lib/staff-feedback";
import { getSupabaseAdmin } from "@/lib/supabase";

// Staff feedback reads. Callers must already have checked the session's role
// or resolved the staff link for this phone; every query is scoped by
// restaurant_id.
//
// Anonymous messages carry receipt_hash = HMAC(key, staff_id:message_id)
// instead of a staff_id. Without the key, which only the server has, the
// restaurant can't tell who sent one or link two to the same person. The
// sender's own staff page recomputes it to find their messages.

export const FEEDBACK_COLUMNS =
  "id,staff_id,anonymous,category,message,owner_only,status,reply,replied_at,acted_on,created_at,updated_at";

function requireAdmin() {
  const admin = getSupabaseAdmin();
  if (!admin) throw new Error("Feedback is unavailable.");
  return admin;
}

function receiptKey(): Buffer {
  const own = process.env.STAFF_FEEDBACK_SECRET;
  if (own && own.length >= 32) return Buffer.from(own);
  // Derived from the service-role key so the feature works without new
  // configuration; set STAFF_FEEDBACK_SECRET to decouple the two.
  const base = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY;
  if (!base) throw new Error("Feedback is unavailable.");
  return createHmac("sha256", base).update("whatsorder:staff-feedback-receipt:v1").digest();
}

export function feedbackReceiptHash(staffId: string, feedbackId: string): string {
  return createHmac("sha256", receiptKey()).update(`${staffId}:${feedbackId}`).digest("hex");
}

function receiptMatches(staffId: string, row: { id: string; receipt_hash: string | null }): boolean {
  if (!row.receipt_hash || row.receipt_hash.length !== 64) return false;
  const expected = Buffer.from(feedbackReceiptHash(staffId, row.id), "hex");
  return timingSafeEqual(expected, Buffer.from(row.receipt_hash, "hex"));
}

/**
 * Messages for the dashboard, newest first. Owner-only messages only when the
 * viewer is an owner.
 */
export async function getFeedbackForManagers(
  restaurantId: string,
  options: { includeOwnerOnly: boolean; limit?: number }
): Promise<StaffFeedback[]> {
  let query = requireAdmin().from("staff_feedback").select(FEEDBACK_COLUMNS).eq("restaurant_id", restaurantId);
  if (!options.includeOwnerOnly) query = query.eq("owner_only", false);
  const { data, error } = await query.order("created_at", { ascending: false }).limit(options.limit ?? 500);
  if (error) throw new Error("Feedback could not be loaded.");
  return (data ?? []) as StaffFeedback[];
}

export async function countNewFeedback(restaurantId: string, includeOwnerOnly: boolean): Promise<number> {
  let query = requireAdmin()
    .from("staff_feedback")
    .select("id", { count: "exact", head: true })
    .eq("restaurant_id", restaurantId)
    .eq("status", "new");
  if (!includeOwnerOnly) query = query.eq("owner_only", false);
  const { count, error } = await query;
  if (error) throw new Error("Feedback could not be counted.");
  return count ?? 0;
}

/** One message, for a manager's update. Respects owner-only. */
export async function getFeedbackItem(
  restaurantId: string,
  feedbackId: string,
  includeOwnerOnly: boolean
): Promise<StaffFeedback | null> {
  let query = requireAdmin()
    .from("staff_feedback")
    .select(FEEDBACK_COLUMNS)
    .eq("id", feedbackId)
    .eq("restaurant_id", restaurantId);
  if (!includeOwnerOnly) query = query.eq("owner_only", false);
  const { data, error } = await query.maybeSingle();
  if (error) throw new Error("Feedback could not be loaded.");
  return (data as StaffFeedback | null) ?? null;
}

async function anonymousSince(restaurantId: string, sinceIso: string) {
  const { data, error } = await requireAdmin()
    .from("staff_feedback")
    .select(`${FEEDBACK_COLUMNS},receipt_hash`)
    .eq("restaurant_id", restaurantId)
    .eq("anonymous", true)
    .gte("created_at", sinceIso)
    .order("created_at", { ascending: false })
    .limit(2000);
  if (error) throw new Error("Feedback could not be loaded.");
  return (data ?? []) as Array<StaffFeedback & { receipt_hash: string | null }>;
}

/** The person's own messages (named, and anonymous via receipt), newest first. */
export async function getMyFeedback(restaurantId: string, staffId: string, now = new Date()): Promise<StaffFeedback[]> {
  const sinceIso = new Date(now.getTime() - FEEDBACK_HISTORY_DAYS * 86_400_000).toISOString();
  const [named, anonymous] = await Promise.all([
    requireAdmin()
      .from("staff_feedback")
      .select(FEEDBACK_COLUMNS)
      .eq("restaurant_id", restaurantId)
      .eq("staff_id", staffId)
      .gte("created_at", sinceIso)
      .order("created_at", { ascending: false })
      .limit(200),
    anonymousSince(restaurantId, sinceIso)
  ]);
  if (named.error) throw new Error("Feedback could not be loaded.");
  const mine = anonymous
    .filter((row) => receiptMatches(staffId, row))
    .map(({ receipt_hash: _receipt, ...row }) => row as StaffFeedback);
  return [...((named.data ?? []) as StaffFeedback[]), ...mine].sort((a, b) => b.created_at.localeCompare(a.created_at));
}

/** Messages this person sent since the start of the UTC day, anonymous ones included. */
export async function countSentToday(restaurantId: string, staffId: string, dayStartIso: string): Promise<number> {
  const [named, anonymous] = await Promise.all([
    requireAdmin()
      .from("staff_feedback")
      .select("id", { count: "exact", head: true })
      .eq("restaurant_id", restaurantId)
      .eq("staff_id", staffId)
      .gte("created_at", dayStartIso),
    anonymousSince(restaurantId, dayStartIso)
  ]);
  if (named.error) throw new Error("Feedback could not be counted.");
  return (named.count ?? 0) + anonymous.filter((row) => receiptMatches(staffId, row)).length;
}

/**
 * Who to notify about a reply: the named sender, or the anonymous sender
 * found by recomputing receipts for the restaurant's staff. Server-side use
 * only, to address a phone notification: the result must never be shown to,
 * logged for, or returned to the restaurant.
 */
export async function findFeedbackRecipient(restaurantId: string, feedbackId: string): Promise<string | null> {
  const admin = requireAdmin();
  const { data, error } = await admin
    .from("staff_feedback")
    .select("id,staff_id,anonymous,receipt_hash")
    .eq("id", feedbackId)
    .eq("restaurant_id", restaurantId)
    .maybeSingle();
  if (error || !data) return null;
  const row = data as { id: string; staff_id: string | null; anonymous: boolean; receipt_hash: string | null };
  if (!row.anonymous) return row.staff_id;
  const { data: staff, error: staffError } = await admin
    .from("staff_members")
    .select("id")
    .eq("restaurant_id", restaurantId)
    .limit(1000);
  if (staffError) return null;
  return ((staff ?? []) as Array<{ id: string }>).find((member) => receiptMatches(member.id, row))?.id ?? null;
}
