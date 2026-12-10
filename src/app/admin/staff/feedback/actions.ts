"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { sendRiderWhatsApp } from "@/lib/rider-whatsapp";
import { STAFF_MANAGEMENT_ROLES, canViewStaffSalaries } from "@/lib/staff";
import {
  FEEDBACK_REPLY_MAX,
  feedbackReplyMessage,
  feedbackReplyPushPayload,
  isFeedbackStatus,
  type FeedbackStatus
} from "@/lib/staff-feedback";
import { findFeedbackRecipient, getFeedbackItem } from "@/lib/staff-feedback-data";
import { sendStaffPush } from "@/lib/staff-push";
import { requireRestaurantRole } from "@/lib/super-admin-auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { buildWhatsAppUrl } from "@/lib/whatsapp";

// Manager feedback writes: status, reply, "acted on". Owner-only messages are
// readable and writable by owner roles only. Every query is scoped by the
// session's restaurant_id.

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type FeedbackFormState = { error?: string; success?: string; warning?: string; manualWhatsAppUrl?: string };

function field(formData: FormData, key: string, maxLength: number) {
  return String(formData.get(key) ?? "").trim().slice(0, maxLength);
}

export async function updateFeedbackAction(_previous: FeedbackFormState, formData: FormData): Promise<FeedbackFormState> {
  const session = await requireRestaurantRole([...STAFF_MANAGEMENT_ROLES]);
  const feedbackId = field(formData, "feedback_id", 80);
  if (!UUID_PATTERN.test(feedbackId)) return { error: "Message not found." };
  const chosenStatus = field(formData, "status", 20);
  if (!isFeedbackStatus(chosenStatus)) return { error: "Choose a status." };
  const reply = String(formData.get("reply") ?? "").replace(/\r\n/g, "\n").trim();
  if (reply.length > FEEDBACK_REPLY_MAX) return { error: `Keep the reply under ${FEEDBACK_REPLY_MAX} characters.` };
  const actedOn = formData.get("acted_on") === "on";

  const admin = getSupabaseAdmin();
  if (!admin) return { error: "Feedback is unavailable." };
  const includeOwnerOnly = canViewStaffSalaries(session.role);
  let item: Awaited<ReturnType<typeof getFeedbackItem>>;
  try {
    item = await getFeedbackItem(session.restaurantId, feedbackId, includeOwnerOnly);
  } catch {
    return { error: "Something went wrong. Please try again." };
  }
  if (!item) return { error: "Message not found." };

  const replyChanged = reply !== (item.reply ?? "");
  // Replying is looking into it: a reply never leaves a message at "Received".
  const status: FeedbackStatus = replyChanged && reply && chosenStatus === "new" ? "looking" : chosenStatus;
  const update: Record<string, unknown> = { status, acted_on: actedOn };
  if (replyChanged) {
    update.reply = reply || null;
    update.replied_at = reply ? new Date().toISOString() : null;
    update.replied_by_user_id = reply ? session.userId : null;
  }
  let query = admin.from("staff_feedback").update(update).eq("id", feedbackId).eq("restaurant_id", session.restaurantId);
  if (!includeOwnerOnly) query = query.eq("owner_only", false);
  const { error } = await query;
  if (error) return { error: "Could not save. Please try again." };
  revalidatePath("/admin/staff/feedback");
  revalidatePath("/admin");

  if (replyChanged && reply) {
    // Phone notification to whoever sent it, anonymous senders included. The
    // recipient is worked out and used on the server only; nothing about it
    // reaches this response, so the restaurant learns nothing.
    const restaurantId = session.restaurantId;
    const payload = feedbackReplyPushPayload({ restaurantName: session.restaurant.name, feedbackId });
    after(async () => {
      try {
        const staffId = await findFeedbackRecipient(restaurantId, feedbackId);
        const delivered = staffId
          ? await sendStaffPush({ admin, restaurantId, staffId, payload, ttlSeconds: 24 * 60 * 60 })
          : 0;
        // No staff id or message text in the log: only whether it reached a phone.
        console.info(`[staff-feedback] reply push ${feedbackId}: ${staffId ? `${delivered} device(s)` : "no sender found"}`);
      } catch (error) {
        // Best effort: the reply is on their staff page either way.
        console.warn(`[staff-feedback] reply push ${feedbackId} failed`, error instanceof Error ? error.message : error);
      }
    });
  }

  const visible = "They can see it on their staff page now.";
  if (!replyChanged || !reply) return { success: "Saved." };
  // Named senders also get the reply on WhatsApp. Anonymous senders have no
  // number to send to, by design.
  if (item.anonymous || !item.staff_id) return { success: "Saved. The sender can see it on their staff page now." };
  const { data: member } = await admin
    .from("staff_members")
    .select("full_name,phone")
    .eq("id", item.staff_id)
    .eq("restaurant_id", session.restaurantId)
    .maybeSingle();
  const person = member as { full_name: string; phone: string } | null;
  if (!person?.phone) return { success: `Saved. ${visible}` };
  const message = feedbackReplyMessage({
    staffName: person.full_name,
    restaurantName: session.restaurant.name,
    category: item.category,
    status,
    reply
  });
  const manual = { manualWhatsAppUrl: buildWhatsAppUrl(person.phone, message, session.restaurant.phone_country_code) };
  try {
    const result = await sendRiderWhatsApp({
      restaurantId: session.restaurantId,
      phone: person.phone,
      phoneCountryCode: session.restaurant.phone_country_code,
      message
    });
    if (result.delivered) return { success: `Saved and sent to ${person.full_name} on WhatsApp.` };
    return {
      success: `Saved. ${visible}`,
      warning:
        result.reason === "no_open_service_window"
          ? "WhatsApp couldn't send because this number hasn't messaged the restaurant in the last 24 hours. Send it yourself:"
          : "WhatsApp didn't accept the message. Send it yourself:",
      ...manual
    };
  } catch {
    return { success: `Saved. ${visible}`, warning: "WhatsApp is not connected. Send it yourself:", ...manual };
  }
}
